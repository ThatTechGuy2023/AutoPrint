import { NextRequest, NextResponse } from "next/server";
import { getJob, isJobAuthorizedForAgent, updateJob } from "@/lib/server/jobsStore";
import { isKioskAgentRequest, toAgentJob } from "@/lib/server/kiosk";

/** Marks an authorised job as being handled by this agent so it is not printed twice. */
export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  if (!isKioskAgentRequest(req)) {
    return NextResponse.json({ error: "Unauthorized agent." }, { status: 401 });
  }

  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (!isJobAuthorizedForAgent(job)) {
    return NextResponse.json({ error: "Job is not authorised for printing." }, { status: 403 });
  }
  if (job.jobStatus === "completed" || job.jobStatus === "failed") {
    return NextResponse.json({ error: "Job is no longer active." }, { status: 409 });
  }

  // Idempotent retry: the same agent may retry after a network timeout.
  if (job.jobStatus === "printing" && job.printPhase && job.printPhase !== "received") {
    return NextResponse.json({ ok: true, job: toAgentJob(job) }, { headers: { "Cache-Control": "no-store" } });
  }
  if (!job.printPhase) {
    return NextResponse.json({ error: "Job has not been confirmed at the kiosk." }, { status: 409 });
  }

  const updated = await updateJob(jobId, {
    jobStatus: "printing",
    printPhase: "downloading",
    printerStatus: "agent_claimed",
  });

  return NextResponse.json({ ok: true, job: updated ? toAgentJob(updated) : null }, {
    headers: { "Cache-Control": "no-store" },
  });
}
