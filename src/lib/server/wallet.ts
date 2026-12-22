import { getSupabaseAdmin, isSupabaseAdminConfigured } from "@/lib/supabase/admin";

export interface Wallet {
  userId: string;
  balanceKobo: number;
  reservedKobo: number;
  availableKobo: number;
  currency: string;
  updatedAt: string;
}

export interface WalletTransaction {
  id: string;
  type: "deposit" | "print_charge" | "refund" | "adjustment";
  amountKobo: number;
  status: "reserved" | "posted" | "reversed" | "failed";
  jobId: string | null;
  depositReference: string | null;
  reason: string | null;
  createdAt: string;
}

export function assertSupabaseWalletMode(): void {
  if (!isSupabaseAdminConfigured()) {
    throw new Error("Wallet requires Supabase admin configuration.");
  }
}

export function ngnToKobo(amountNgn: number): number {
  return Math.round(amountNgn * 100);
}

export function koboToNgn(amountKobo: number): number {
  return amountKobo / 100;
}

function rowToWallet(row: Record<string, unknown>): Wallet {
  const balanceKobo = Number(row.balance_kobo ?? 0);
  const reservedKobo = Number(row.reserved_kobo ?? 0);
  return {
    userId: String(row.user_id),
    balanceKobo,
    reservedKobo,
    availableKobo: balanceKobo - reservedKobo,
    currency: String(row.currency ?? "NGN"),
    updatedAt: String(row.updated_at ?? ""),
  };
}

function rowToTransaction(row: Record<string, unknown>): WalletTransaction {
  return {
    id: String(row.id),
    type: row.type as WalletTransaction["type"],
    amountKobo: Number(row.amount_kobo),
    status: row.status as WalletTransaction["status"],
    jobId: row.job_id ? String(row.job_id) : null,
    depositReference: row.deposit_reference ? String(row.deposit_reference) : null,
    reason: row.reason ? String(row.reason) : null,
    createdAt: String(row.created_at ?? ""),
  };
}

export async function getOrCreateWallet(userId: string): Promise<Wallet> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_ensure_wallet", { p_user_id: userId });
  if (error) throw new Error(error.message);
  return rowToWallet(data as Record<string, unknown>);
}

export async function getWalletTransactions(userId: string, limit = 50): Promise<WalletTransaction[]> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin()
    .from("wallet_transactions")
    .select("*")
    .eq("user_id", userId)
    .order("created_at", { ascending: false })
    .limit(limit);
  if (error) throw new Error(error.message);
  return (data || []).map((row) => rowToTransaction(row as Record<string, unknown>));
}

export async function creditVerifiedDeposit(reference: string, amountKobo: number): Promise<Record<string, unknown>> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_credit_wallet_deposit", {
    p_reference: reference,
    p_amount_kobo: amountKobo,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export async function reserveWalletFunds(
  userId: string,
  jobId: string,
  amountKobo: number,
  idempotencyKey: string
): Promise<Record<string, unknown>> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_reserve_wallet_funds", {
    p_user_id: userId,
    p_job_id: jobId,
    p_amount_kobo: amountKobo,
    p_idempotency_key: idempotencyKey,
  });
  if (error) {
    const msg = error.message || "";
    if (msg.includes("INSUFFICIENT_FUNDS")) throw new Error("INSUFFICIENT_FUNDS");
    throw new Error(msg);
  }
  return data as Record<string, unknown>;
}

export async function captureWalletReservation(jobId: string): Promise<Record<string, unknown>> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_capture_wallet_reservation", {
    p_job_id: jobId,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}

export async function releaseWalletReservation(jobId: string, reason: string): Promise<Record<string, unknown>> {
  assertSupabaseWalletMode();
  const { data, error } = await getSupabaseAdmin().rpc("autoprint_release_wallet_reservation", {
    p_job_id: jobId,
    p_reason: reason,
  });
  if (error) throw new Error(error.message);
  return data as Record<string, unknown>;
}
