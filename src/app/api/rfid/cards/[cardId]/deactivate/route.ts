import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { deactivateRfidCard } from "@/lib/server/rfid";

/** Report a student card lost or deactivate it. Takes effect immediately on the next tap. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ cardId: string }> }) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { cardId } = await ctx.params;
  if (!/^[0-9a-f-]{36}$/i.test(cardId)) {
    return NextResponse.json({ error: "Invalid card id." }, { status: 400 });
  }

  let reason: "lost" | "deactivated" = "lost";
  try {
    const body = await req.json() as { reason?: unknown };
    if (body?.reason === "deactivated") reason = "deactivated";
  } catch { /* default reason is lost */ }

  try {
    const result = await deactivateRfidCard({ userId: user.uid, cardId, reason });
    return NextResponse.json({ ok: true, ...result });
  } catch (err) {
    const msg = err instanceof Error ? err.message : "";
    if (msg.includes("CARD_NOT_OWNED")) {
      return NextResponse.json({ error: "Card not found." }, { status: 404 });
    }
    return NextResponse.json({ error: "Could not deactivate card." }, { status: 500 });
  }
}
