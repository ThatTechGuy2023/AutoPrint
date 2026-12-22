import { NextRequest, NextResponse } from "next/server";
import { getJob, isJobAuthorizedForAgent, updateJob } from "@/lib/server/jobsStore";
import { isKioskAgentRequest, toAgentJob } from "@/lib/server/kiosk";
import { reverseWalletChargeIfNeeded } from "@/lib/server/walletAuth";
import { isPrinterStatusCode } from "@/lib/kiosk/status";
import type { JobStatus, PrintPhase } from "@/lib/types";

const AGENT_PHASES: PrintPhase[] = ["downloading", "submitted", "printing", "failed"];
const DEFAULT_STATUS: Record<string, string> = {
  downloading: "downloading",
  submitted: "submitted_to_cups",
  printing: "printing",
  failed: "interrupted",
};

/** Contract endpoint for the agent to report the real printing lifecycle. */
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
  if (job.jobStatus === "completed") {
    return NextResponse.json({ error: "Job is already completed." }, { status: 409 });
  }

  let body: { phase?: unknown; printerStatus?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const phase = body.phase;
  if (typeof phase !== "string" || !AGENT_PHASES.includes(phase as PrintPhase)) {
    return NextResponse.json({ error: "Invalid phase. 'completed' must use the completion endpoint." }, { status: 400 });
  }
  if (!job.printPhase || job.jobStatus === "queued") {
    return NextResponse.json({ error: "Job has not been claimed by the agent." }, { status: 409 });
  }

  if (phase === "failed") {
    try {
      await reverseWalletChargeIfNeeded(job, "agent_reported_failure");
    } catch {
      // Return 5xx so the agent retries the reversal instead of losing the refund.
      return NextResponse.json({ error: "Wallet reversal failed. Retrying is safe." }, { status: 502 });
    }
  }

  const printerStatus = isPrinterStatusCode(body.printerStatus)
    ? body.printerStatus
    : DEFAULT_STATUS[phase];
  const jobStatus: JobStatus = phase === "failed" ? "failed" : "printing";

  const updated = await updateJob(jobId, {
    jobStatus,
    printPhase: phase as PrintPhase,
    printerStatus,
  });

  return NextResponse.json({ ok: true, job: updated ? toAgentJob(updated) : null }, {
    headers: { "Cache-Control": "no-store" },
  });
}
