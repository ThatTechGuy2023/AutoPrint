import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { isKioskAgentRequest } from "@/lib/server/kiosk";
import { createRfidTap, isValidUidHash } from "@/lib/server/rfid";

const TAP_TTL_SECONDS = 45;

/**
 * Pi agent posts the HMAC-SHA256 of a tapped card UID. Plaintext UIDs never
 * leave the Pi, and the returned tap token is a one-time opaque handle.
 */
export async function POST(req: NextRequest) {
  if (!isKioskAgentRequest(req)) {
    return NextResponse.json({ error: "Unauthorized agent." }, { status: 401 });
  }

  let body: { uidHash?: unknown; kioskId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  if (!isValidUidHash(body?.uidHash)) {
    return NextResponse.json({ error: "Invalid UID hash." }, { status: 400 });
  }
  const kioskId = typeof body.kioskId === "string" && body.kioskId.trim()
    ? body.kioskId.trim()
    : process.env.KIOSK_ID || "kiosk-01";

  const token = crypto.randomBytes(24).toString("base64url");
  try {
    const result = await createRfidTap({ kioskId, uidHash: body.uidHash, token, ttlSeconds: TAP_TTL_SECONDS });
    return NextResponse.json(
      {
        ok: true,
        tapToken: token,
        authorized: Boolean(result.authorized),
        expiresInSeconds: TAP_TTL_SECONDS,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Tap failed.";
    return NextResponse.json({ error: msg.includes("RFID_UID_SECRET") ? "RFID not configured." : "Tap failed." }, { status: 500 });
  }
}

/** Kiosk browser polls for a fresh pending tap token for this kiosk. */
export async function GET(req: NextRequest) {
  const kioskId = req.nextUrl.searchParams.get("kioskId") || process.env.KIOSK_ID || "kiosk-01";
  try {
    const { getSupabaseAdmin, isSupabaseAdminConfigured } = await import("@/lib/supabase/admin");
    if (!isSupabaseAdminConfigured()) {
      return NextResponse.json({ ok: false, error: "RFID not configured." }, { status: 503 });
    }
    const { data, error } = await getSupabaseAdmin()
      .from("kiosk_rfid_taps")
      .select("token")
      .eq("kiosk_id", kioskId)
      .eq("status", "pending")
      .gt("expires_at", new Date().toISOString())
      .order("created_at", { ascending: false })
      .limit(1);
    if (error) throw new Error(error.message);
    const token = Array.isArray(data) && data.length > 0 && typeof data[0]?.token === "string"
      ? data[0].token
      : null;
    return NextResponse.json(
      token ? { ok: true, tapToken: token } : { ok: false },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    console.error("RFID tap poll failed:", err instanceof Error ? err.message : "unknown error");
    return NextResponse.json({ ok: false, error: err instanceof Error ? err.message.slice(0, 200) : "Tap poll failed." }, { status: 500 });
  }
}
