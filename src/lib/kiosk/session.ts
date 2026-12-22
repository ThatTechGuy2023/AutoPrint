import crypto from "crypto";
import type { NextResponse } from "next/server";

export const KIOSK_SESSION_COOKIE = "autoprint_kiosk_session";
const SESSION_TTL_SECONDS = 10 * 60;
const CARD_SESSION_TTL_SECONDS = 5 * 60;

type KioskSessionPayload = {
  j: string; // jobId (empty for card sessions)
  k: string | null; // kioskId
  e: number; // expiry, unix seconds
  n: string; // nonce
  u?: string; // card-authenticated student user id
  c?: string; // card id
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
      u: typeof parsed.u === "string" ? parsed.u : undefined,
      c: typeof parsed.c === "string" ? parsed.c : undefined,
    };
  } catch {
    return null;
  }
}

export function createKioskSessionToken(jobId: string, kioskId: string | null): string {
  return signToken({ j: jobId, k: kioskId, e: Math.floor(Date.now() / 1000) + SESSION_TTL_SECONDS, n: crypto.randomBytes(12).toString("hex") });
}

/** Short-lived session created only after a signed one-time Pi RFID tap resolves to an active card. */
export function createCardKioskSessionToken(userId: string, cardId: string, kioskId: string | null): string {
  return signToken({
    j: "",
    k: kioskId,
    e: Math.floor(Date.now() / 1000) + CARD_SESSION_TTL_SECONDS,
    n: crypto.randomBytes(12).toString("hex"),
    u: userId,
    c: cardId,
  });
}

function signToken(payload: KioskSessionPayload): string {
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

export function getCardKioskSession(req: Request): KioskSessionPayload | null {
  const cookieHeader = req.headers.get("cookie") || "";
  const match = cookieHeader.match(/(?:^|;\s*)autoprint_kiosk_session=([^;]+)/);
  if (!match) return null;
  const session = verifyKioskSessionToken(decodeURIComponent(match[1]));
  return session && session.u ? session : null;
}

export function sessionMaxAgeSeconds() {
  return SESSION_TTL_SECONDS;
}

export function cardSessionMaxAgeSeconds() {
  return CARD_SESSION_TTL_SECONDS;
}

export function setKioskSessionCookie(res: NextResponse, token: string, maxAgeSeconds: number) {
  res.cookies.set({
    name: KIOSK_SESSION_COOKIE,
    value: token,
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/kiosk",
    maxAge: maxAgeSeconds,
  });
}
