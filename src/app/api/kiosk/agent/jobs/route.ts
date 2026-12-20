import { NextRequest, NextResponse } from "next/server";
import { getQueuedPrintJobs } from "@/lib/server/jobsStore";
import { isKioskAgentRequest, toAgentJob } from "@/lib/server/kiosk";

/** Contract endpoint for the Raspberry Pi agent to discover confirmed print jobs. */
export async function GET(req: NextRequest) {
  if (!isKioskAgentRequest(req)) {
    return NextResponse.json({ error: "Unauthorized agent." }, { status: 401 });
  }

  const kioskId = req.nextUrl.searchParams.get("kioskId");
  const jobs = await getQueuedPrintJobs();
  const filtered = kioskId ? jobs.filter((job) => job.kioskId === kioskId || !job.kioskId) : jobs;

  return NextResponse.json(
    { ok: true, jobs: filtered.map(toAgentJob) },
    { headers: { "Cache-Control": "no-store" } }
  );
}
