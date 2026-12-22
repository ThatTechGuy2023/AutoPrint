import crypto from "crypto";
import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export interface RfidCard {
  id: string;
  uidHash: string;
  userId: string;
  status: "active" | "lost" | "deactivated" | "replaced";
  label: string | null;
  issuedAt: string;
  deactivatedAt: string | null;
  replacedByCardId: string | null;
  createdAt: string;
}

export function assertRfidMode(): void {
  if (!isSupabaseAdminConfigured()) {
    throw new Error("RFID requires Supabase admin configuration.");
  }
  if (!process.env.RFID_UID_SECRET || process.env.RFID_UID_SECRET.length < 16) {
    throw new Error("RFID_UID_SECRET is not configured.");
  }
}

/** HMAC-SHA256 of the card UID. Plaintext UIDs are never stored or logged. */
export function hashRfidUid(uid: string): string {
  assertRfidMode();
  const normalized = uid.trim().toUpperCase().replace(/[\s:-]/g, "");
  if (!/^[A-F0-9]{6,32}$/.test(normalized)) {
    throw new Error("INVALID_UID");
  }
  return crypto.createHmac("sha256", process.env.RFID_UID_SECRET as string).update(normalized).digest("hex");
}

export function isValidUidHash(value: unknown): value is string {
  return typeof value === "string" && /^[a-f0-9]{64}$/.test(value);
}

function rowToCard(row: Record<string, unknown>): RfidCard {
  return {
    id: String(row.id),
    uidHash: String(row.uid_hash),
    userId: String(row.user_id),
    status: row.status as RfidCard["status"],
    label: row.label ? String(row.label) : null,
    issuedAt: String(row.issued_at ?? ""),
    deactivatedAt: row.deactivated_at ? String(row.deactivated_at) : null,
    replacedByCardId: row.replaced_by_card_id ? String(row.replaced_by_card_id) : null,
    createdAt: String(row.created_at ?? ""),
  };
}

export async function getCardsForUser(userId: string): Promise<RfidCard[]> {
  assertRfidMode();
  const { data, error } = await getSupabaseAdmin()
    .from("rfid_cards")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false });
  if (error) throw new Error(error.message);
  return (data || []).map((row) => rowToCard(row as Record<string, unknown>));
}

export async function createRfidTap(input: {
  kioskId: string;
  uidHash: string;
  token: string;
  ttlSeconds?: number;
}): Promise<Record<string, unknown>> {
  assertRfidMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_create_rfid_tap", {
    p_kiosk_id: input.kioskId,
    p_uid_hash: input.uidHash,
    p_token: input.token,
    p_ttl_seconds: input.ttlSeconds ?? 45,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export async function consumeRfidTap(token: string, kioskId: string): Promise<Record<string, unknown>> {
  assertSupabaseAdminCheck();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_consume_rfid_tap", {
    p_token: token,
    p_kiosk_id: kioskId,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

function assertSupabaseAdminCheck(): void {
  if (!isSupabaseAdminConfigured()) {
    throw new Error("RFID requires Supabase admin configuration.");
  }
}

export async function linkRfidCard(input: {
  userId: string;
  uidHash: string;
  label?: string | null;
  replaceCardId?: string | null;
}): Promise<Record<string, unknown>> {
  assertRfidMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_link_rfid_card", {
    p_user_id: input.userId,
    p_uid_hash: input.uidHash,
    p_label: input.label ?? null,
    p_replace_card_id: input.replaceCardId ?? null,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export async function deactivateRfidCard(input: {
  userId: string;
  cardId: string;
  reason?: "lost" | "deactivated" | "replaced";
}): Promise<Record<string, unknown>> {
  assertRfidMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_deactivate_rfid_card", {
    p_user_id: input.userId,
    p_card_id: input.cardId,
    p_reason: input.reason ?? "lost",
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

/** Atomically links the most recent unlinked card tapped at this kiosk. */
export async function enrollTappedCard(input: {
  userId: string;
  kioskId: string;
  label?: string | null;
  replaceCardId?: string | null;
}): Promise<Record<string, unknown>> {
  assertRfidMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_enroll_rfid_tap", {
    p_user_id: input.userId,
    p_kiosk_id: input.kioskId,
    p_label: input.label ?? null,
    p_replace_card_id: input.replaceCardId ?? null,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}
