import type { AppSettings } from "./types";

export const APP_NAME = process.env.NEXT_PUBLIC_APP_NAME || "AutoPrint";

export function getPublicSettings(): AppSettings {
  const pricePerPage = Number(process.env.NEXT_PUBLIC_PRICE_PER_PAGE_NGN || 50);
  const maximumFileSizeMb = Number(process.env.NEXT_PUBLIC_MAX_FILE_SIZE_MB || 15);
  const otpExpiryMinutes = Number(process.env.NEXT_PUBLIC_OTP_EXPIRY_MINUTES || 30);
  return {
    pricePerPage: Number.isFinite(pricePerPage) && pricePerPage > 0 ? pricePerPage : 50,
    maximumFileSizeMb: Number.isFinite(maximumFileSizeMb) && maximumFileSizeMb > 0 ? maximumFileSizeMb : 15,
    otpExpiryMinutes: Number.isFinite(otpExpiryMinutes) && otpExpiryMinutes > 0 ? otpExpiryMinutes : 30,
    supportedPaperSizes: ["A4"],
    supportedPrintModes: ["bw"],
    maxOtpAttempts: 5,
    supportEmail: process.env.NEXT_PUBLIC_SUPPORT_EMAIL || "support@autoprint.app",
  };
}

export function isSupabaseConfigured(): boolean {
  return Boolean(process.env.NEXT_PUBLIC_SUPABASE_URL && process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY);
}

export function isFirebaseConfigured(): boolean {
  return Boolean(
    process.env.NEXT_PUBLIC_FIREBASE_API_KEY &&
      process.env.NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN &&
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID &&
      process.env.NEXT_PUBLIC_FIREBASE_APP_ID
  );
}

// "Real" mode means Supabase is configured (preferred). Firebase remains as legacy fallback.
export const DEMO_MODE = !isSupabaseConfigured() && !isFirebaseConfigured();
export const REAL_MODE = isSupabaseConfigured();