"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, AlertCircle, ShieldCheck, CreditCard, Wallet, FlaskConical } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { formatNaira } from "@/lib/pricing";
import type { PublicJob } from "@/lib/types";

interface WalletBalance {
  balanceKobo: number;
  reservedKobo: number;
  availableKobo: number;
  currency: string;
}

export default function ConfirmPaymentPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<PublicJob | null>(null);
  const [availableKobo, setAvailableKobo] = useState<number | null>(null);
  const [method, setMethod] = useState<"wallet" | "otp">("wallet");
  const [fetching, setFetching] = useState(true);
  const [paying, setPaying] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace(`/auth/signin?next=/print/${jobId}/confirm`);
  }, [loading, user, router, jobId]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const [jobRes, walletRes] = await Promise.all([
          apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user }),
          apiFetch<{ wallet: WalletBalance }>("/api/wallet", { user }).catch(() => null),
        ]);
        setJob(jobRes.job);
        const kobo = walletRes?.wallet?.availableKobo ?? null;
        setAvailableKobo(kobo);
        const amountKobo = Math.round(jobRes.job.totalAmount * 100);
        setMethod(kobo !== null && kobo >= amountKobo ? "wallet" : "otp");
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Could not load job.");
      } finally {
        setFetching(false);
      }
    })();
  }, [user, jobId]);

  const payWithWallet = async () => {
    if (!user || !job) return;
    setError(null);
    setPaying(true);
    try {
      await apiFetch("/api/kiosk/wallet/authorize", {
        method: "POST",
        user,
        body: JSON.stringify({ jobId: job.jobId }),
      });
      router.push(`/print/${jobId}/success?method=wallet`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Wallet payment failed.");
      try {
        const refreshed = await apiFetch<{ wallet: WalletBalance }>("/api/wallet", { user });
        setAvailableKobo(refreshed.wallet.availableKobo);
      } catch { /* ignore */ }
      try {
        const refreshed = await apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user });
        setJob(refreshed.job);
      } catch { /* ignore */ }
    } finally {
      setPaying(false);
    }
  };

  const payWithOtp = async () => {
    if (!user || !job) return;
    setError(null);
    setPaying(true);
    try {
      const res = await apiFetch<{ ok: boolean; otp: string; job: PublicJob; simulated: boolean; message: string }>(
        `/api/jobs/${jobId}/pay`,
        { method: "POST", user }
      );
      // Store OTP for the success page (one-time display). Never put in URL.
      sessionStorage.setItem(`autoprint_otp_${jobId}`, res.otp);
      sessionStorage.setItem(`autoprint_otp_meta_${jobId}`, JSON.stringify({ simulated: res.simulated, message: res.message }));
      router.push(`/print/${jobId}/success`);
    } catch (e: unknown) {
      const msg = e instanceof Error ? e.message : "Payment failed.";
      setError(msg);
      // If already paid, refresh
      try {
        const refreshed = await apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user });
        setJob(refreshed.job);
      } catch { /* ignore */ }
    } finally {
      setPaying(false);
    }
  };

  if (loading || fetching) return <div className="container-page py-16 text-muted">Loading confirmation...</div>;
  if (!user) return null;
  if (!job) return <div className="container-page py-16"><div className="card p-6 text-red-700 bg-red-50 border-red-100">{error || "Job not found."}</div></div>;

  if (job.paymentStatus === "paid") {
    return (
      <div className="container-page py-16 max-w-2xl">
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-semibold text-ink">Payment already confirmed</h1>
          <p className="mt-2 text-muted">
            {job.paymentMethod === "wallet"
              ? "This job was paid from your AutoPrint wallet and is queued for printing at the kiosk."
              : "This job has been paid. If you already received your OTP, use it at the kiosk. For security, the OTP is only shown once."}
          </p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button onClick={() => router.push(`/print/${jobId}/success${job.paymentMethod === "wallet" ? "?method=wallet" : ""}`)} className="btn-primary w-full sm:w-auto">View collection page</button>
            <button onClick={() => router.push("/dashboard")} className="btn-secondary w-full sm:w-auto">My orders</button>
          </div>
        </div>
      </div>
    );
  }

  const amountKobo = Math.round(job.totalAmount * 100);
  const walletEligible = availableKobo !== null && availableKobo >= amountKobo;

  return (
    <div className="container-page py-8 sm:py-14">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6 sm:mb-8 animate-fade-up">
          <p className="text-sm font-semibold text-brand mb-2">Step 3 of 3</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">Confirm and pay</h1>
          <p className="mt-2 text-muted">Review your order carefully. Choose your payment method below.</p>
        </div>

        <div className="grid gap-5 lg:gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3 space-y-5 min-w-0">
            <div className="card p-5 sm:p-6">
              <h2 className="font-semibold text-ink mb-4">Order summary</h2>
              <div className="divide-y divide-slate-200/70 text-sm">
                {[
                  ["Job reference", job.jobId],
                  ["Document", job.documentName],
                  ["Document pages", String(job.pageCount)],
                  ["Copies", String(job.copies)],
                  ["Page range", job.pageRangeMode === "all" ? `All pages (1–${job.pageCount})` : `${job.pageRangeStart}–${job.pageRangeEnd}`],
                  ["Paper size", job.paperSize],
                  ["Colour mode", "Black & white"],
                  ["Sides", job.duplex === "double" ? "Double-sided" : "Single-sided"],
                  ["Total printed pages", String(job.totalPrintedPages)],
                  ["Price per page", formatNaira(job.pricePerPage)],
                ].map(([k, v]) => (
                  <div key={k} className="flex justify-between gap-4 py-3">
                    <span className="text-muted shrink-0">{k}</span>
                    <span className="text-ink font-medium text-right break-words min-w-0">{v}</span>
                  </div>
                ))}
                <div className="flex justify-between gap-4 py-4 items-end">
                  <span className="font-semibold text-ink">Total amount</span>
                  <span className="font-semibold text-ink text-xl">{formatNaira(job.totalAmount)}</span>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-2xl bg-red-50/90 border border-red-100 px-4 py-3 text-sm text-red-700 flex gap-3">
                <AlertCircle size={18} className="shrink-0 mt-0.5" /><span>{error}</span>
              </div>
            )}

            <div className="flex flex-col sm:flex-row gap-3">
              <button onClick={() => router.push(`/print/${jobId}/settings`)} className="btn-secondary w-full sm:w-auto" disabled={paying}>
                <ArrowLeft size={16} /> Back to settings
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <div className="card p-5 sm:p-6 lg:sticky lg:top-24">
              <div className="flex items-center gap-3 mb-4">
                <div className="h-11 w-11 rounded-2xl bg-blue-50 border border-blue-100/80 dark:border-white/10 text-brand flex items-center justify-center shrink-0">
                  <CreditCard size={20} />
                </div>
                <div>
                  <h3 className="font-semibold text-ink">Payment method</h3>
                  <p className="text-xs text-muted">Choose how to pay for this job</p>
                </div>
              </div>

              <div className="space-y-3 mb-5">
                <button
                  type="button"
                  onClick={() => setMethod("wallet")}
                  className={`w-full text-left rounded-2xl border p-4 transition ${method === "wallet" ? "border-brand bg-blue-50/60 ring-1 ring-brand" : "border-border hover:bg-slate-50"}`}
                >
                  <div className="flex items-start gap-3">
                    <Wallet size={18} className="text-brand shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">AutoPrint Wallet</p>
                      <p className="text-xs text-muted mt-1">
                        {availableKobo === null
                          ? "Loading balance..."
                          : `Available: ${formatNaira(availableKobo / 100)}`}
                      </p>
                      {availableKobo !== null && !walletEligible && (
                        <p className="text-xs text-amber-700 mt-1">Not enough balance — top up in your dashboard.</p>
                      )}
                    </div>
                  </div>
                </button>

                <button
                  type="button"
                  onClick={() => setMethod("otp")}
                  className={`w-full text-left rounded-2xl border p-4 transition ${method === "otp" ? "border-brand bg-blue-50/60 ring-1 ring-brand" : "border-border hover:bg-slate-50"}`}
                >
                  <div className="flex items-start gap-3">
                    <FlaskConical size={18} className="text-amber-700 shrink-0 mt-0.5" />
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-ink">Simulated test payment (OTP)</p>
                      <p className="text-xs text-muted mt-1">No real money — get an OTP to collect at the kiosk.</p>
                    </div>
                  </div>
                </button>
              </div>

              {method === "otp" && (
                <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-3 mb-5 text-xs text-amber-800 leading-5">
                  Test payment only. No real money is transferred and no card details are collected.
                </div>
              )}

              <div className="space-y-3 text-sm mb-6">
                <div className="flex justify-between gap-4"><span className="text-muted">Amount</span><span className="font-semibold text-ink">{formatNaira(job.totalAmount)}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Method</span><span className="text-ink text-right">{method === "wallet" ? "AutoPrint Wallet" : "Simulated test payment"}</span></div>
              </div>

              <button
                onClick={method === "wallet" ? payWithWallet : payWithOtp}
                disabled={paying || (method === "wallet" && !walletEligible)}
                className="btn-primary w-full py-3.5"
              >
                {paying ? (
                  <><Loader2 size={16} className="animate-spin" /> Authorising...</>
                ) : method === "wallet" ? (
                  <>Pay {formatNaira(job.totalAmount)} from Wallet</>
                ) : (
                  <>Pay {formatNaira(job.totalAmount)} (Test)</>
                )}
              </button>

              <div className="mt-5 flex items-start gap-2 text-xs text-muted">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <p className="leading-5">Price is recalculated on the server. Wallet funds are reserved only when you authorise, and released if printing fails.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
