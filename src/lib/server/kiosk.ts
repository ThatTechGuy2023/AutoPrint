import type { NextRequest } from "next/server";
import type { PrintJob } from "@/lib/types";
import { KIOSK_SESSION_COOKIE, verifyKioskSessionToken } from "@/lib/kiosk/session";

export function isKioskAgentRequest(req: NextRequest): boolean {
  const agentKey = process.env.KIOSK_AGENT_API_KEY;
  if (agentKey) return req.headers.get("x-agent-key") === agentKey;

  // Fallback: a deployment may use the existing kiosk key as the shared secret.
  const kioskKey = process.env.KIOSK_API_KEY;
  if (kioskKey) return req.headers.get("x-kiosk-key") === kioskKey;

  // No server-to-server secret configured: allow local development only.
  return process.env.NODE_ENV !== "production";
}

export function isBrowserKioskSession(req: NextRequest, jobId: string): boolean {
  const session = verifyKioskSessionToken(req.cookies.get(KIOSK_SESSION_COOKIE)?.value);
  return Boolean(session && session.j === jobId);
}

/** Fields safe to return to the kiosk browser. Never includes storage paths, hashes or user identity. */
export function toBrowserKioskJob(job: PrintJob) {
  return {
    jobId: job.jobId,
    documentName: job.documentName,
    copies: job.copies,
    pageRangeMode: job.pageRangeMode,
    pageRangeStart: job.pageRangeStart,
    pageRangeEnd: job.pageRangeEnd,
    paperSize: job.paperSize,
    colourMode: job.colourMode,
    duplex: job.duplex,
    totalPrintedPages: job.totalPrintedPages,
    pageCount: job.pageCount,
    pricePerPage: job.pricePerPage,
    totalAmount: job.totalAmount,
    jobStatus: job.jobStatus,
    paymentStatus: job.paymentStatus,
    paymentMethod: job.paymentMethod ?? "otp",
    walletTransactionId: job.walletTransactionId ?? null,
    authorizedAt: job.authorizedAt ?? null,
    printPhase: job.printPhase,
    printerStatus: job.printerStatus,
    otpRedeemedAt: job.otpRedeemedAt,
    createdAt: job.createdAt,
    updatedAt: job.updatedAt,
  };
}

/** Fields the Pi agent needs to download and print an authorised job. */
export function toAgentJob(job: PrintJob) {
  return {
    jobId: job.jobId,
    kioskId: job.kioskId,
    documentName: job.documentName,
    storagePath: job.storagePath,
    localFileName: job.localFileName ?? null,
    copies: job.copies,
    pageRangeMode: job.pageRangeMode,
    pageRangeStart: job.pageRangeStart,
    pageRangeEnd: job.pageRangeEnd,
    paperSize: job.paperSize,
    colourMode: job.colourMode,
    duplex: job.duplex,
    totalPrintedPages: job.totalPrintedPages,
    pageCount: job.pageCount,
    jobStatus: job.jobStatus,
    paymentStatus: job.paymentStatus,
    paymentMethod: job.paymentMethod ?? "otp",
    walletTransactionId: job.walletTransactionId ?? null,
    authorizedAt: job.authorizedAt ?? null,
    otpRedeemedAt: job.otpRedeemedAt,
    printPhase: job.printPhase,
    printerStatus: job.printerStatus,
    createdAt: job.createdAt,
  };
}
