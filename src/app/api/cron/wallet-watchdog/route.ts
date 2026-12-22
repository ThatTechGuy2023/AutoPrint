import { NextRequest, NextResponse } from "next/server";
import { isKioskAgentRequest } from "@/lib/server/kiosk";
import { runWalletWatchdog } from "@/lib/server/walletAuth";

/** Manual/scheduled trigger for reversing stale wallet print holds. */
export async function POST(req: NextRequest) {
  const cronSecret = process.env.CRON_SECRET;
  const authorized = cronSecret
    ? req.headers.get("authorization") === `Bearer ${cronSecret}` || isKioskAgentRequest(req)
    : isKioskAgentRequest(req);
  if (!authorized) return NextResponse.json({ error: "Unauthorized." }, { status: 401 });

  try {
    const result = await runWalletWatchdog();
    return NextResponse.json({ ok: true, ...result }, { headers: { "Cache-Control": "no-store" } });
  } catch {
    return NextResponse.json({ error: "Watchdog failed." }, { status: 502 });
  }
}
