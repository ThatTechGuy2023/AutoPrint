import { NextRequest, NextResponse } from "next/server";
import { redeemKioskOtp } from "@/lib/server/kioskOtp";
import { toBrowserKioskJob } from "@/lib/server/kiosk";
import { createKioskSessionToken, KIOSK_SESSION_COOKIE, sessionMaxAgeSeconds } from "@/lib/kiosk/session";

/**
 * Browser-facing wrapper around the existing OTP redemption logic.
 * It uses an httpOnly, signed, short-lived cookie so no kiosk secret is
 * ever available to frontend JavaScript.
 */
export async function POST(req: NextRequest) {
  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 });
  }

  const input = (body && typeof body === "object" ? body : {}) as { otp?: unknown };
  const ip = req.headers.get("x-forwarded-for") || "local";
  const result = await redeemKioskOtp({ otp: input.otp, kioskId: process.env.KIOSK_ID || "kiosk-01" }, ip);

  if (!result.ok) {
    // Generic, stable messages only. Never pass through database or server errors.
    const error =
      result.status === 429
        ? "Too many attempts. Please wait a few minutes and try again."
        : result.status === 400
          ? "Enter the 6-digit code shown after payment."
          : "That code is invalid or has expired. Please check it and try again.";
    return NextResponse.json({ error }, { status: result.status });
  }

  const res = NextResponse.json({
    ok: true,
    job: toBrowserKioskJob(result.job),
    sessionExpiresInSeconds: sessionMaxAgeSeconds(),
  });
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set({
    name: KIOSK_SESSION_COOKIE,
    value: createKioskSessionToken(result.job.jobId, process.env.KIOSK_ID || "kiosk-01"),
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/kiosk",
    maxAge: sessionMaxAgeSeconds(),
  });
  return res;
}
