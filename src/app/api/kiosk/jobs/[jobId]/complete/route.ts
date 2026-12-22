import { NextRequest, NextResponse } from "next/server";
import { getJob, isJobAuthorizedForAgent, updateJob } from "@/lib/server/jobsStore";
import { captureWalletChargeIfNeeded } from "@/lib/server/walletAuth";
import { isSupabaseAdminConfigured, getSupabaseAdmin } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { isKioskAgentRequest } from "@/lib/server/kiosk";
import fs from "fs";
import path from "path";

export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  // Completion is a machine-to-machine operation: only the trusted Pi agent.
  if (!isKioskAgentRequest(req)) {
    return NextResponse.json({ error: "Unauthorized agent." }, { status: 401 });
  }

  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.paymentStatus !== "paid") return NextResponse.json({ error: "Job is not paid." }, { status: 400 });
  if (!isJobAuthorizedForAgent(job)) {
    return NextResponse.json({ error: "Job has not been authorised for printing." }, { status: 403 });
  }
  if (job.jobStatus === "completed") {
    return NextResponse.json({ ok: true, jobId, status: "completed", fileDeleted: false, alreadyCompleted: true });
  }

  // Capture the wallet charge only after verified CUPS completion.
  // The RPC is idempotent, so an agent retry after a timeout cannot double-charge.
  try {
    await captureWalletChargeIfNeeded(job);
  } catch {
    return NextResponse.json({ error: "Wallet capture failed. Retry completion is safe." }, { status: 502 });
  }

  // Only the trusted Python agent should call this, after physical printing is verified.
  await updateJob(jobId, { jobStatus: "completed", printPhase: "completed", printerStatus: "completed" });

  // Delete the uploaded document to free storage (best effort).
  let deleted = false;
  try {
    if (job.storagePath) {
      if (isSupabaseAdminConfigured() && !job.storagePath.startsWith("demo:")) {
        const { error } = await getSupabaseAdmin().storage.from("documents").remove([job.storagePath]);
        deleted = !error;
      } else if (isFirebaseAdminConfigured() && job.storagePath.startsWith("users/")) {
        // Firebase Storage deletion would require Admin storage bucket; skip here if not configured.
        // (Handled when using Supabase or demo.)
        deleted = false;
      } else if (job.localFileName) {
        const safeName = path.basename(job.localFileName);
        const full = path.join(process.cwd(), ".data", "uploads", safeName);
        if (safeName && safeName !== job.localFileName) throw new Error("Invalid demo file name");
        if (fs.existsSync(full)) { fs.unlinkSync(full); deleted = true; }
      }
    }
  } catch {
    // Best-effort cleanup; job is already marked completed.
  }

  return NextResponse.json({ ok: true, jobId, status: "completed", fileDeleted: deleted });
}
