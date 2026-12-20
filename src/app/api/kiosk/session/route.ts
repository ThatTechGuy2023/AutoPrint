import { NextResponse } from "next/server";
import { KIOSK_SESSION_COOKIE } from "@/lib/kiosk/session";

/** Clears the signed kiosk session when a user cancels, finishes or the idle timer fires. */
export async function DELETE() {
  const res = NextResponse.json({ ok: true });
  res.headers.set("Cache-Control", "no-store");
  res.cookies.set({
    name: KIOSK_SESSION_COOKIE,
    value: "",
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/api/kiosk",
    maxAge: 0,
  });
  return res;
}
