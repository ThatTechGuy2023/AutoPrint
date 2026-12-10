import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { getJob, updateJob } from "@/lib/server/jobsStore";
import { generateOtp, hashOtp, expiryIso, nowIso } from "@/lib/otp";
import { getPublicSettings } from "@/lib/config";
import type { PrintJob, PublicJob } from "@/lib/types";

function toPublicJob(job: PrintJob): PublicJob {
  const { otpHash, otpAttempts, otpRedeemedAt, localFileName, storagePath, ...rest } = job;
  return rest;
}

export async function POST(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });
  if (job.userId !== user.uid) return NextResponse.json({ error: "Forbidden." }, { status: 403 });

  if (job.paymentStatus === "paid") {
    return NextResponse.json({
      error: "This job is already paid. For security, the OTP is only shown once at payment time.",
      job: toPublicJob(job),
      alreadyPaid: true,
    }, { status: 409 });
  }
  if (job.jobStatus !== "awaiting_payment") {
    return NextResponse.json({ error: "This job cannot be paid in its current state." }, { status: 400 });
  }

  // Simulated payment: in production this would be confirmed by a verified gateway webhook.
  // We explicitly mark this as a test/simulated payment.
  const settings = getPublicSettings();
  const otp = generateOtp(6);
  const otpHash = hashOtp(job.jobId, otp);
  const otpExpiry = expiryIso(settings.otpExpiryMinutes);
  const now = nowIso();

  const updated = await updateJob(job.jobId, {
    paymentStatus: "paid",
    jobStatus: "paid", // kiosk/worker will move to queued/printing later
    otpHash,
    otpExpiry,
    otpAttempts: 0,
    updatedAt: now,
  });

  if (!updated) return NextResponse.json({ error: "Failed to update job." }, { status: 500 });

  return NextResponse.json({
    ok: true,
    simulated: true,
    message: "Simulated test payment confirmed. No real money was transferred.",
    otp, // returned ONCE; never stored in plain text
    job: toPublicJob(updated),
  });
}
