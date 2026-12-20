import crypto from "crypto";

export const KIOSK_SESSION_COOKIE = "autoprint_kiosk_session";
const SESSION_TTL_SECONDS = 10 * 60;

type KioskSessionPayload = {
  j: string; // jobId
  k: string | null; // kioskId
  e: number; // expiry, unix seconds
  n: string; // nonce
};

function secret() {
  return process.env.KIOSK_SESSION_SECRET || `${process.env.OTP_SECRET || "dev-only-autoprint-secret-change-me"}:kiosk-session`;
}

function sign(payload: string) {
  return crypto.createHmac("sha256", secret()).update(payload).digest("base64url");
}

function encodeJson(value: unknown) {
  return Buffer.from(JSON.stringify(value)).toString("base64url");
}

function decodeJson(value: string): KioskSessionPayload | null {
  try {
    const parsed = JSON.parse(Buffer.from(value, "base64url").toString("utf8"));
    if (!parsed || typeof parsed.j !== "string" || typeof parsed.e !== "number" || typeof parsed.n !== "string") return null;
    return {
      j: parsed.j,
      k: typeof parsed.k === "string" ? parsed.k : null,
      e: parsed.e,
      n: parsed.n,
    };
  } catch {
    return null;
  }
}

export function createKioskSessionToken(jobId: string, kioskId: string | null): string {
  const payload: KioskSessionPayload = {
    j: jobId,
    k: kioskId,
    e: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS,
    n: crypto.randomBytes(12).toString("hex"),
  };
  const body = encodeJson(payload);
  return `${body}.${sign(body)}`;
}

export function verifyKioskSessionToken(token: string | undefined | null): KioskSessionPayload | null {
  if (!token) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const [body, signature] = parts;
  const expected = sign(body);
  const a = Buffer.from(signature);
  const b = Buffer.from(expected);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return null;
  const payload = decodeJson(body);
  if (!payload || payload.e < Math.floor(Date.now() / 1000)) return null;
  return payload;
}

export function sessionMaxAgeSeconds() {
  return SESSION_TTL_SECONDS;
}
