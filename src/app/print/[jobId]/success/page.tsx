"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { CheckCircle2, Copy, Check, Printer, Clock, AlertCircle, ArrowRight } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { formatNaira } from "@/lib/pricing";
import type { PublicJob } from "@/lib/types";

export default function SuccessPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<PublicJob | null>(null);
  const [otp, setOtp] = useState<string | null>(null);
  const [meta, setMeta] = useState<{ simulated?: boolean; message?: string } | null>(null);
  const [copied, setCopied] = useState(false);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!loading && !user) router.replace(`/auth/signin?next=/print/${jobId}/success`);
  }, [loading, user, router, jobId]);

  useEffect(() => {
    const stored = sessionStorage.getItem(`autoprint_otp_${jobId}`);
    const storedMeta = sessionStorage.getItem(`autoprint_otp_meta_${jobId}`);
    if (stored) setOtp(stored);
    if (storedMeta) {
      try { setMeta(JSON.parse(storedMeta)); } catch { /* ignore */ }
    }
  }, [jobId]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const res = await apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user });
        setJob(res.job);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Could not load job.");
      } finally {
        setFetching(false);
      }
    })();
  }, [user, jobId]);

  const copyOtp = async () => {
    if (!otp) return;
    try {
      await navigator.clipboard.writeText(otp);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      const ta = document.createElement("textarea");
      ta.value = otp;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand("copy");
      document.body.removeChild(ta);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading || fetching) return <div className="container-page py-16 text-muted">Loading...</div>;
  if (!user) return null;

  const expiryLabel = job?.otpExpiry
    ? new Date(job.otpExpiry).toLocaleString(undefined, { dateStyle: "medium", timeStyle: "short" })
    : null;
  const isWallet = job?.paymentMethod === "wallet";

  if (isWallet) {
    return (
      <div className="container-page py-8 sm:py-14">
        <div className="max-w-3xl mx-auto">
          <div className="card p-5 sm:p-10 animate-fade-up">
            <div className="flex flex-col items-center text-center">
              <div className="h-14 w-14 rounded-full bg-green-50 border border-green-100 text-green-600 flex items-center justify-center mb-5 shadow-soft">
                <CheckCircle2 size={28} />
              </div>
              <p className="text-sm font-semibold text-green-700 mb-2">Paid from AutoPrint Wallet</p>
              <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">Your print job is queued.</h1>
              <p className="mt-3 text-muted max-w-lg">
                No OTP is needed. Tap your RFID card at the kiosk (or collect from the queue) and your document will print.
                If printing fails, your wallet is automatically refunded.
              </p>
            </div>

            {job && (
              <div className="mt-8 border-t border-slate-200/70 dark:border-white/10 pt-6">
                <h2 className="text-sm font-semibold text-ink mb-4">Job details</h2>
                <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                  <div className="flex justify-between gap-4"><span className="text-muted shrink-0">Job reference</span><span className="text-ink font-medium text-right break-all">{job.jobId}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted">Status</span><span className="text-ink font-medium capitalize">{job.jobStatus.replace("_", " ")}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted shrink-0">Document</span><span className="text-ink font-medium text-right truncate max-w-[220px]">{job.documentName}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted">Pages to print</span><span className="text-ink font-medium">{job.totalPrintedPages}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted">Total paid</span><span className="text-ink font-medium">{formatNaira(job.totalAmount)}</span></div>
                  <div className="flex justify-between gap-4"><span className="text-muted">Payment</span><span className="text-ink font-medium">AutoPrint Wallet</span></div>
                </div>
              </div>
            )}

            <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
              <button onClick={() => router.push("/dashboard")} className="btn-primary w-full sm:w-auto">
                View my orders <ArrowRight size={16} />
              </button>
              <button onClick={() => router.push("/upload")} className="btn-secondary w-full sm:w-auto">Print another document</button>
            </div>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-8 sm:py-14">
      <div className="max-w-3xl mx-auto">
        <div className="card p-5 sm:p-10 animate-fade-up">
          <div className="flex flex-col items-center text-center">
            <div className="h-14 w-14 rounded-full bg-green-50 border border-green-100 text-green-600 flex items-center justify-center mb-5 shadow-soft">
              <CheckCircle2 size={28} />
            </div>
            <p className="text-sm font-semibold text-green-700 mb-2">Payment confirmed (test)</p>
            <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">Your print job is ready for collection.</h1>
            <p className="mt-3 text-muted max-w-lg">
              Enter this one-time code at the AutoPrint kiosk to release your document. Keep it private.
            </p>
          </div>

          {meta?.simulated && (
            <div className="mt-6 rounded-2xl bg-amber-50/90 border border-amber-200 px-4 py-3 text-sm text-amber-800 text-center">
              {meta.message || "Simulated test payment confirmed. No real money was transferred."}
            </div>
          )}

          <div className="mt-8 rounded-3xl bg-white/60 dark:bg-white/5 border border-white/80 dark:border-white/10 p-6 sm:p-8 text-center backdrop-blur">
            <p className="text-xs font-semibold uppercase tracking-[0.18em] text-muted mb-3">Your collection OTP</p>
            {otp ? (
              <>
                <div className="text-4xl sm:text-6xl font-semibold tracking-[0.18em] sm:tracking-[0.22em] text-ink font-mono">
                  {otp}
                </div>
                <button onClick={copyOtp} className="btn-secondary mt-6 mx-auto w-full sm:w-auto">
                  {copied ? <><Check size={16} className="text-green-600" /> Copied</> : <><Copy size={16} /> Copy OTP</>}
                </button>
              </>
            ) : (
              <div className="py-4">
                <div className="inline-flex items-center gap-2 text-amber-800 bg-amber-50 border border-amber-200 rounded-xl px-4 py-3 text-sm">
                  <AlertCircle size={16} />
                  <span>For security, the OTP is only shown once. If you didn&apos;t save it, create a new print job.</span>
                </div>
              </div>
            )}
            {expiryLabel && (
              <p className="mt-5 text-sm text-muted flex items-center justify-center gap-2">
                <Clock size={15} /> Expires: {expiryLabel}
              </p>
            )}
          </div>

          {error && <div className="mt-6 rounded-2xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700">{error}</div>}

          {job && (
            <div className="mt-8 border-t border-slate-200/70 dark:border-white/10 pt-6">
              <h2 className="text-sm font-semibold text-ink mb-4">Job details</h2>
              <div className="grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
                <div className="flex justify-between gap-4"><span className="text-muted shrink-0">Job reference</span><span className="text-ink font-medium text-right break-all">{job.jobId}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Status</span><span className="text-ink font-medium capitalize">{job.jobStatus.replace("_", " ")}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted shrink-0">Document</span><span className="text-ink font-medium text-right truncate max-w-[220px]">{job.documentName}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Pages to print</span><span className="text-ink font-medium">{job.totalPrintedPages}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Total paid</span><span className="text-ink font-medium">{formatNaira(job.totalAmount)}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Payment</span><span className="text-ink font-medium">Simulated (test)</span></div>
              </div>
            </div>
          )}

          <div className="mt-8 rounded-2xl bg-blue-50/70 border border-blue-100/80 dark:border-white/10 p-5">
            <div className="flex gap-3">
              <div className="h-10 w-10 rounded-xl bg-white/80 dark:bg-white/10 border border-blue-100/80 dark:border-white/10 text-brand flex items-center justify-center shrink-0">
                <Printer size={18} />
              </div>
              <div>
                <p className="text-sm font-medium text-ink">At the kiosk</p>
                <ol className="mt-2 text-sm text-muted space-y-1.5 list-decimal list-inside">
                  <li>Go to the AutoPrint kiosk.</li>
                  <li>Enter your 6-digit OTP on the kiosk screen.</li>
                  <li>Wait while your document prints and is delivered.</li>
                </ol>
              </div>
            </div>
          </div>

          <div className="mt-8 flex flex-col sm:flex-row gap-3 justify-center">
            <button onClick={() => router.push("/dashboard")} className="btn-primary w-full sm:w-auto">
              View my orders <ArrowRight size={16} />
            </button>
            <button onClick={() => router.push("/upload")} className="btn-secondary w-full sm:w-auto">Print another document</button>
          </div>
        </div>
      </div>
    </div>
  );
}
