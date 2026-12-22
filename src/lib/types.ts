export type PaymentStatus = "awaiting_payment" | "paid" | "failed" | "refunded";
export type PaymentMethod = "otp" | "wallet" | "simulated";
export type JobStatus =
  | "awaiting_payment"
  | "paid"
  | "queued"
  | "printing"
  | "completed"
  | "failed"
  | "expired";

export type PaperSize = "A4";
export type ColourMode = "bw"; // black & white only in v1
export type DuplexMode = "single" | "double";
export type PageRangeMode = "all" | "custom";
export type PrintPhase =
  | "received"
  | "downloading"
  | "submitted"
  | "printing"
  | "completed"
  | "failed";

export interface UserProfile {
  uid: string;
  fullName: string;
  email: string;
  createdAt: string;
}

export interface PrintJobSettings {
  copies: number;
  pageRangeMode: PageRangeMode;
  pageRangeStart?: number;
  pageRangeEnd?: number;
  paperSize: PaperSize;
  colourMode: ColourMode;
  duplex: DuplexMode;
}

export interface PrintJob {
  jobId: string;
  userId: string;
  kioskId: string | null;
  documentName: string;
  storagePath: string | null; // Firebase Storage path or demo local ref
  localFileName?: string | null; // demo mode only
  pageCount: number;
  copies: number;
  pageRangeMode: PageRangeMode;
  pageRangeStart: number | null;
  pageRangeEnd: number | null;
  paperSize: PaperSize;
  colourMode: ColourMode;
  duplex: DuplexMode;
  totalPrintedPages: number;
  pricePerPage: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  walletTransactionId?: string | null;
  authorizedAt?: string | null;
  jobStatus: JobStatus;
  otpHash: string | null;
  otpExpiry: string | null;
  otpAttempts: number;
  otpRedeemedAt: string | null;
  printPhase: PrintPhase | null;
  printerStatus: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface PublicJob {
  jobId: string;
  documentName: string;
  pageCount: number;
  copies: number;
  pageRangeMode: PageRangeMode;
  pageRangeStart: number | null;
  pageRangeEnd: number | null;
  paperSize: PaperSize;
  colourMode: ColourMode;
  duplex: DuplexMode;
  totalPrintedPages: number;
  pricePerPage: number;
  totalAmount: number;
  paymentStatus: PaymentStatus;
  paymentMethod?: PaymentMethod;
  walletTransactionId?: string | null;
  authorizedAt?: string | null;
  jobStatus: JobStatus;
  createdAt: string;
  updatedAt: string;
  otpExpiry: string | null;
  // NOTE: otp is NEVER included in public job reads except the one-time creation response
}

export interface AppSettings {
  pricePerPage: number;
  maximumFileSizeMb: number;
  otpExpiryMinutes: number;
  supportedPaperSizes: PaperSize[];
  supportedPrintModes: ColourMode[];
  maxOtpAttempts: number;
  supportEmail: string;
}

export interface CreateJobInput {
  documentName: string;
  storagePath: string | null;
  localFileName?: string | null;
  pageCount: number;
  copies: number;
  pageRangeMode: PageRangeMode;
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  paperSize: PaperSize;
  colourMode: ColourMode;
  duplex: DuplexMode;
  kioskId?: string | null;
}

export interface ApiError {
  error: string;
  details?: string;
}
