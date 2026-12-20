import type { PrintPhase } from "@/lib/types";

export const PRINT_PHASES: PrintPhase[] = ["received", "downloading", "submitted", "printing", "completed", "failed"];

export function isPrintPhase(value: unknown): value is PrintPhase {
  return typeof value === "string" && (PRINT_PHASES as string[]).includes(value);
}

/** Controlled status codes only. Free-form agent text is never shown to kiosk users. */
export const PRINTER_STATUS_CODES = [
  "waiting_for_agent",
  "agent_claimed",
  "downloading",
  "submitted_to_cups",
  "printing",
  "printer_unavailable",
  "paper_error",
  "download_failed",
  "submission_failed",
  "interrupted",
  "completed",
] as const;

export type PrinterStatusCode = (typeof PRINTER_STATUS_CODES)[number];

export function isPrinterStatusCode(value: unknown): value is PrinterStatusCode {
  return typeof value === "string" && (PRINTER_STATUS_CODES as readonly string[]).includes(value);
}

export const PRINTER_STATUS_MESSAGES: Record<PrinterStatusCode, string> = {
  waiting_for_agent: "Your job is queued. Preparing the printer...",
  agent_claimed: "Your job has been received by the printer station.",
  downloading: "Downloading your document securely...",
  submitted_to_cups: "Your document was submitted to the printer.",
  printing: "Your document is printing now.",
  printer_unavailable: "The printer is currently unavailable. Please ask a staff member for help.",
  paper_error: "The printer needs attention (paper or toner). Please ask a staff member for help.",
  download_failed: "We could not retrieve your document. Please ask a staff member for help.",
  submission_failed: "The printer could not start this job. Please ask a staff member for help.",
  interrupted: "Printing was interrupted. Please ask a staff member for help.",
  completed: "Printing is complete.",
};

export function printerStatusMessage(code: string | null | undefined): string {
  if (code && isPrinterStatusCode(code)) return PRINTER_STATUS_MESSAGES[code];
  return "Waiting for the printer station...";
}
