import { NextRequest, NextResponse } from "next/server";
import { getCardKioskSession } from "@/lib/kiosk/session";
import { getCardSessionSummary } from "@/lib/server/kioskWallet";
import { getSupabaseAdmin } from "@/lib/supabase/admin";

/** Refreshes the wallet balance and eligible jobs for an active card kiosk session. */
export async function GET(req: NextRequest) {
  const session = getCardKioskSession(req);
  if (!session?.u || !session.c) {
    return NextResponse.json({ error: "Card session expired. Please tap your card again." }, { status: 401 });
  }

  const { data: card, error } = await getSupabaseAdmin()
    .from("rfid_cards")
    .select("status,user_id")
    .eq("id", session.c)
    .maybeSingle();
  if (error || !card || card.status !== "active" || card.user_id !== session.u) {
    return NextResponse.json({ error: "This card is no longer active." }, { status: 403 });
  }

  try {
    const summary = await getCardSessionSummary(session.u);
    return NextResponse.json({ ok: true, ...summary }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Could not load wallet." }, { status: 502 });
  }
}
