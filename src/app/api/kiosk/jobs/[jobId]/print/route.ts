import { NextRequest, NextResponse } from "next/server";
import { getJob, isJobAuthorizedForAgent, updateJob } from "@/lib/server/jobsStore";
import { isBrowserKioskSession, toBrowserKioskJob } from "@/lib/server/kiosk";
import { nowIso } from "@/lib/otp";

/**
 * Browser "Print now" endpoint. It only authorises/queues an already redeemed
 * job for the separate Python agent. It never talks to CUPS and never marks a
 * job completed.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (!isBrowserKioskSession(req, jobId, job.userId)) {
    return NextResponse.json({ error: "Session expired. Please enter your code again." }, { status: 401 });
  }
  if (!isJobAuthorizedForAgent(job)) {
    return NextResponse.json({ error: "This job is not ready for printing." }, { status: 403 });
  }
  if (job.jobStatus === "completed") {
    return NextResponse.json({ ok: false, error: "This job has already been printed." }, { status: 409 });
  }
  // Wallet jobs are queued with printPhase="received" at authorisation time;
  // that state is still waiting for the kiosk/agent and is safe to confirm here.
  const waitingForAgent = job.jobStatus === "queued" && job.printPhase === "received" && job.printerStatus === "waiting_for_agent";
  if (!waitingForAgent && (job.printPhase || job.jobStatus === "printing")) {
    return NextResponse.json({ ok: false, error: "This job has already been sent to the printer." }, { status: 409 });
  }
  if (waitingForAgent) {
    return NextResponse.json({ ok: true, job: toBrowserKioskJob(job) }, { headers: { "Cache-Control": "no-store" } });
  }

  const updated = await updateJob(jobId, {
    jobStatus: "queued",
    printPhase: "received",
    printerStatus: "waiting_for_agent",
    updatedAt: nowIso(),
  });

  return NextResponse.json({ ok: true, job: updated ? toBrowserKioskJob(updated) : null }, {
    headers: { "Cache-Control": "no-store" },
  });
}
