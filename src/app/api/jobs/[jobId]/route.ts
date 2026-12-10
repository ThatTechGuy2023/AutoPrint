import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { getJob, updateJob } from "@/lib/server/jobsStore";
import { computePricing, validateCreateJobInput } from "@/lib/pricing";
import type { CreateJobInput, PrintJob, PublicJob } from "@/lib/types";

function toPublicJob(job: PrintJob): PublicJob {
  const { otpHash, otpAttempts, otpRedeemedAt, localFileName, storagePath, ...rest } = job;
  return rest;
}

export async function GET(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.userId !== user.uid) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  return NextResponse.json({ job: toPublicJob(job) });
}

export async function PATCH(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.userId !== user.uid) return NextResponse.json({ error: "Forbidden." }, { status: 403 });
  if (job.paymentStatus !== "awaiting_payment" || job.jobStatus !== "awaiting_payment") {
    return NextResponse.json({ error: "Settings can no longer be changed for this job." }, { status: 400 });
  }

  let body: Partial<CreateJobInput>;
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 }); }

  const merged: CreateJobInput = {
    documentName: job.documentName,
    storagePath: job.storagePath,
    localFileName: job.localFileName,
    pageCount: job.pageCount,
    copies: body.copies ?? job.copies,
    pageRangeMode: body.pageRangeMode ?? job.pageRangeMode,
    pageRangeStart: body.pageRangeMode === "custom" ? (body.pageRangeStart ?? job.pageRangeStart) : null,
    pageRangeEnd: body.pageRangeMode === "custom" ? (body.pageRangeEnd ?? job.pageRangeEnd) : null,
    paperSize: (body.paperSize ?? job.paperSize) as CreateJobInput["paperSize"],
    colourMode: (body.colourMode ?? job.colourMode) as CreateJobInput["colourMode"],
    duplex: (body.duplex ?? job.duplex) as CreateJobInput["duplex"],
  };

  const err = validateCreateJobInput(merged);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  const { totalPrintedPages, pricePerPage, totalAmount } = computePricing({
    pageCount: merged.pageCount,
    copies: merged.copies,
    pageRangeMode: merged.pageRangeMode,
    pageRangeStart: merged.pageRangeStart ?? null,
    pageRangeEnd: merged.pageRangeEnd ?? null,
    duplex: merged.duplex,
  });

  const updated = await updateJob(job.jobId, {
    copies: merged.copies,
    pageRangeMode: merged.pageRangeMode,
    pageRangeStart: merged.pageRangeMode === "custom" ? (merged.pageRangeStart ?? null) : null,
    pageRangeEnd: merged.pageRangeMode === "custom" ? (merged.pageRangeEnd ?? null) : null,
    paperSize: merged.paperSize,
    colourMode: merged.colourMode,
    duplex: merged.duplex,
    totalPrintedPages,
    pricePerPage,
    totalAmount,
  });

  if (!updated) return NextResponse.json({ error: "Failed to update job." }, { status: 500 });
  return NextResponse.json({ job: toPublicJob(updated) });
}
