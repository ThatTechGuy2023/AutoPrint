import { NextRequest, NextResponse } from "next/server";
import { getJob, updateJob } from "@/lib/server/jobsStore";
import { isBrowserKioskSession, toBrowserKioskJob } from "@/lib/server/kiosk";
import { nowIso } from "@/lib/otp";

/**
 * Browser "Print now" endpoint. It only authorises/queues an already redeemed
 * job for the separate Python agent. It never talks to CUPS and never marks a
 * job completed.
 */
export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await ctx.params;
  if (!isBrowserKioskSession(req, jobId)) {
    return NextResponse.json({ error: "Session expired. Please enter your code again." }, { status: 401 });
  }

  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.paymentStatus !== "paid" || !job.otpRedeemedAt) {
    return NextResponse.json({ error: "This job is not ready for printing." }, { status: 403 });
  }
  if (job.jobStatus === "completed") {
    return NextResponse.json({ ok: false, error: "This job has already been printed." }, { status: 409 });
  }
  if (job.printPhase || job.jobStatus === "printing") {
    return NextResponse.json({ ok: false, error: "This job has already been sent to the printer." }, { status: 409 });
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
