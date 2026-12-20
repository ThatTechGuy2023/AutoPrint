import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { createJob, getJobsByUser } from "@/lib/server/jobsStore";
import { validateCreateJobInput, computePricing } from "@/lib/pricing";
import { makeJobId, nowIso } from "@/lib/otp";
import type { CreateJobInput, PrintJob, PublicJob } from "@/lib/types";

function toPublicJob(job: PrintJob): PublicJob {
  const { otpHash, otpAttempts, otpRedeemedAt, localFileName, storagePath, ...rest } = job;
  return rest;
}

export async function GET(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const jobs = (await getJobsByUser(user.uid)).map(toPublicJob);
  return NextResponse.json({ jobs });
}

export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  let body: CreateJobInput;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const err = validateCreateJobInput(body);
  if (err) return NextResponse.json({ error: err }, { status: 400 });

  // server-side price calculation (never trust client)
  const { totalPrintedPages, pricePerPage, totalAmount } = computePricing({
    pageCount: body.pageCount,
    copies: body.copies,
    pageRangeMode: body.pageRangeMode,
    pageRangeStart: body.pageRangeStart ?? null,
    pageRangeEnd: body.pageRangeEnd ?? null,
    duplex: body.duplex,
  });

  const now = nowIso();
  const job: PrintJob = {
    jobId: makeJobId(),
    userId: user.uid,
    kioskId: body.kioskId ?? null,
    documentName: body.documentName.trim(),
    storagePath: body.storagePath ?? null,
    localFileName: body.localFileName ?? null,
    pageCount: body.pageCount,
    copies: body.copies,
    pageRangeMode: body.pageRangeMode,
    pageRangeStart: body.pageRangeMode === "custom" ? (body.pageRangeStart ?? null) : null,
    pageRangeEnd: body.pageRangeMode === "custom" ? (body.pageRangeEnd ?? null) : null,
    paperSize: body.paperSize,
    colourMode: body.colourMode,
    duplex: body.duplex,
    totalPrintedPages,
    pricePerPage,
    totalAmount,
    paymentStatus: "awaiting_payment",
    jobStatus: "awaiting_payment",
    otpHash: null,
    otpExpiry: null,
    otpAttempts: 0,
    otpRedeemedAt: null,
    printPhase: null,
    printerStatus: null,
    createdAt: now,
    updatedAt: now,
  };

  await createJob(job);
  return NextResponse.json({ job: toPublicJob(job) }, { status: 201 });
}
