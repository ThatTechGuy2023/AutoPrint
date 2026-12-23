"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { Printer, Delete, ArrowLeft, CheckCircle2, AlertTriangle, Loader2, FileText, Clock3, ShieldCheck, CreditCard, Wallet } from "lucide-react";
import type { PrintPhase } from "@/lib/types";
import { printerStatusMessage } from "@/lib/kiosk/status";

type Screen = "welcome" | "otp" | "card-scan" | "card-home" | "confirm" | "printing" | "completed" | "error";

type CardWallet = { balanceKobo: number; reservedKobo: number; availableKobo: number; currency: string };

type KioskJob = {
  jobId: string;
  documentName: string;
  copies?: number;
  pageRangeMode?: "all" | "custom";
  pageRangeStart?: number | null;
  pageRangeEnd?: number | null;
  paperSize?: "A4" | string;
  colourMode?: "bw" | string;
  duplex?: "single" | "double" | string;
  totalPrintedPages?: number;
  pageCount?: number;
  pricePerPage?: number;
  totalAmount?: number;
  jobStatus?: string;
  paymentStatus?: string;
  paymentMethod?: string;
  walletTransactionId?: string | null;
  authorizedAt?: string | null;
  printPhase?: PrintPhase | null;
  printerStatus?: string | null;
  otpRedeemedAt?: string | null;
  createdAt?: string;
};

type ErrorState = {
  title: string;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
};

type ApiResult<T> = { ok: boolean; status: number; data: T };

const IDLE_TIMEOUT_MS = 90_000;
const COMPLETION_RETURN_MS = 12_000;
const POLL_INTERVAL_MS = 2_000;
const PRINT_TIMEOUT_MS = 240_000;
const OTP_LENGTH = 6;
const DEV_SIMULATION = process.env.NODE_ENV !== "production" && process.env.NEXT_PUBLIC_KIOSK_DEMO_MODE !== "false";

function delay(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function apiRequest<T>(url: string, init?: RequestInit): Promise<ApiResult<T>> {
  const res = await fetch(url, {
    cache: "no-store",
    credentials: "same-origin",
    ...init,
    headers: {
      ...(init?.body ? { "Content-Type": "application/json" } : {}),
      ...(init?.headers || {}),
    },
  });
  const data = (await res.json().catch(() => ({}))) as T;
  return { ok: res.ok, status: res.status, data };
}

function formatNaira(amount?: number) {
  if (typeof amount !== "number" || !Number.isFinite(amount)) return "—";
  return `NGN ${amount.toLocaleString("en-NG")}`;
}

function formatRange(job: KioskJob) {
  if (job.pageRangeMode === "custom" && job.pageRangeStart != null && job.pageRangeEnd != null) {
    return `${job.pageRangeStart}–${job.pageRangeEnd}`;
  }
  if (job.pageCount) return `All pages (1–${job.pageCount})`;
  return "All pages";
}

function formatColour(mode?: string) {
  return mode === "bw" ? "Black & white" : (mode || "—");
}

function formatDuplex(mode?: string) {
  if (mode === "double") return "Double-sided";
  if (mode === "single") return "Single-sided";
  return "—";
}

function otpErrorMessage(status: number) {
  if (status === 429) return "Too many attempts. Please wait a few minutes and try again.";
  if (status === 400) return "Enter the 6-digit code shown after payment.";
  return "That code is invalid, expired, or already used. Please check it and try again.";
}

function requestErrorMessage(status: number) {
  if (status === 401) return "Your kiosk session expired. Please enter your code again.";
  if (status === 404) return "We could not find this print job. Please ask a staff member for help.";
  if (status === 409) return "This job has already been sent to the printer.";
  if (status === 403) return "This job is not ready for printing. Please ask a staff member for help.";
  return "The kiosk could not reach the printing service. Please try again.";
}

function printerErrorState(job: KioskJob): ErrorState {
  const code = job.printerStatus;
  if (code === "printer_unavailable") {
    return { title: "Printer unavailable", message: "The printer is currently unavailable. Please ask a staff member for help." };
  }
  if (code === "paper_error") {
    return { title: "Printer needs attention", message: "The printer needs paper or toner. Please ask a staff member for help." };
  }
  if (code === "download_failed") {
    return { title: "Document unavailable", message: "We could not retrieve your document. Please ask a staff member for help." };
  }
  if (code === "submission_failed") {
    return { title: "Print submission failed", message: "The printer could not start this job. Please ask a staff member for help." };
  }
  if (code === "interrupted") {
    return { title: "Printing was interrupted", message: "Your print job did not finish. Please ask a staff member for help." };
  }
  return { title: "Printing could not be completed", message: "The printer reported a problem. Please ask a staff member for help." };
}

export default function KioskPage() {
  const [screen, setScreen] = useState<Screen>("welcome");
  const [otp, setOtp] = useState("");
  const [loading, setLoading] = useState(false);
  const [job, setJob] = useState<KioskJob | null>(null);
  const [otpError, setOtpError] = useState<string | null>(null);
  const [printPhase, setPrintPhase] = useState<PrintPhase>("received");
  const [printMessage, setPrintMessage] = useState(printerStatusMessage("waiting_for_agent"));
  const [errorState, setErrorState] = useState<ErrorState | null>(null);
  const [cardName, setCardName] = useState("");
  const [cardWallet, setCardWallet] = useState<CardWallet | null>(null);
  const [cardJobs, setCardJobs] = useState<KioskJob[]>([]);
  const [cardError, setCardError] = useState<string | null>(null);
  const [cardBusy, setCardBusy] = useState(false);
  const idleTimer = useRef<number | null>(null);
  const completionTimer = useRef<number | null>(null);
  const otpRef = useRef(otp);
  const loadingRef = useRef(loading);
  const screenRef = useRef(screen);
  const printStartingRef = useRef(false);
  const cardPollRef = useRef(false);

  useEffect(() => { otpRef.current = otp; }, [otp]);
  useEffect(() => { loadingRef.current = loading; }, [loading]);
  useEffect(() => { screenRef.current = screen; }, [screen]);

  const clearSessionCookie = useCallback(() => {
    void apiRequest<{ ok?: boolean }>("/api/kiosk/session", { method: "DELETE" }).catch(() => undefined);
  }, []);

  const resetAll = useCallback(() => {
    otpRef.current = "";
    loadingRef.current = false;
    printStartingRef.current = false;
    cardPollRef.current = false;
    screenRef.current = "welcome";
    setOtp("");
    setJob(null);
    setOtpError(null);
    setLoading(false);
    setPrintPhase("received");
    setPrintMessage(printerStatusMessage("waiting_for_agent"));
    setErrorState(null);
    setCardName("");
    setCardWallet(null);
    setCardJobs([]);
    setCardError(null);
    setCardBusy(false);
    setScreen("welcome");
    clearSessionCookie();
  }, [clearSessionCookie]);

  const showError = useCallback((title: string, message: string) => {
    setErrorState({ title, message, actionLabel: "Back to start", onAction: resetAll });
    setScreen("error");
  }, [resetAll]);

  const armIdleTimer = useCallback(() => {
    if (idleTimer.current) window.clearTimeout(idleTimer.current);
    idleTimer.current = window.setTimeout(() => resetAll(), IDLE_TIMEOUT_MS);
  }, [resetAll]);

  useEffect(() => {
    const isIdleSensitive = screen !== "welcome" && screen !== "printing";
    const events = ["pointerdown", "keydown", "touchstart"];
    const handler = () => { if (isIdleSensitive) armIdleTimer(); };
    events.forEach((event) => window.addEventListener(event, handler, { passive: true }));
    return () => {
      events.forEach((event) => window.removeEventListener(event, handler));
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
    };
  }, [screen, armIdleTimer]);

  useEffect(() => {
    if (screen === "welcome" || screen === "printing") {
      if (idleTimer.current) window.clearTimeout(idleTimer.current);
      if (completionTimer.current && screen === "welcome") window.clearTimeout(completionTimer.current);
    } else {
      armIdleTimer();
    }
  }, [screen, armIdleTimer]);

  useEffect(() => {
    return () => {
      if (completionTimer.current) window.clearTimeout(completionTimer.current);
    };
  }, []);

  const onDigit = (digit: string) => {
    if (loadingRef.current) return;
    setOtpError(null);
    setOtp((prev) => (prev.length >= OTP_LENGTH ? prev : prev + digit));
  };

  const onBackspace = () => {
    if (loadingRef.current) return;
    setOtpError(null);
    setOtp((prev) => prev.slice(0, -1));
  };

  const onClear = () => {
    if (loadingRef.current) return;
    setOtpError(null);
    setOtp("");
  };

  const submitOtp = async () => {
    if (loadingRef.current) return;
    const currentOtp = otpRef.current;
    if (currentOtp.length !== OTP_LENGTH) {
      setOtpError("Enter the 6-digit collection code.");
      return;
    }
    setLoading(true);
    loadingRef.current = true;
    setOtpError(null);
    try {
      const result = await apiRequest<{ error?: string; job?: KioskJob }>("/api/kiosk/session/verify-otp", {
        method: "POST",
        body: JSON.stringify({ otp: currentOtp }),
      });
      if (!result.ok || !result.data.job?.jobId) {
        setOtpError(result.status === 0 ? "Network error. Please check the connection and try again." : otpErrorMessage(result.status));
        setOtp("");
        otpRef.current = "";
        return;
      }
      setJob(result.data.job);
      setScreen("confirm");
    } catch {
      setOtpError("Network error. Please check the connection and try again.");
      setOtp("");
      otpRef.current = "";
    } finally {
      setLoading(false);
      loadingRef.current = false;
    }
  };

  const startCardScan = () => {
    setCardError(null);
    setCardWallet(null);
    setCardJobs([]);
    setScreen("card-scan");
  };

  // Poll for a fresh one-time tap token produced by the Pi HID RFID reader.
  useEffect(() => {
    if (screen !== "card-scan") {
      cardPollRef.current = false;
      return;
    }
    cardPollRef.current = true;
    let cancelled = false;
    let inFlight = false;

    const poll = async () => {
      if (cancelled || !cardPollRef.current || inFlight) return;
      inFlight = true;
      try {
        const tapRes = await apiRequest<{ ok?: boolean; tapToken?: string }>("/api/kiosk/rfid/tap?kioskId=kiosk-01");
        if (!cancelled && tapRes.ok && tapRes.data.tapToken) {
          inFlight = false;
          setCardBusy(true);
          const sessionRes = await apiRequest<{
            error?: string;
            displayName?: string;
            wallet?: CardWallet;
            eligibleJobs?: KioskJob[];
          }>("/api/kiosk/session/tap", {
            method: "POST",
            body: JSON.stringify({ tapToken: tapRes.data.tapToken }),
          });
          if (cancelled) return;
          if (sessionRes.ok && sessionRes.data.wallet) {
            setCardName(sessionRes.data.displayName || "Student");
            setCardWallet(sessionRes.data.wallet);
            setCardJobs(sessionRes.data.eligibleJobs || []);
            setCardError(null);
            cardPollRef.current = false;
            setCardBusy(false);
            setScreen("card-home");
            return;
          }
          setCardError(sessionRes.data.error || "Could not identify this card. Please tap again.");
          setCardBusy(false);
        }
      } catch {
        if (!cancelled) {
          setCardError("Could not reach the kiosk service. Please try again.");
          setCardBusy(false);
        }
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 900);
    return () => {
      cancelled = true;
      cardPollRef.current = false;
      window.clearInterval(interval);
    };
  }, [screen]);

  const payCardJobWithWallet = async (target: KioskJob) => {
    setCardBusy(true);
    setCardError(null);
    try {
      const res = await apiRequest<{ error?: string; job?: KioskJob }>("/api/kiosk/wallet/authorize", {
        method: "POST",
        body: JSON.stringify({ jobId: target.jobId }),
      });
      if (!res.ok || !res.data.job) {
        setCardError(res.data.error || "Could not reserve wallet funds. Please try again.");
        return;
      }
      setJob(res.data.job);
      setScreen("confirm");
    } catch {
      setCardError("Network error. Please try again.");
    } finally {
      setCardBusy(false);
    }
  };

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (screenRef.current !== "otp") return;
      if (event.key >= "0" && event.key <= "9") {
        event.preventDefault();
        onDigit(event.key);
      } else if (event.key === "Backspace") {
        event.preventDefault();
        onBackspace();
      } else if (event.key === "Escape") {
        event.preventDefault();
        resetAll();
      } else if (event.key === "Enter") {
        event.preventDefault();
        void submitOtp();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  });

  const finishWithSuccess = useCallback(() => {
    setPrintPhase("completed");
    setPrintMessage(printerStatusMessage("completed"));
    setScreen("completed");
    if (completionTimer.current) window.clearTimeout(completionTimer.current);
    completionTimer.current = window.setTimeout(() => resetAll(), COMPLETION_RETURN_MS);
  }, [resetAll]);

  const pollPrintStatus = useCallback(async (jobId: string) => {
    const started = Date.now();
    while (Date.now() - started < PRINT_TIMEOUT_MS) {
      await delay(POLL_INTERVAL_MS);
      const result = await apiRequest<{ error?: string; job?: KioskJob }>(`/api/kiosk/jobs/${encodeURIComponent(jobId)}`);
      if (result.status === 401 || result.status === 404 || result.status === 409) {
        showError("Session ended", requestErrorMessage(result.status));
        return;
      }
      if (!result.ok || !result.data.job) {
        showError("Connection problem", "We could not check the printer status. Please ask a staff member for help.");
        return;
      }

      const current = result.data.job;
      setJob(current);
      const phase: PrintPhase = current.printPhase || (current.jobStatus === "completed" ? "completed" : "received");
      setPrintPhase(phase);
      setPrintMessage(printerStatusMessage(current.printerStatus));

      if (current.jobStatus === "completed" || phase === "completed") {
        finishWithSuccess();
        return;
      }
      if (current.jobStatus === "failed" || phase === "failed") {
        const error = printerErrorState(current);
        setErrorState(error);
        setScreen("error");
        return;
      }
    }
    showError(
      "Still waiting for the printer",
      "Your job was sent, but we could not confirm completion. Please wait at the printer tray or ask a staff member for help."
    );
  }, [finishWithSuccess, showError]);

  const simulatePrint = useCallback(async () => {
    const steps: Array<{ phase: PrintPhase; status: string; duration: number }> = [
      { phase: "received", status: "agent_claimed", duration: 800 },
      { phase: "downloading", status: "downloading", duration: 1100 },
      { phase: "submitted", status: "submitted_to_cups", duration: 1200 },
      { phase: "printing", status: "printing", duration: 2000 },
    ];
    for (const step of steps) {
      setPrintPhase(step.phase);
      setPrintMessage(`${printerStatusMessage(step.status)} (simulation)`);
      await delay(step.duration);
    }
    // No backend completion call in simulation mode.
    finishWithSuccess();
  }, [finishWithSuccess]);

  const startPrint = async () => {
    if (!job || printStartingRef.current) return;
    printStartingRef.current = true;
    setScreen("printing");
    setPrintPhase("received");
    setPrintMessage(printerStatusMessage("waiting_for_agent"));

    try {
      const result = await apiRequest<{ error?: string; job?: KioskJob }>(`/api/kiosk/jobs/${encodeURIComponent(job.jobId)}/print`, {
        method: "POST",
        body: JSON.stringify({}),
      });
      if (!result.ok) {
        showError("Could not start printing", requestErrorMessage(result.status));
        return;
      }
      if (result.data.job) setJob(result.data.job);

      if (DEV_SIMULATION) {
        await simulatePrint();
        return;
      }
      await pollPrintStatus(job.jobId);
    } catch {
      showError("Connection problem", "The kiosk could not reach the printing service. Please ask a staff member for help.");
    } finally {
      printStartingRef.current = false;
    }
  };

  const pageRange = job ? formatRange(job) : "—";
  const steps: Array<{ key: PrintPhase; label: string }> = [
    { key: "received", label: "Job received" },
    { key: "downloading", label: "Document ready" },
    { key: "submitted", label: "Sent to printer" },
    { key: "printing", label: "Printing" },
  ];
  const phaseOrder: PrintPhase[] = ["received", "downloading", "submitted", "printing", "completed"];
  const currentPhaseIndex = phaseOrder.indexOf(printPhase);

  return (
    <main
      className="min-h-[100dvh] bg-[#0A0A0A] text-white flex items-center justify-center p-2 sm:p-4"
      style={{ fontFamily: "Inter, ui-sans-serif, system-ui, sans-serif" }}
    >
      <div className="w-full max-w-[980px] min-h-[560px] bg-[#0A0A0A] relative">
        {screen === "welcome" && (
          <div className="min-h-[560px] flex flex-col items-center justify-center text-center px-6 py-8 animate-fade-in">
            <div className="h-20 w-20 rounded-3xl bg-[#8B5CF6] flex items-center justify-center shadow-[0_12px_40px_rgba(139,92,246,0.35)] mb-7">
              <Printer size={38} className="text-white" />
            </div>
            <p className="text-[#A1A1AA] text-sm tracking-[0.2em] uppercase mb-4">AutoPrint Kiosk</p>
            <h1 className="text-5xl font-semibold tracking-tight text-white">Welcome to AutoPrint</h1>
            <p className="mt-5 text-xl text-[#A1A1AA] max-w-2xl">Your documents, printed with ease.</p>
            <div className="mt-9 flex flex-col items-center gap-4 w-full max-w-sm">
              <button
                onClick={startCardScan}
                className="w-full px-10 py-5 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] active:scale-[0.99] transition text-white text-xl font-semibold shadow-[0_12px_30px_rgba(139,92,246,0.28)] inline-flex items-center justify-center gap-3"
              >
                <CreditCard size={24} /> Tap RFID Card
              </button>
              <button
                onClick={() => { setOtp(""); otpRef.current = ""; setOtpError(null); setScreen("otp"); }}
                className="w-full px-10 py-4 rounded-2xl bg-[#1E1E1E] border border-[#333] active:bg-[#2A2A2A] transition text-white text-lg font-semibold"
              >
                Enter Collection Code (OTP)
              </button>
              <p className="text-sm text-[#A1A1AA] max-w-md leading-6">
                Tap your linked campus card to use your AutoPrint Wallet, or enter the 6-digit code you got after paying.
              </p>
            </div>
          </div>
        )}

        {screen === "otp" && (
          <div className="min-h-[560px] grid lg:grid-cols-[1fr_360px] gap-5 items-start px-2 sm:px-3 py-4">
            <div className="bg-[#151515] border border-[#2A2A2A] rounded-3xl p-6 sm:p-8">
              <button onClick={resetAll} className="inline-flex items-center gap-2 text-[#A1A1AA] active:text-white transition mb-5 text-base px-3 py-3 -ml-3 min-h-[44px]">
                <ArrowLeft size={18} /> Back
              </button>
              <p className="text-sm text-[#8B5CF6] font-medium mb-2">Step 1</p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Enter Your Collection Code</h2>
              <p className="mt-3 text-[#A1A1AA] text-lg">Type the 6-digit code you received after payment.</p>

              <div className="mt-7 flex gap-2.5 justify-start flex-wrap">
                {Array.from({ length: OTP_LENGTH }).map((_, index) => {
                  const char = otp[index] || "";
                  const active = index === otp.length;
                  return (
                    <div
                      key={index}
                      className={`h-14 w-12 sm:h-16 sm:w-14 rounded-2xl border flex items-center justify-center text-3xl font-semibold transition ${active ? "border-[#8B5CF6] bg-[#1C1528] shadow-[0_0_0_4px_rgba(139,92,246,0.12)]" : "border-[#2E2E2E] bg-[#111111]"} ${char ? "text-white" : "text-[#52525B]"}`}
                    >
                      {char || "•"}
                    </div>
                  );
                })}
              </div>

              {otpError && (
                <div className="mt-5 rounded-2xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-red-200 flex gap-3 items-start">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                  <span className="text-sm leading-6">{otpError}</span>
                </div>
              )}

              <div className="mt-7 flex flex-wrap gap-3">
                <button
                  onClick={() => void submitOtp()}
                  disabled={loading || otp.length !== OTP_LENGTH}
                  className="px-8 py-4 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] disabled:opacity-50 disabled:cursor-not-allowed transition text-white text-lg font-semibold min-w-[180px]"
                >
                  {loading ? <span className="inline-flex items-center gap-2"><Loader2 size={20} className="animate-spin" /> Checking...</span> : "Continue"}
                </button>
                <button onClick={onClear} disabled={loading} className="px-6 py-4 rounded-2xl bg-[#1E1E1E] border border-[#333] active:bg-[#252525] transition text-white text-lg font-medium">
                  Clear
                </button>
              </div>

              <p className="mt-5 text-sm text-[#71717A]">For your security, codes expire and have limited attempts.</p>
            </div>

            <div className="bg-[#151515] border border-[#2A2A2A] rounded-3xl p-5 sm:p-6">
              <div className="grid grid-cols-3 gap-2.5">
                {["1", "2", "3", "4", "5", "6", "7", "8", "9", "C", "0", "⌫"].map((key) => {
                  const isAction = key === "C" || key === "⌫";
                  return (
                    <button
                      key={key}
                      onClick={() => {
                        if (key === "C") onClear();
                        else if (key === "⌫") onBackspace();
                        else onDigit(key);
                      }}
                      disabled={loading}
                      className={`h-14 sm:h-[66px] rounded-2xl text-2xl font-semibold transition active:scale-[0.98] ${isAction ? "bg-[#1E1E1E] border border-[#333] text-white active:bg-[#262626]" : "bg-[#1A1A1A] border border-[#2E2E2E] text-white active:bg-[#232323]"}`}
                    >
                      {key === "⌫" ? <Delete size={24} className="mx-auto" /> : key}
                    </button>
                  );
                })}
              </div>
              <p className="mt-4 text-xs text-[#71717A] text-center leading-5">Touch keypad or use a physical keyboard.</p>
            </div>
          </div>
        )}

        {screen === "card-scan" && (
          <div className="min-h-[560px] flex flex-col items-center justify-center text-center px-6 py-8">
            <button onClick={resetAll} className="absolute top-4 left-4 inline-flex items-center gap-2 text-[#A1A1AA] active:text-white transition text-base px-3 py-3 min-h-[44px]">
              <ArrowLeft size={18} /> Back
            </button>
            <div className="h-20 w-20 rounded-3xl bg-[#1F1633] border border-[#3B2A63] text-[#C4B5FD] flex items-center justify-center mb-7">
              {cardBusy ? <Loader2 size={36} className="animate-spin" /> : <CreditCard size={36} />}
            </div>
            <h2 className="text-4xl font-semibold tracking-tight text-white">Tap your campus card</h2>
            <p className="mt-4 text-xl text-[#A1A1AA] max-w-xl">Hold your RFID card near the reader to see your wallet and print jobs.</p>
            {cardError && (
              <div className="mt-6 rounded-2xl border border-red-900/60 bg-red-950/30 px-5 py-3 text-red-200 flex gap-3 items-start max-w-xl">
                <AlertTriangle size={18} className="mt-0.5 shrink-0" />
                <span className="text-base leading-6">{cardError}</span>
              </div>
            )}
            <button onClick={resetAll} className="mt-8 px-8 py-3.5 rounded-2xl bg-[#1E1E1E] border border-[#333] text-[#A1A1AA] text-lg">Cancel</button>
          </div>
        )}

        {screen === "card-home" && cardWallet && (
          <div className="min-h-[560px] px-2 sm:px-3 py-4 sm:py-6">
            <div className="bg-[#151515] border border-[#2A2A2A] rounded-3xl p-6 sm:p-8 max-w-5xl mx-auto">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <p className="text-sm text-[#8B5CF6] font-medium mb-2">RFID card recognised</p>
                  <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Hello, {cardName}</h2>
                  <p className="mt-2 text-[#A1A1AA] text-lg">Choose a job to print from your wallet.</p>
                </div>
                <button onClick={resetAll} className="px-5 py-3 rounded-2xl bg-[#1E1E1E] border border-[#333] text-[#A1A1AA] text-base">Done</button>
              </div>

              <div className="mt-6 rounded-2xl bg-[#101010] border border-[#2A2A2A] p-5 flex items-center gap-4">
                <div className="h-12 w-12 rounded-2xl bg-[#1F1633] border border-[#3B2A63] text-[#C4B5FD] flex items-center justify-center shrink-0">
                  <Wallet size={22} />
                </div>
                <div>
                  <p className="text-sm text-[#A1A1AA]">Available wallet balance</p>
                  <p className="text-3xl font-semibold text-white mt-1">{formatNaira(cardWallet.availableKobo / 100)}</p>
                </div>
              </div>

              {cardError && (
                <div className="mt-4 rounded-2xl border border-red-900/60 bg-red-950/30 px-4 py-3 text-red-200 flex gap-3 items-start">
                  <AlertTriangle size={18} className="mt-0.5 shrink-0" /><span>{cardError}</span>
                </div>
              )}

              <h3 className="mt-7 text-lg font-semibold text-white">Your print jobs</h3>
              {cardJobs.length === 0 ? (
                <p className="mt-4 text-[#A1A1AA]">No pending jobs right now. Upload a document on the AutoPrint website and pay with your wallet.</p>
              ) : (
                <div className="mt-4 space-y-3">
                  {cardJobs.map((item) => {
                    const ready = item.paymentMethod === "wallet" && item.paymentStatus === "paid";
                    return (
                      <div key={item.jobId} className="rounded-2xl bg-[#101010] border border-[#2A2A2A] p-4 sm:p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 text-sm text-[#A1A1AA]">
                            <FileText size={16} /> <span className="text-white font-medium break-words">{item.documentName}</span>
                          </div>
                          <p className="text-sm text-[#71717A] mt-1">
                            {item.totalPrintedPages ?? "—"} pages • {formatNaira(item.totalAmount)} • {ready ? "Paid & queued" : "Awaiting wallet payment"}
                          </p>
                        </div>
                        <button
                          onClick={() => {
                            if (ready) { setJob(item); setScreen("confirm"); }
                            else void payCardJobWithWallet(item);
                          }}
                          disabled={cardBusy}
                          className="shrink-0 px-6 py-3 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] disabled:opacity-50 text-white font-semibold text-base"
                        >
                          {cardBusy ? "Please wait..." : ready ? "Print now" : "Pay from wallet"}
                        </button>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        )}

        {screen === "confirm" && job && (
          <div className="min-h-[560px] px-2 sm:px-3 py-2">
            <div className="bg-[#151515] border border-[#2A2A2A] rounded-3xl p-6 max-w-5xl mx-auto">
              <p className="text-sm text-[#8B5CF6] font-medium mb-2">Step 2</p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Confirm your print job</h2>
              <p className="mt-2 text-[#A1A1AA] text-lg">Check the details below before printing.</p>

              <div className="mt-6 grid lg:grid-cols-[1.2fr_0.8fr] gap-5">
                <div className="rounded-3xl bg-[#101010] border border-[#2A2A2A] p-5 sm:p-6">
                  <div className="flex items-start gap-4">
                    <div className="h-12 w-12 rounded-2xl bg-[#1F1633] border border-[#3B2A63] flex items-center justify-center text-[#C4B5FD] shrink-0">
                      <FileText size={24} />
                    </div>
                    <div className="min-w-0">
                      <p className="text-sm text-[#A1A1AA]">Document</p>
                      <p className="text-xl sm:text-2xl font-semibold text-white break-words mt-1">{job.documentName}</p>
                      <p className="text-sm text-[#A1A1AA] mt-1">Job reference: <span className="text-white font-mono">{job.jobId}</span></p>
                    </div>
                  </div>

                  <div className="mt-5 grid sm:grid-cols-2 gap-2.5 text-sm sm:text-base">
                    {[
                      ["Pages", job.pageCount ? String(job.pageCount) : "—"],
                      ["Copies", job.copies ? String(job.copies) : "—"],
                      ["Page range", pageRange],
                      ["Paper size", job.paperSize || "—"],
                      ["Colour", formatColour(job.colourMode)],
                      ["Sides", formatDuplex(job.duplex)],
                      ["Pages to print", job.totalPrintedPages ? String(job.totalPrintedPages) : "—"],
                      ["Amount paid", formatNaira(job.totalAmount)],
                    ].map(([label, value]) => (
                      <div key={label} className="rounded-2xl bg-[#151515] border border-[#262626] px-4 py-2.5 flex items-center justify-between gap-3">
                        <span className="text-[#A1A1AA]">{label}</span>
                        <span className="text-white font-medium text-right">{value}</span>
                      </div>
                    ))}
                  </div>
                </div>

                <div className="rounded-3xl bg-[#101010] border border-[#2A2A2A] p-5 sm:p-6 flex flex-col justify-between">
                  <div>
                    <div className="inline-flex items-center gap-2 rounded-full bg-[#1A132B] border border-[#3B2A63] px-3 py-1.5 text-sm text-[#D8CCFF]">
                      <ShieldCheck size={15} /> Payment confirmed
                    </div>
                    <p className="mt-4 text-[#A1A1AA] leading-7">
                      When you press <span className="text-white font-medium">Print now</span>, this kiosk will send your document to the printer.
                    </p>
                    <p className="mt-3 text-sm text-[#71717A] leading-6">
                      Make sure you’re ready to collect your pages at the tray.
                    </p>
                  </div>

                  <div className="mt-6 space-y-3">
                    <button onClick={() => void startPrint()} className="w-full px-8 py-4 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] active:scale-[0.99] transition text-white text-xl font-semibold">
                      Print now
                    </button>
                    <button onClick={resetAll} className="w-full px-8 py-3.5 rounded-2xl bg-[#1E1E1E] border border-[#333] active:bg-[#252525] transition text-white text-lg font-medium">
                      Cancel
                    </button>
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {screen === "printing" && (
          <div className="min-h-[560px] flex items-center justify-center px-4 py-6">
            <div className="w-full max-w-3xl bg-[#151515] border border-[#2A2A2A] rounded-3xl p-7 sm:p-9 text-center">
              <div className="mx-auto h-16 w-16 rounded-full bg-[#1A132B] border border-[#3B2A63] flex items-center justify-center text-[#C4B5FD] mb-5">
                <Loader2 size={30} className="animate-spin" />
              </div>
              <p className="text-sm text-[#8B5CF6] font-medium mb-2">Printing</p>
              <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Your document is printing</h2>
              <p className="mt-3 text-lg text-[#A1A1AA]">{printMessage}</p>
              {job && <p className="mt-2 text-sm text-[#71717A] break-words">{job.documentName}</p>}
              {DEV_SIMULATION && <p className="mt-2 text-xs text-[#71717A]">Simulation mode — no real print job was submitted.</p>}

              <div className="mt-7 grid grid-cols-2 sm:grid-cols-4 gap-2.5 text-left">
                {steps.map((step) => {
                  const mine = phaseOrder.indexOf(step.key);
                  const done = currentPhaseIndex > mine || printPhase === "completed";
                  const active = currentPhaseIndex === mine;
                  return (
                    <div key={step.key} className={`rounded-2xl border px-3 py-3 ${done || active ? "border-[#3B2A63] bg-[#1A132B]" : "border-[#2A2A2A] bg-[#111]"}`}>
                      <p className={`text-sm font-medium ${done || active ? "text-white" : "text-[#71717A]"}`}>{step.label}</p>
                      <p className="text-xs mt-1 text-[#A1A1AA]">{done ? "Done" : active ? "In progress" : "Waiting"}</p>
                    </div>
                  );
                })}
              </div>

              <p className="mt-7 text-[#A1A1AA]">Please wait and collect your pages from the printer tray.</p>
            </div>
          </div>
        )}

        {screen === "completed" && (
          <div className="min-h-[560px] flex items-center justify-center px-4 py-6">
            <div className="w-full max-w-3xl bg-[#151515] border border-[#2A2A2A] rounded-3xl p-7 sm:p-9 text-center">
              <div className="mx-auto h-16 w-16 rounded-full bg-emerald-500/15 border border-emerald-500/30 flex items-center justify-center text-emerald-400 mb-5 animate-float-in">
                <CheckCircle2 size={36} />
              </div>
              <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">Done printing!</h2>
              <p className="mt-3 text-lg text-[#A1A1AA]">Please collect your documents from the printer tray.</p>
              <p className="mt-2 text-base text-[#8B5CF6]">Thank you for using Nile AutoPrint.</p>
              {job && (
                <div className="mt-5 inline-flex flex-col items-center gap-1 text-sm text-[#A1A1AA]">
                  <span className="break-words">{job.documentName}</span>
                  <span className="font-mono text-[#D4D4D8]">Ref: {job.jobId}</span>
                </div>
              )}
              <div className="mt-7 flex flex-col sm:flex-row gap-3 justify-center">
                <button onClick={resetAll} className="px-8 py-4 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] transition text-white text-lg font-semibold">
                  Back to start
                </button>
              </div>
              <p className="mt-5 text-sm text-[#71717A] flex items-center justify-center gap-2"><Clock3 size={14} /> This screen will return to start automatically.</p>
            </div>
          </div>
        )}

        {screen === "error" && errorState && (
          <div className="min-h-[560px] flex items-center justify-center px-4 py-6">
            <div className="w-full max-w-2xl bg-[#151515] border border-[#2A2A2A] rounded-3xl p-7 sm:p-9 text-center">
              <div className="mx-auto h-16 w-16 rounded-full bg-red-500/10 border border-red-500/30 flex items-center justify-center text-red-300 mb-5">
                <AlertTriangle size={34} />
              </div>
              <h2 className="text-3xl sm:text-4xl font-semibold text-white tracking-tight">{errorState.title}</h2>
              <p className="mt-4 text-lg text-[#A1A1AA] leading-7">{errorState.message}</p>
              <div className="mt-7">
                <button onClick={errorState.onAction || resetAll} className="px-8 py-4 rounded-2xl bg-[#8B5CF6] active:bg-[#7C3AED] transition text-white text-lg font-semibold">
                  {errorState.actionLabel || "Back to start"}
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
