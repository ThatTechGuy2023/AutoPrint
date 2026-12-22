import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { enrollTappedCard } from "@/lib/server/rfid";

/**
 * Tap-to-link enrollment. A signed-in student starts polling this endpoint,
 * taps their card at the kiosk, and the most recent unlinked hashed tap is
 * atomically linked to their account. No plaintext UID is ever needed.
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { label?: unknown; replaceCardId?: unknown } = {};
  try {
    body = await req.json() as typeof body;
  } catch { /* optional body */ }

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : null;
  const replaceCardId = typeof body.replaceCardId === "string" && /^[0-9a-f-]{36}$/i.test(body.replaceCardId)
    ? body.replaceCardId
    : null;

  try {
    const result = await enrollTappedCard({
      userId: user.uid,
      kioskId: process.env.KIOSK_ID || "kiosk-01",
      label,
      replaceCardId,
    });
    if (!result.ok) {
      return NextResponse.json(
        { error: "No recent unlinked card tap. Tap your card at the kiosk, then try again." },
        { status: 404 }
      );
    }
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("CARD_IN_USE")) {
      return NextResponse.json({ error: "This card is already linked to another account." }, { status: 409 });
    }
    if (msg.includes("CARD_NOT_OWNED") || msg.includes("ACTIVE_CARD_CANNOT_BE_REPLACED")) {
      return NextResponse.json({ error: "Report the old card as lost before replacing it." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not link tapped card." }, { status: 500 });
  }
}
