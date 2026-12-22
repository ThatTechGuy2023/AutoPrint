import { NextRequest, NextResponse } from "next/server";
import { getQueuedPrintJobs } from "@/lib/server/jobsStore";
import { isKioskAgentRequest, toAgentJob } from "@/lib/server/kiosk";
import { runWalletWatchdog } from "@/lib/server/walletAuth";

/** Contract endpoint for the Raspberry Pi agent to discover confirmed print jobs. */
export async function GET(req: NextRequest) {
  if (!isKioskAgentRequest(req)) {
    return NextResponse.json({ error: "Unauthorized agent." }, { status: 401 });
  }

  // The Pi polls this endpoint regularly, so it also drives the wallet failure
  // watchdog (reverses holds/refunds for jobs whose agent died mid-print).
  try {
    await runWalletWatchdog();
  } catch {
    // Do not block job discovery if the watchdog cannot reach Supabase.
  }

  const kioskId = req.nextUrl.searchParams.get("kioskId");
  const jobs = await getQueuedPrintJobs();
  const filtered = kioskId ? jobs.filter((job) => job.kioskId === kioskId || !job.kioskId) : jobs;

  return NextResponse.json(
    { ok: true, jobs: filtered.map(toAgentJob) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
