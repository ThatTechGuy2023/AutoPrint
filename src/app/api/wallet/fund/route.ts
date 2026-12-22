import { NextRequest, NextResponse } from "next/server";
import crypto from "crypto";
import { requireUser, type RequestUser } from "@/lib/serverAuth";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { initializePaystackTransaction } from "@/lib/payments/paystack";
import { ngnToKobo } from "@/lib/server/wallet";

const MIN_TOPUP_KOBO = 10000; // NGN 100
const MAX_TOPUP_KOBO = 100000000; // NGN 1,000,000

export async function POST(req: NextRequest) {
  let user: RequestUser;
  try {
    user = await requireUser(req);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  if (!isSupabaseAdminConfigured()) {
    return NextResponse.json({ error: "Wallet funding requires Supabase admin configuration." }, { status: 503 });
  }

  let body: { amountNgn?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }
  const amountNgn = Number(body.amountNgn);
  if (!Number.isFinite(amountNgn) || amountNgn <= 0) {
    return NextResponse.json({ error: "Enter a valid amount." }, { status: 400 });
  }
  const amountKobo = ngnToKobo(amountNgn);
  if (!Number.isInteger(amountKobo) || amountKobo < MIN_TOPUP_KOBO || amountKobo > MAX_TOPUP_KOBO) {
    return NextResponse.json({ error: "Amount must be between NGN 100 and NGN 1,000,000." }, { status: 400 });
  }

  const reference = `APW-${crypto.randomUUID().replace(/-/g, "").toUpperCase()}`;
  const admin = getSupabaseAdmin();
  const { error: insertError } = await admin.from("wallet_deposits").insert({
    reference,
    user_id: user.uid,
    amount_kobo: amountKobo,
    currency: "NGN",
    status: "pending",
  });
  if (insertError) {
    return NextResponse.json({ error: insertError.message }, { status: 500 });
  }

  const host = req.headers.get("x-forwarded-host") || req.headers.get("host") || "";
  const proto = req.headers.get("x-forwarded-proto") || "https";
  const callbackUrl = process.env.NEXT_PUBLIC_APP_URL
    ? `${process.env.NEXT_PUBLIC_APP_URL.replace(/\/$/, "")}/dashboard?wallet=return&ref=${encodeURIComponent(reference)}`
    : host
      ? `${proto}://${host}/dashboard?wallet=return&ref=${encodeURIComponent(reference)}`
      : undefined;

  try {
    const init = await initializePaystackTransaction({
      email: user.email || "student@autoprint.app",
      amountKobo,
      reference,
      callbackUrl,
      metadata: { autoprint_user_id: user.uid, wallet_topup: true },
    });
    await admin.from("wallet_deposits").update({ gateway_reference: init.reference }).eq("reference", reference);
    return NextResponse.json({ ok: true, reference, authorizationUrl: init.authorization_url });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not start payment.";
    await admin.from("wallet_deposits").update({ status: "failed" }).eq("reference", reference);
    return NextResponse.json({ error: message }, { status: 502 });
  }
}
