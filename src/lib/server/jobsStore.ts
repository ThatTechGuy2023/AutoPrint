import { isSupabaseAdminConfigured, getSupabaseAdmin } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured, getAdminDb } from "@/lib/firebase/admin";
import { demoCreateJob, demoGetAllJobs, demoGetJob, demoGetJobsByUser, demoGetPaidJobsForOtpLookup, demoUpdateJob } from "@/lib/demo/store";
import type { PrintJob } from "@/lib/types";

const COLLECTION = "printJobs";
const TABLE = "print_jobs";

function shouldUseSupabase() { return isSupabaseAdminConfigured(); }
function shouldUseFirestore() { return !shouldUseSupabase() && isFirebaseAdminConfigured(); }

function toRow(job: PrintJob) {
  const row: Record<string, unknown> = {
    job_id: job.jobId,
    user_id: job.userId,
    kiosk_id: job.kioskId,
    document_name: job.documentName,
    storage_path: job.storagePath,
    local_file_name: job.localFileName ?? null,
    page_count: job.pageCount,
    copies: job.copies,
    page_range_mode: job.pageRangeMode,
    page_range_start: job.pageRangeStart,
    page_range_end: job.pageRangeEnd,
    paper_size: job.paperSize,
    colour_mode: job.colourMode,
    duplex: job.duplex,
    total_printed_pages: job.totalPrintedPages,
    price_per_page: job.pricePerPage,
    total_amount: job.totalAmount,
    payment_status: job.paymentStatus,
    payment_method: job.paymentMethod ?? "otp",
    wallet_transaction_id: job.walletTransactionId ?? null,
    authorized_at: job.authorizedAt ?? null,
    job_status: job.jobStatus,
    otp_hash: job.otpHash,
    otp_expiry: job.otpExpiry,
    otp_attempts: job.otpAttempts,
    otp_redeemed_at: job.otpRedeemedAt,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  };

  // Additive columns are only written when used. This keeps the existing
  // student flow working until the Supabase migration in schema.sql is run.
  if (job.printPhase != null || job.printerStatus != null) {
    row.print_phase = job.printPhase ?? null;
    row.printer_status = job.printerStatus ?? null;
  }
  return row;
}

// Supabase rows are schema-defined; a narrow cast keeps this adapter simple.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function fromRow(row: any): PrintJob {
  return {
    jobId: row.job_id,
    userId: row.user_id,
    kioskId: row.kiosk_id ?? null,
    documentName: row.document_name,
    storagePath: row.storage_path ?? null,
    localFileName: row.local_file_name ?? null,
    pageCount: row.page_count,
    copies: row.copies,
    pageRangeMode: row.page_range_mode,
    pageRangeStart: row.page_range_start ?? null,
    pageRangeEnd: row.page_range_end ?? null,
    paperSize: row.paper_size,
    colourMode: row.colour_mode,
    duplex: row.duplex,
    totalPrintedPages: row.total_printed_pages,
    pricePerPage: row.price_per_page,
    totalAmount: row.total_amount,
    paymentStatus: row.payment_status,
    paymentMethod: row.payment_method ?? "otp",
    walletTransactionId: row.wallet_transaction_id ?? null,
    authorizedAt: row.authorized_at ?? null,
    jobStatus: row.job_status,
    otpHash: row.otp_hash ?? null,
    otpExpiry: row.otp_expiry ?? null,
    otpAttempts: row.otp_attempts ?? 0,
    otpRedeemedAt: row.otp_redeemed_at ?? null,
    printPhase: row.print_phase ?? null,
    printerStatus: row.printer_status ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getJobsByUser(userId: string): Promise<PrintJob[]> {
  if (shouldUseSupabase()) {
    const { data, error } = await getSupabaseAdmin().from(TABLE).select("*").eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow);
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const snap = await db.collection(COLLECTION).where("userId", "==", userId).orderBy("createdAt", "desc").get();
    return snap.docs.map((d) => d.data() as PrintJob);
  }
  return demoGetJobsByUser(userId);
}

export async function getJob(jobId: string): Promise<PrintJob | null> {
  if (shouldUseSupabase()) {
    const { data, error } = await getSupabaseAdmin().from(TABLE).select("*").eq("job_id", jobId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? fromRow(data) : null;
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const doc = await db.collection(COLLECTION).doc(jobId).get();
    return doc.exists ? (doc.data() as PrintJob) : null;
  }
  return demoGetJob(jobId);
}

export async function getPaidJobsForOtpLookup(): Promise<PrintJob[]> {
  if (shouldUseSupabase()) {
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select("*")
      .eq("payment_status", "paid")
      .is("otp_redeemed_at", null)
      .or("payment_method.is.null,payment_method.eq.otp");
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow).filter((j) => j.otpHash && !j.otpRedeemedAt);
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const snap = await db.collection(COLLECTION).where("paymentStatus", "==", "paid").where("otpRedeemedAt", "==", null).get();
    return snap.docs.map((d) => d.data() as PrintJob).filter((j) => j.otpHash && !j.otpRedeemedAt && (!j.paymentMethod || j.paymentMethod === "otp"));
  }
  return demoGetPaidJobsForOtpLookup().filter((j) => !j.paymentMethod || j.paymentMethod === "otp");
}

/** Wallet-authorized jobs are confirmed by authorizedAt, not by an OTP. */
export function isJobAuthorizedForAgent(job: PrintJob): boolean {
  if (job.paymentStatus !== "paid") return false;
  if (job.paymentMethod === "wallet") {
    return Boolean(job.authorizedAt && job.walletTransactionId);
  }
  return Boolean(job.otpRedeemedAt);
}

export async function getQueuedPrintJobs(): Promise<PrintJob[]> {
  if (shouldUseSupabase()) {
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select("*")
      .eq("payment_status", "paid")
      .eq("job_status", "queued")
      .order("updated_at", { ascending: true });
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow).filter((j) => isJobAuthorizedForAgent(j) && Boolean(j.printPhase));
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const snap = await db
      .collection(COLLECTION)
      .where("paymentStatus", "==", "paid")
      .where("jobStatus", "==", "queued")
      .get();
    return snap.docs.map((d) => d.data() as PrintJob).filter((j) => isJobAuthorizedForAgent(j) && Boolean(j.printPhase));
  }
  return demoGetAllJobs().filter((j) => j.paymentStatus === "paid" && j.jobStatus === "queued" && isJobAuthorizedForAgent(j) && Boolean(j.printPhase));
}

/** Wallet jobs stuck in printing past the watchdog window (interrupted/crashed agent). */
export async function getStaleWalletPrintingJobs(cutoffIso: string): Promise<PrintJob[]> {
  if (shouldUseSupabase()) {
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select("*")
      .eq("payment_method", "wallet")
      .eq("payment_status", "paid")
      .eq("job_status", "printing")
      .lt("updated_at", cutoffIso);
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow);
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const snap = await db.collection(COLLECTION).where("paymentMethod", "==", "wallet").where("jobStatus", "==", "printing").get();
    return snap.docs.map((d) => d.data() as PrintJob).filter((j) => j.updatedAt < cutoffIso);
  }
  return demoGetAllJobs().filter((j) => j.paymentMethod === "wallet" && j.jobStatus === "printing" && j.updatedAt < cutoffIso);
}

export async function createJob(job: PrintJob): Promise<PrintJob> {
  if (shouldUseSupabase()) {
    const { error } = await getSupabaseAdmin().from(TABLE).insert(toRow(job));
    if (error) throw new Error(error.message);
    return job;
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    await db.collection(COLLECTION).doc(job.jobId).set(job);
    return job;
  }
  return demoCreateJob(job);
}

export async function updateJob(jobId: string, patch: Partial<PrintJob>): Promise<PrintJob | null> {
  if (shouldUseSupabase()) {
    const existing = await getJob(jobId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    const { error } = await getSupabaseAdmin().from(TABLE).update(toRow(updated)).eq("job_id", jobId);
    if (error) throw new Error(error.message);
    return updated;
  }
  if (shouldUseFirestore()) {
    const db = await getAdminDb();
    const ref = db.collection(COLLECTION).doc(jobId);
    const doc = await ref.get();
    if (!doc.exists) return null;
    const updated = { ...(doc.data() as PrintJob), ...patch, updatedAt: new Date().toISOString() };
    await ref.set(updated, { merge: true });
    return updated;
  }
  return demoUpdateJob(jobId, patch);
}
