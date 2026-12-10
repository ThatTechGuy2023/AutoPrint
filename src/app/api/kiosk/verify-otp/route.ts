import { NextRequest, NextResponse } from "next/server";
import { getPaidJobsForOtpLookup, updateJob } from "@/lib/server/jobsStore";
import { verifyOtp, nowIso } from "@/lib/otp";
import { getPublicSettings } from "@/lib/config";

// Simple in-memory rate limit (per IP) for prototype.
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

export async function POST(req: NextRequest) {
  // Kiosk boundary: in production require a service key. In local demo, KIOSK_API_KEY is optional.
  const requiredKey = process.env.KIOSK_API_KEY;
  if (requiredKey) {
    const provided = req.headers.get("x-kiosk-key");
    if (provided !== requiredKey) return NextResponse.json({ error: "Unauthorized kiosk." }, { status: 401 });
  }
  const ip = req.headers.get("x-forwarded-for") || "local";
  if (!rateLimit(`otp:${ip}`, 20, 10 * 60 * 1000)) {
    return NextResponse.json({ error: "Too many attempts. Try again later." }, { status: 429 });
  }

  let body: { otp?: string; kioskId?: string };
  try { body = await req.json(); } catch { return NextResponse.json({ error: "Invalid JSON." }, { status: 400 }); }
  const otp = (body.otp || "").trim();
  const kioskId = (body.kioskId || "").trim() || null;
  if (!/^\d{4,6}$/.test(otp)) return NextResponse.json({ error: "Invalid OTP format." }, { status: 400 });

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

    const ok = verifyOtp(job.jobId, otp, job.otpHash);
    if (ok) {
      // Mark as redeemed/queued for printing. The Raspberry Pi would then download/print.
      const updated = await updateJob(job.jobId, {
        otpRedeemedAt: now,
        jobStatus: "queued",
        kioskId: kioskId ?? job.kioskId,
        otpAttempts: job.otpAttempts,
      });
      return NextResponse.json({
        ok: true,
        job: {
          jobId: updated?.jobId,
          documentName: updated?.documentName,
          storagePath: updated?.storagePath ?? null,
          copies: updated?.copies,
          pageRangeMode: updated?.pageRangeMode,
          pageRangeStart: updated?.pageRangeStart,
          pageRangeEnd: updated?.pageRangeEnd,
          paperSize: updated?.paperSize,
          colourMode: updated?.colourMode,
          duplex: updated?.duplex,
          totalPrintedPages: updated?.totalPrintedPages,
        },
      });
    }
  }

  // Increment attempts on recent paid jobs to slow brute force (coarse but useful for prototype).
  for (const job of candidates) {
    await updateJob(job.jobId, { otpAttempts: (job.otpAttempts || 0) + 1 });
  }

  return NextResponse.json({ error: "Invalid or expired OTP." }, { status: 401 });
}
