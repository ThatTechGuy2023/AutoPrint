import crypto from "crypto";

const OTP_SECRET = process.env.OTP_SECRET || "dev-only-autoprint-secret-change-me";

export function generateOtp(length = 6): string {
  // Cryptographically secure numeric OTP
  const digits = "0123456789";
  let otp = "";
  const bytes = crypto.randomBytes(length);
  for (let i = 0; i < length; i++) {
    otp += digits[bytes[i] % 10];
  }
  // avoid leading-zero bias concern is minor; for prototype this is acceptable.
  return otp;
}

export function hashOtp(jobId: string, otp: string): string {
  return crypto.createHmac("sha256", OTP_SECRET).update(`${jobId}:${otp}`).digest("hex");
}

export function verifyOtp(jobId: string, otp: string, expectedHash: string): boolean {
  const actual = hashOtp(jobId, otp);
  const a = Buffer.from(actual, "hex");
  const b = Buffer.from(expectedHash, "hex");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}

export function makeJobId(): string {
  const stamp = Date.now().toString(36).toUpperCase();
  const rand = crypto.randomBytes(3).toString("hex").toUpperCase();
  return `AP-${stamp}-${rand}`;
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function expiryIso(minutes: number): string {
  return new Date(Date.now() + minutes * 60 * 1000).toISOString();
}
