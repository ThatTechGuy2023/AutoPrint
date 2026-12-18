import { isSupabaseAdminConfigured, getSupabaseAdmin } from "@/lib/supabase/admin";
import { isFirebaseAdminConfigured, getAdminDb } from "@/lib/firebase/admin";
import { demoCreateJob, demoGetJob, demoGetJobsByUser, demoGetPaidJobsForOtpLookup, demoUpdateJob } from "@/lib/demo/store";
import type { PrintJob } from "@/lib/types";

const COLLECTION = "printJobs";
const TABLE = "print_jobs";

function useSupabase() { return isSupabaseAdminConfigured(); }
function useFirestore() { return !useSupabase() && isFirebaseAdminConfigured(); }

function toRow(job: PrintJob) {
  return {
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
    job_status: job.jobStatus,
    otp_hash: job.otpHash,
    otp_expiry: job.otpExpiry,
    otp_attempts: job.otpAttempts,
    otp_redeemed_at: job.otpRedeemedAt,
    created_at: job.createdAt,
    updated_at: job.updatedAt,
  };
}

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
    jobStatus: row.job_status,
    otpHash: row.otp_hash ?? null,
    otpExpiry: row.otp_expiry ?? null,
    otpAttempts: row.otp_attempts ?? 0,
    otpRedeemedAt: row.otp_redeemed_at ?? null,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function getJobsByUser(userId: string): Promise<PrintJob[]> {
  if (useSupabase()) {
    const { data, error } = await getSupabaseAdmin().from(TABLE).select("*").eq("user_id", userId).order("created_at", { ascending: false });
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow);
  }
  if (useFirestore()) {
    const db = await getAdminDb();
    const snap = await db.collection(COLLECTION).where("userId", "==", userId).orderBy("createdAt", "desc").get();
    return snap.docs.map((d) => d.data() as PrintJob);
  }
  return demoGetJobsByUser(userId);
}

export async function getJob(jobId: string): Promise<PrintJob | null> {
  if (useSupabase()) {
    const { data, error } = await getSupabaseAdmin().from(TABLE).select("*").eq("job_id", jobId).maybeSingle();
    if (error) throw new Error(error.message);
    return data ? fromRow(data) : null;
  }
  if (useFirestore()) {
    const db = await getAdminDb();
    const doc = await db.collection(COLLECTION).doc(jobId).get();
    return doc.exists ? (doc.data() as PrintJob) : null;
  }
  return demoGetJob(jobId);
}

export async function getPaidJobsForOtpLookup(): Promise<PrintJob[]> {
  if (useSupabase()) {
    const { data, error } = await getSupabaseAdmin()
      .from(TABLE)
      .select("*")
      .eq("payment_status", "paid")
      .is("otp_redeemed_at", null);
    if (error) throw new Error(error.message);
    return (data || []).map(fromRow).filter((j) => j.otpHash && !j.otpRedeemedAt);
  }
  if (useFirestore()) {
    const db = await getAdminDb();
    const snap = await db.collection(COLLECTION).where("paymentStatus", "==", "paid").where("otpRedeemedAt", "==", null).get();
    return snap.docs.map((d) => d.data() as PrintJob).filter((j) => j.otpHash && !j.otpRedeemedAt);
  }
  return demoGetPaidJobsForOtpLookup();
}

export async function createJob(job: PrintJob): Promise<PrintJob> {
  if (useSupabase()) {
    const { error } = await getSupabaseAdmin().from(TABLE).insert(toRow(job));
    if (error) throw new Error(error.message);
    return job;
  }
  if (useFirestore()) {
    const db = await getAdminDb();
    await db.collection(COLLECTION).doc(job.jobId).set(job);
    return job;
  }
  return demoCreateJob(job);
}

export async function updateJob(jobId: string, patch: Partial<PrintJob>): Promise<PrintJob | null> {
  if (useSupabase()) {
    const existing = await getJob(jobId);
    if (!existing) return null;
    const updated = { ...existing, ...patch, updatedAt: new Date().toISOString() };
    const { error } = await getSupabaseAdmin().from(TABLE).update(toRow(updated)).eq("job_id", jobId);
    if (error) throw new Error(error.message);
    return updated;
  }
  if (useFirestore()) {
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
