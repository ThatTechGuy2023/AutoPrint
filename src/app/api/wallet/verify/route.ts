import { NextRequest, NextResponse } from "next/server";
import { requireUser, type RequestUser } from "@/lib/serverAuth";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { verifyPaystackTransaction } from "@/lib/payments/paystack";
import { creditVerifiedDeposit, getOrCreateWallet, getWalletTransactions } from "@/lib/server/wallet";

/**
 * Client-side return verification (safe fallback when webhook is delayed).
 * Credits ONLY after server-side Paystack verification + amount/currency/user
 * match against our pending deposit. Idempotent via the credit RPC.
 */
export async function POST(req: NextRequest) {
  let user: RequestUser;
  try {
    user = await requireUser(req);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Wallet not configured." }, { status: 503 });
  }

  let body: { reference?: unknown } = {};
  try {
    body = (await req.json()) as typeof body;
  } catch {
    /* empty body */
  }
  const reference = typeof body.reference === "string" ? body.reference.trim() : "";
  if (!reference) return NextResponse.json({ error: "Reference is required." }, { status: 400 });

  const admin = getSupabaseAdmin();
  const { data: deposit, error } = await admin
    .from("wallet_deposits")
    .select("reference,user_id,amount_kobo,currency,status")
    .eq("reference", reference)
    .maybeSingle();
  if (error) return NextResponse.json({ error: error.message }, { status: 500 });
  if (!deposit || String(deposit.user_id) !== user.uid) {
    return NextResponse.json({ error: "Deposit not found." }, { status: 404 });
  }
  if (deposit.status === "credited") {
    const wallet = await getOrCreateWallet(user.uid);
    const transactions = await getWalletTransactions(user.uid);
    return NextResponse.json({ ok: true, alreadyCredited: true, wallet, transactions });
  }
  if (deposit.status !== "pending") {
    return NextResponse.json({ ok: false, status: deposit.status }, { status: 409 });
  }

  let verified;
  try {
    verified = await verifyPaystackTransaction(reference);
  } catch (err) {
    // Can't reach Paystack verify API from this runtime; the webhook (which
    // verifies by HMAC signature) will credit it. Report pending so the UI polls.
    return NextResponse.json(
      { ok: false, pending: true, status: "pending", message: "Verification pending; webhook will credit once confirmed." },
      { status: 202 }
    );
  }

  if (verified.status !== "success") {
    if (verified.status === "failed" || verified.status === "abandoned") {
      await admin.from("wallet_deposits").update({ status: "failed" }).eq("reference", reference).eq("status", "pending");
    }
    return NextResponse.json({ ok: false, status: verified.status }, { status: 409 });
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
    await creditVerifiedDeposit(reference, amountKobo);
    const wallet = await getOrCreateWallet(user.uid);
    const transactions = await getWalletTransactions(user.uid);
    return NextResponse.json({ ok: true, wallet, transactions });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "Could not credit wallet." },
      { status: 500 }
    );
  }
}
