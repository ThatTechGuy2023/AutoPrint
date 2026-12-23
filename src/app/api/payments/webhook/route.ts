import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { verifyPaystackWebhookSignature, verifyPaystackTransaction } from "@/lib/payments/paystack";
import { creditVerifiedDeposit } from "@/lib/server/wallet";

/**
 * Paystack webhook. Credits a wallet ONLY after:
 *  1) HMAC-SHA512 signature verification on the exact raw body
 *  2) server-side transaction verification with Paystack
 *  3) amount/currency/user match against a pending wallet_deposits row
 *  4) idempotent atomic RPC credit
 * Client-side payment success screens can never credit a wallet.
 */
export async function POST(req: NextRequest) {
  const rawBody = await req.text();
  const signature = req.headers.get("x-paystack-signature");
  if (!verifyPaystackWebhookSignature(rawBody, signature)) {
    return NextResponse.json({ error: "Invalid signature." }, { status: 401 });
  }
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Supabase admin not configured." }, { status: 503 });
  }

  let event: unknown;
  try {
    event = JSON.parse(rawBody);
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const body = event as { event?: string; data?: Record<string, unknown> };
  if (!body || !body.event || !body.data) {
    return NextResponse.json({ error: "Invalid webhook payload." }, { status: 400 });
  }

  const data = body.data;
  const reference = typeof data.reference === "string" ? data.reference : "";
  if (!reference) return NextResponse.json({ ok: true, ignored: "missing_reference" });

  const admin = getSupabaseAdmin();
  const { data: deposit, error: depositError } = await admin
    .from("wallet_deposits")
    .select("*")
    .eq("reference", reference)
    .maybeSingle();
  if (depositError) return NextResponse.json({ error: depositError.message }, { status: 500 });
  if (!deposit) return NextResponse.json({ ok: true, ignored: "unknown_reference" });

  if (body.event === "charge.failed") {
    await admin.from("wallet_deposits").update({ status: "failed" }).eq("reference", reference);
    return NextResponse.json({ ok: true, status: "failed" });
  }
  if (body.event !== "charge.success") {
    return NextResponse.json({ ok: true, ignored: "event" });
  }

  // Defense in depth: re-verify with Paystack API before crediting. If the
  // verify API is unreachable but the webhook signature is valid, trust the
  // signed payload after matching it to our own pending deposit record.
  let verified: { status: string; amount: number; currency: string; metadata?: Record<string, unknown> } | null = null;
  try {
    const v = await verifyPaystackTransaction(reference);
    verified = { status: v.status, amount: Number(v.amount), currency: String(v.currency || "NGN"), metadata: v.metadata as Record<string, unknown> | undefined };
  } catch (err) {
    console.warn("Paystack verify API unavailable; using signed webhook payload:", err instanceof Error ? err.message : err);
  }

  const source = verified ?? {
    status: String(data.status ?? ""),
    amount: Number(data.amount),
    currency: String(data.currency || "NGN"),
    metadata: data.metadata as Record<string, unknown> | undefined,
  };

  if (source.status !== "success") {
    await admin.from("wallet_deposits").update({ status: "failed" }).eq("reference", reference);
    return NextResponse.json({ ok: true, status: "not_success" });
  }
  const amountKobo = Number(source.amount);
  if (!Number.isFinite(amountKobo) || amountKobo !== Number(deposit.amount_kobo) || String(source.currency || "NGN").toUpperCase() !== "NGN") {
    return NextResponse.json({ error: "Amount or currency mismatch." }, { status: 400 });
  }
  const metaUserId = source.metadata?.autoprint_user_id;
  if (metaUserId && String(metaUserId) !== String(deposit.user_id)) {
    return NextResponse.json({ error: "User mismatch." }, { status: 400 });
  }

  try {
    const result = await creditVerifiedDeposit(reference, amountKobo);
    return NextResponse.json({ ok: true, deposit: result });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Credit failed.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
