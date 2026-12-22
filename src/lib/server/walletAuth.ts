import { getJob, getStaleWalletPrintingJobs, isJobAuthorizedForAgent, updateJob } from "@/lib/server/jobsStore";
import {
  captureWalletReservation,
  ngnToKobo,
  releaseWalletReservation,
  reserveWalletFunds,
} from "@/lib/server/wallet";
import { computePricing } from "@/lib/pricing";
import { nowIso } from "@/lib/otp";
import type { PrintJob } from "@/lib/types";

export class WalletAuthError extends Error {
  status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = "WalletAuthError";
    this.status = status;
  }
}

/** Recompute the charge from server-side settings; never trust a client amount. */
export function expectedWalletAmountKobo(job: PrintJob): number {
  const { totalAmount } = computePricing({
    pageCount: job.pageCount,
    copies: job.copies,
    pageRangeMode: job.pageRangeMode,
    pageRangeStart: job.pageRangeStart,
    pageRangeEnd: job.pageRangeEnd,
    duplex: job.duplex,
  });
  if (totalAmount !== job.totalAmount) {
    throw new WalletAuthError("Job pricing has changed. Please refresh and try again.", 409);
  }
  const kobo = ngnToKobo(totalAmount);
  if (!Number.isInteger(kobo) || kobo <= 0) {
    throw new WalletAuthError("Invalid job amount.", 400);
  }
  return kobo;
}

/**
 * Atomically reserve wallet funds and authorise a single job for printing.
 * The wallet RPC is the authority: one active charge per job, no overdraft,
 * and idempotent retries cannot double-charge or double-queue.
 */
export async function authorizeWalletJobForPrint(input: {
  userId: string;
  jobId: string;
  kioskId?: string | null;
}): Promise<{ job: PrintJob; amountKobo: number; transactionId: string }> {
  const { userId, jobId, kioskId } = input;
  const job = await getJob(jobId);
  if (!job) throw new WalletAuthError("Job not found.", 404);
  if (job.userId !== userId) throw new WalletAuthError("Forbidden.", 403);

  // Idempotent: already authorised for wallet printing.
  if (job.paymentMethod === "wallet" && isJobAuthorizedForAgent(job)) {
    return {
      job,
      amountKobo: ngnToKobo(job.totalAmount),
      transactionId: job.walletTransactionId ?? "",
    };
  }
  if (job.paymentStatus !== "awaiting_payment" || job.jobStatus !== "awaiting_payment") {
    throw new WalletAuthError("This job cannot be paid with your wallet in its current state.", 409);
  }

  const amountKobo = expectedWalletAmountKobo(job);
  let reservation: Record<string, unknown>;
  try {
    reservation = await reserveWalletFunds(userId, jobId, amountKobo, `reserve:${jobId}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not reserve wallet funds.";
    if (message.includes("INSUFFICIENT_FUNDS")) {
      throw new WalletAuthError("Insufficient wallet balance. Please top up your wallet.", 402);
    }
    throw new WalletAuthError("Could not reserve wallet funds. Please try again.", 502);
  }

  const transactionId = String(reservation.transaction_id ?? "");
  try {
    const updated = await updateJob(jobId, {
      paymentStatus: "paid",
      paymentMethod: "wallet",
      walletTransactionId: transactionId || null,
      authorizedAt: nowIso(),
      jobStatus: "queued",
      kioskId: kioskId ?? job.kioskId,
      otpHash: null,
      otpExpiry: null,
      otpAttempts: 0,
      printPhase: "received",
      printerStatus: "waiting_for_agent",
    });
    if (!updated) throw new Error("Job update returned no row.");
    return { job: updated, amountKobo, transactionId };
  } catch {
    // Never leave an orphan reservation if the job update failed.
    try {
      await releaseWalletReservation(jobId, "authorization_update_failed");
    } catch {
      // Logged by the RPC; the watchdog also cleans up orphaned holds.
    }
    throw new WalletAuthError("Could not authorise the job. Your wallet was not charged.", 500);
  }
}

/** Cancel a wallet authorisation before the Pi agent claims it (releases the hold). */
export async function cancelWalletAuthorization(
  jobId: string,
  userId: string,
  reason = "cancelled_before_print"
): Promise<PrintJob | null> {
  const job = await getJob(jobId);
  if (!job) throw new WalletAuthError("Job not found.", 404);
  if (job.userId !== userId) throw new WalletAuthError("Forbidden.", 403);
  if (job.paymentMethod !== "wallet" || job.paymentStatus !== "paid") {
    return job;
  }
  if (job.jobStatus !== "queued" || (job.printPhase && job.printPhase !== "received")) {
    throw new WalletAuthError("This job has already been sent to the printer and cannot be cancelled.", 409);
  }
  await releaseWalletReservation(jobId, reason);
  return updateJob(jobId, {
    paymentStatus: "awaiting_payment",
    jobStatus: "awaiting_payment",
    walletTransactionId: null,
    authorizedAt: null,
    printPhase: null,
    printerStatus: null,
  });
}

/** Capture the reserved charge only after the agent verifies CUPS completion. */
export async function captureWalletChargeIfNeeded(job: PrintJob): Promise<void> {
  if (job.paymentMethod !== "wallet" || job.paymentStatus !== "paid") return;
  await captureWalletReservation(job.jobId);
}

/** Release a hold or refund a captured charge on failure / interruption. */
export async function reverseWalletChargeIfNeeded(job: PrintJob, reason: string): Promise<void> {
  if (job.paymentMethod !== "wallet" || job.paymentStatus !== "paid") return;
  await releaseWalletReservation(job.jobId, reason);
}

export const WALLET_PRINT_WATCHDOG_MINUTES = 10;

/**
 * Reverses wallet charges for jobs stuck in "printing" when the agent dies
 * or loses connectivity before reporting completion. Best-effort and idempotent:
 * a late completion can still be rejected because the job is marked failed.
 */
export async function runWalletWatchdog(): Promise<{ reversed: string[]; errors: string[] }> {
  const cutoff = new Date(Date.now() - WALLET_PRINT_WATCHDOG_MINUTES * 60_000).toISOString();
  const stale = await getStaleWalletPrintingJobs(cutoff);
  const reversed: string[] = [];
  const errors: string[] = [];
  for (const job of stale) {
    try {
      await reverseWalletChargeIfNeeded(job, "watchdog_print_interrupted");
      await updateJob(job.jobId, {
        jobStatus: "failed",
        printPhase: "failed",
        printerStatus: "interrupted",
      });
      reversed.push(job.jobId);
    } catch (err) {
      errors.push(`${job.jobId}: ${err instanceof Error ? err.message : "reversal failed"}`);
    }
  }
  return { reversed, errors };
}
