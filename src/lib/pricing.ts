import type { CreateJobInput } from "./types";
import { getPublicSettings } from "./config";

export function computePageRangeCount(
  pageCount: number,
  mode: "all" | "custom",
  start?: number | null,
  end?: number | null
): number {
  if (mode === "all") return pageCount;
  const s = start ?? 1;
  const e = end ?? pageCount;
  if (!Number.isInteger(s) || !Number.isInteger(e)) throw new Error("Invalid page range.");
  if (s < 1 || e < s || e > pageCount) throw new Error("Page range is out of bounds.");
  return e - s + 1;
}

export function computeTotalPrintedPages(input: {
  pageCount: number;
  copies: number;
  pageRangeMode: "all" | "custom";
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  duplex: "single" | "double";
}): number {
  const pagesPerCopy = computePageRangeCount(
    input.pageCount,
    input.pageRangeMode,
    input.pageRangeStart,
    input.pageRangeEnd
  );
  const sheetsPerCopy = input.duplex === "double" ? Math.ceil(pagesPerCopy / 2) : pagesPerCopy;
  // Pricing is per printed page side in this prototype; duplex reduces sheets but we charge per page selected.
  // We keep totalPrintedPages as billable pages (pages * copies) for clarity.
  // Sheets are shown separately in UI.
  return pagesPerCopy * input.copies;
}

export function computeSheets(input: {
  pageCount: number;
  copies: number;
  pageRangeMode: "all" | "custom";
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  duplex: "single" | "double";
}): number {
  const pagesPerCopy = computePageRangeCount(
    input.pageCount,
    input.pageRangeMode,
    input.pageRangeStart,
    input.pageRangeEnd
  );
  const sheetsPerCopy = input.duplex === "double" ? Math.ceil(pagesPerCopy / 2) : pagesPerCopy;
  return sheetsPerCopy * input.copies;
}

export function computePricing(input: {
  pageCount: number;
  copies: number;
  pageRangeMode: "all" | "custom";
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  duplex: "single" | "double";
}) {
  const settings = getPublicSettings();
  const totalPrintedPages = computeTotalPrintedPages(input);
  const totalSheets = computeSheets(input);
  const pricePerPage = settings.pricePerPage;
  const totalAmount = totalPrintedPages * pricePerPage;
  return { totalPrintedPages, totalSheets, pricePerPage, totalAmount };
}

const ALLOWED_EXTENSIONS = [".pdf", ".png", ".jpg", ".jpeg", ".webp", ".doc", ".docx"];

export function validateCreateJobInput(raw: CreateJobInput): string | null {
  if (!raw.documentName || raw.documentName.trim().length < 1) return "Document name is required.";
  const lower = raw.documentName.toLowerCase();
  if (!ALLOWED_EXTENSIONS.some((ext) => lower.endsWith(ext))) {
    return "Unsupported file type. Please upload a PDF, image, or Word document.";
  }
  if (!Number.isInteger(raw.pageCount) || raw.pageCount < 1) return "Invalid page count.";
  if (!Number.isInteger(raw.copies) || raw.copies < 1 || raw.copies > 50) return "Copies must be between 1 and 50.";
  if (!["all", "custom"].includes(raw.pageRangeMode)) return "Invalid page range mode.";
  if (raw.pageRangeMode === "custom") {
    const s = raw.pageRangeStart ?? 0;
    const e = raw.pageRangeEnd ?? 0;
    if (!Number.isInteger(s) || !Number.isInteger(e) || s < 1 || e < s || e > raw.pageCount) {
      return "Custom page range is invalid.";
    }
  }
  if (raw.paperSize !== "A4") return "Only A4 is supported in this version.";
  if (raw.colourMode !== "bw") return "Only black and white is supported in this version.";
  if (!["single", "double"].includes(raw.duplex)) return "Invalid duplex mode.";
  return null;
}

export function formatNaira(amount: number): string {
  return `NGN ${amount.toLocaleString("en-NG")}`;
}
