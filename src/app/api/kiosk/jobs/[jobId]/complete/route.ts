import { NextRequest, NextResponse } from "next/server";
import { getJob, updateJob } from "@/lib/server/jobsStore";
import { isSupabaseAdminConfigured, getSupabaseAdmin } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { getAdminDb } from "@/lib/firebase/admin";
import fs from "fs";
import path from "path";

export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const requiredKey = process.env.KIOSK_API_KEY;
  if (requiredKey) {
    const provided = req.headers.get("x-kiosk-key");
    if (provided !== requiredKey) return NextResponse.json({ error: "Unauthorized kiosk." }, { status: 401 });
  }

  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.paymentStatus !== "paid") return NextResponse.json({ error: "Job is not paid." }, { status: 400 });

  // Mark completed first.
  await updateJob(jobId, { jobStatus: "completed" });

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
        const full = path.join(process.cwd(), ".data", "uploads", job.localFileName);
        if (fs.existsSync(full)) { fs.unlinkSync(full); deleted = true; }
      }
    }
  } catch {
    // Best-effort cleanup; job is already marked completed.
  }

  return NextResponse.json({ ok: true, jobId, status: "completed", fileDeleted: deleted });
}
