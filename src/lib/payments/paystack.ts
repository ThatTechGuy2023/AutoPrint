import crypto from "crypto";

const PAYSTACK_BASE = "https://api.paystack.co";

export interface PaystackInitResult {
  authorization_url: string;
  access_code: string;
  reference: string;
}

export interface PaystackTransaction {
  id: number;
  reference: string;
  amount: number; // kobo
  currency: string;
  status: string;
  email?: string;
  metadata?: Record<string, unknown>;
}

function getSecretKey(): string {
  const key = process.env.PAYSTACK_SECRET_KEY || "";
  if (!key) throw new Error("PAYSTACK_SECRET_KEY is not configured.");
  return key;
}

function getWebhookSecret(): string {
  return process.env.PAYSTACK_WEBHOOK_SECRET || getSecretKey();
}

async function paystackFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set("Authorization", `Bearer ${getSecretKey()}`);
  if (init.body && !headers.has("Content-Type")) headers.set("Content-Type", "application/json");

  const res = await fetch(`${PAYSTACK_BASE}${path}`, { ...init, headers, cache: "no-store" });
  const data = (await res.json().catch(() => ({}))) as { status?: boolean; message?: string; data?: T };
  if (!res.ok || data.status === false) {
    throw new Error(data.message || `Paystack request failed (${res.status})`);
  }
  return data.data as T;
}

export async function initializePaystackTransaction(input: {
  email: string;
  amountKobo: number;
  reference: string;
  callbackUrl?: string;
  metadata?: Record<string, unknown>;
}): Promise<PaystackInitResult> {
  return paystackFetch<PaystackInitResult>("/transaction/initialize", {
    method: "POST",
    body: JSON.stringify({
      email: input.email,
      amount: input.amountKobo,
      currency: "NGN",
      reference: input.reference,
      callback_url: input.callbackUrl,
      metadata: input.metadata || {},
    }),
  });
}

export async function verifyPaystackTransaction(reference: string): Promise<PaystackTransaction> {
  return paystackFetch<PaystackTransaction>(
    `/transaction/verify/${encodeURIComponent(reference)}`,
    { method: "GET" }
  );
}

/** Verify x-paystack-signature against the exact raw request body. */
export function verifyPaystackWebhookSignature(rawBody: string, signature: string | null): boolean {
  if (!signature) return false;
  const expected = crypto
    .createHmac("sha512", getWebhookSecret())
    .update(rawBody, "utf8")
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(signature, "utf8");
  if (a.length !== b.length) return false;
  return crypto.timingSafeEqual(a, b);
}
