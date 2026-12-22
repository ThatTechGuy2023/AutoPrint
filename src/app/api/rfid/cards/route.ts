import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { getCardsForUser, hashRfidUid, isValidUidHash, linkRfidCard } from "@/lib/server/rfid";

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  try {
    const cards = await getCardsForUser(user.uid);
    return NextResponse.json(
      { cards: cards.map((c) => ({ ...c, uidHash: `${c.uidHash.slice(0, 12)}...` })) },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch {
    return NextResponse.json({ error: "Could not load cards." }, { status: 500 });
  }
}

/** Link a student's RFID card. Accepts either raw card UID (hashed here) or a pre-hashed uidHash. */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { uid?: unknown; uidHash?: unknown; label?: unknown; replaceCardId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  let uidHash: string | null = null;
  if (isValidUidHash(body.uidHash)) {
    uidHash = body.uidHash;
  } else if (typeof body.uid === "string" && body.uid.trim()) {
    try {
      uidHash = hashRfidUid(body.uid);
    } catch {
      return NextResponse.json({ error: "Invalid card UID." }, { status: 400 });
    }
  }
  if (!uidHash) return NextResponse.json({ error: "Card UID is required." }, { status: 400 });

  const label = typeof body.label === "string" ? body.label.trim().slice(0, 60) : null;
  const replaceCardId = typeof body.replaceCardId === "string" && /^[0-9a-f-]{36}$/i.test(body.replaceCardId)
    ? body.replaceCardId
    : null;

  try {
    const result = await linkRfidCard({ userId: user.uid, uidHash, label, replaceCardId });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("CARD_IN_USE")) {
      return NextResponse.json({ error: "This card is already linked to another account." }, { status: 409 });
    }
    if (msg.includes("CARD_NOT_OWNED") || msg.includes("ACTIVE_CARD_CANNOT_BE_REPLACED")) {
      return NextResponse.json({ error: "Report the old card as lost before replacing it." }, { status: 409 });
    }
    return NextResponse.json({ error: "Could not link card." }, { status: 500 });
  }
}
