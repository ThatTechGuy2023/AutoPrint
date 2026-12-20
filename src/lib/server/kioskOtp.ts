import { getPaidJobsForOtpLookup, updateJob } from "@/lib/server/jobsStore";
import { verifyOtp, nowIso } from "@/lib/otp";
import { getPublicSettings } from "@/lib/config";
import type { PrintJob } from "@/lib/types";

// Simple in-memory rate limit (per IP) for prototype, shared by all kiosk OTP entry points.
const attempts = new Map<string, { count: number; resetAt: number }>();

function rateLimit(key: string, limit: number, windowMs: number) {
  const now = Date.now();
  const entry = attempts.get(key);
  if (!entry || entry.resetAt < now) {
    attempts.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= limit) return false;
  entry.count += 1;
  return true;
}

export type RedeemOtpResult =
  | { ok: true; job: PrintJob }
  | { ok: false; status: number; error: string };

/**
 * Redeems a collection OTP using exactly the same rules as the existing
 * `/api/kiosk/verify-otp` endpoint: expiry, attempt limits, single use,
 * and a generic failure message that never reveals OTP ownership.
 */
export async function redeemKioskOtp(body: unknown, ip: string): Promise<RedeemOtpResult> {
  if (!rateLimit(`otp:${ip}`, 20, 10 * 60 * 1000)) {
    return { ok: false, status: 429, error: "Too many attempts. Try again later." };
  }

  const input = (body && typeof body === "object" ? body : {}) as { otp?: unknown; kioskId?: unknown };
  const otp = typeof input.otp === "string" ? input.otp.trim() : "";
  const kioskId = typeof input.kioskId === "string" && input.kioskId.trim() ? input.kioskId.trim() : null;
  if (!/^\d{4,6}$/.test(otp)) {
    return { ok: false, status: 400, error: "Invalid OTP format." };
  }

  const settings = getPublicSettings();
  const candidates = await getPaidJobsForOtpLookup();
  const now = nowIso();

  for (const job of candidates) {
    if (!job.otpHash || !job.otpExpiry) continue;
    if (new Date(job.otpExpiry).getTime() < Date.now()) {
      await updateJob(job.jobId, { jobStatus: "expired" });
      continue;
    }
    if (job.otpAttempts >= settings.maxOtpAttempts) continue;

    if (verifyOtp(job.jobId, otp, job.otpHash)) {
      const updated = await updateJob(job.jobId, {
        otpRedeemedAt: now,
        jobStatus: "queued",
        kioskId: kioskId ?? job.kioskId,
        otpAttempts: job.otpAttempts,
        printPhase: null,
        printerStatus: null,
      });
      return { ok: true, job: updated ?? job };
    }
  }

  // Increment attempts on recent paid jobs to slow brute force (coarse but useful for prototype).
  for (const job of candidates) {
    await updateJob(job.jobId, { otpAttempts: (job.otpAttempts || 0) + 1 });
  }

  return { ok: false, status: 401, error: "Invalid or expired OTP." };
}
