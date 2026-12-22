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

  // Defense in depth: re-verify with Paystack API before crediting.
  let verified;
  try {
    verified = await verifyPaystackTransaction(reference);
  } catch (err) {
    // Return 5xx so Paystack retries the webhook.
    return NextResponse.json({ error: err instanceof Error ? err.message : "Verification failed." }, { status: 502 });
  }

  if (verified.status !== "success") {
    await admin.from("wallet_deposits").update({ status: "failed" }).eq("reference", reference);
    return NextResponse.json({ ok: true, status: "not_success" });
  }
  const amountKobo = Number(verified.amount);
  if (amountKobo !== Number(deposit.amount_kobo) || String(verified.currency || "NGN").toUpperCase() !== "NGN") {
    return NextResponse.json({ error: "Amount or currency mismatch." }, { status: 400 });
  }
  const metaUserId = (verified.metadata as Record<string, unknown> | undefined)?.autoprint_user_id;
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
