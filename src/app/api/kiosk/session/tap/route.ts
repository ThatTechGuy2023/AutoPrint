import { NextRequest, NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { cardSessionMaxAgeSeconds, createCardKioskSessionToken, setKioskSessionCookie } from "@/lib/kiosk/session";
import { consumeRfidTap } from "@/lib/server/rfid";
import { getCardSessionSummary } from "@/lib/server/kioskWallet";

/**
 * Browser-facing card tap identification. Consumes a one-time Pi tap token,
 * resolves the linked active card to a student, and sets a short-lived
 * httpOnly card session cookie. The card itself holds no money; every charge
 * is still authorised server-side against the student's wallet.
 */
export async function POST(req: NextRequest) {
  let body: { tapToken?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }
  const tapToken = typeof body?.tapToken === "string" ? body.tapToken.trim() : "";
  if (!tapToken) return NextResponse.json({ error: "Tap a card first." }, { status: 400 });

  const kioskId = process.env.KIOSK_ID || "kiosk-01";
  let result: Record<string, unknown>;
  try {
    result = await consumeRfidTap(tapToken, kioskId);
  } catch {
    return NextResponse.json({ error: "Could not read card right now. Please tap again." }, { status: 503 });
  }

  if (!result.ok) {
    const reason = String(result.reason ?? "");
    const status = reason === "CARD_NOT_LINKED" ? 403 : 400;
    const message = reason === "CARD_NOT_LINKED"
      ? "This card is not linked to a student account. Link it from your AutoPrint dashboard."
      : reason === "TAP_ALREADY_USED"
        ? "This tap was already used. Please tap your card again."
        : "That tap expired. Please tap your card again.";
    return NextResponse.json({ error: message, reason }, { status });
  }

  const userId = String(result.user_id);
  const cardId = String(result.card_id);

  // Re-verify the card is still active (lost/replaced since the tap was created).
  const { data: card, error } = await getSupabaseAdmin()
    .from("rfid_cards")
    .select("status,user_id")
    .eq("id", cardId)
    .maybeSingle();
  if (error || !card || card.status !== "active" || card.user_id !== userId) {
    return NextResponse.json({ error: "This card is no longer active. Please ask a staff member." }, { status: 403 });
  }

  let displayName = "Student";
  try {
    const { data: authUser } = await getSupabaseAdmin().auth.admin.getUserById(userId);
    const meta = authUser.user?.user_metadata as Record<string, unknown> | undefined;
    const fullName = meta?.full_name || meta?.name || authUser.user?.email;
    if (typeof fullName === "string" && fullName) displayName = fullName.split(" ")[0];
  } catch { /* optional profile */ }

  const summary = await getCardSessionSummary(userId);
  const res = NextResponse.json(
    { ok: true, displayName, cardId, ...summary },
    { headers: { "Cache-Control": "no-store" } }
  );
  setKioskSessionCookie(res, createCardKioskSessionToken(userId, cardId, kioskId), cardSessionMaxAgeSeconds());
  return res;
}
