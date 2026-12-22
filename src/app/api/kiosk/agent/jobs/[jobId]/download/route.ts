import { NextRequest, NextResponse } from "next/server";
import { getJob, isJobAuthorizedForAgent } from "@/lib/server/jobsStore";
import { demoReadUpload } from "@/lib/demo/store";
import { isKioskAgentRequest } from "@/lib/server/kiosk";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";

function contentTypeFor(name: string) {
  const lower = name.toLowerCase();
  if (lower.endsWith(".pdf")) return "application/pdf";
  if (lower.endsWith(".png")) return "image/png";
  if (lower.endsWith(".jpg") || lower.endsWith(".jpeg")) return "image/jpeg";
  if (lower.endsWith(".webp")) return "image/webp";
  if (lower.endsWith(".doc")) return "application/msword";
  if (lower.endsWith(".docx")) return "application/vnd.openxmlformats-officedocument.wordprocessingml.document";
  return "application/octet-stream";
}

/**
 * Contract endpoint that streams the stored document to the local agent.
 * The browser never receives storage paths or service-role credentials.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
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
  if (!job.printPhase || job.printPhase === "received") {
    return NextResponse.json({ error: "Job has not been claimed by the agent." }, { status: 409 });
  }

  let bytes: Buffer | null = null;
  try {
    if (isSupabaseAdminConfigured() && job.storagePath && !job.storagePath.startsWith("demo:")) {
      const { data, error } = await getSupabaseAdmin().storage.from("documents").download(job.storagePath);
      if (error || !data) throw new Error("storage download failed");
      bytes = Buffer.from(await data.arrayBuffer());
    } else if (job.localFileName) {
      bytes = demoReadUpload(job.localFileName);
    } else if (isFirebaseAdminConfigured()) {
      // Legacy Firebase Storage downloads are not implemented in this kiosk contract.
      return NextResponse.json({ error: "Legacy storage download is unavailable." }, { status: 501 });
    }
  } catch {
    return NextResponse.json({ error: "Document download failed." }, { status: 502 });
  }

  if (!bytes || bytes.length === 0) {
    return NextResponse.json({ error: "Document download failed." }, { status: 502 });
  }

  const safeName = job.documentName.replace(/[^a-zA-Z0-9._-]/g, "_") || "document.pdf";
  return new NextResponse(new Uint8Array(bytes), {
    status: 200,
    headers: {
      "Content-Type": contentTypeFor(job.documentName),
      "Content-Disposition": `attachment; filename="${safeName}"`,
      "Content-Length": String(bytes.length),
      "Cache-Control": "no-store",
    },
  });
}
