"use client";

import { useEffect, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowLeft, Loader2, AlertCircle, ShieldCheck, CreditCard, FlaskConical } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { formatNaira } from "@/lib/pricing";
import type { PublicJob } from "@/lib/types";

export default function ConfirmPaymentPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<PublicJob | null>(null);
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
        const res = await apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user });
        setJob(res.job);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Could not load job.");
      } finally {
        setFetching(false);
      }
    })();
  }, [user, jobId]);

  const pay = async () => {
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
          <p className="mt-2 text-muted">This job has been paid. If you already received your OTP, use it at the kiosk. For security, the OTP is only shown once.</p>
          <div className="mt-6 flex flex-col sm:flex-row gap-3">
            <button onClick={() => router.push(`/print/${jobId}/success`)} className="btn-primary w-full sm:w-auto">View collection page</button>
            <button onClick={() => router.push("/dashboard")} className="btn-secondary w-full sm:w-auto">My orders</button>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-8 sm:py-14">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6 sm:mb-8 animate-fade-up">
          <p className="text-sm font-semibold text-brand mb-2">Step 3 of 3</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">Confirm and pay</h1>
          <p className="mt-2 text-muted">Review your order carefully. You’ll receive your kiosk OTP after payment is confirmed.</p>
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
                <div className="h-11 w-11 rounded-2xl bg-blue-50 border border-blue-100 text-brand flex items-center justify-center shrink-0">
                  <CreditCard size={20} />
                </div>
                <div>
                  <h3 className="font-semibold text-ink">Payment</h3>
                  <p className="text-xs text-muted">Simulated test mode</p>
                </div>
              </div>

              <div className="rounded-2xl bg-amber-50/90 border border-amber-200 p-4 mb-5">
                <div className="flex gap-3">
                  <FlaskConical size={18} className="text-amber-700 shrink-0 mt-0.5" />
                  <div>
                    <p className="text-sm font-medium text-amber-900">Test payment only</p>
                    <p className="text-xs text-amber-800 mt-1 leading-5">
                      This is a simulated payment for the prototype. No real money will be transferred and no card details are collected.
                    </p>
                  </div>
                </div>
              </div>

              <div className="space-y-3 text-sm mb-6">
                <div className="flex justify-between gap-4"><span className="text-muted">Amount</span><span className="font-semibold text-ink">{formatNaira(job.totalAmount)}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Method</span><span className="text-ink text-right">Simulated test payment</span></div>
              </div>

              <button onClick={pay} disabled={paying} className="btn-primary w-full py-3.5">
                {paying ? <><Loader2 size={16} className="animate-spin" /> Confirming...</> : <>Pay {formatNaira(job.totalAmount)} (Test)</>}
              </button>

              <div className="mt-5 flex items-start gap-2 text-xs text-muted">
                <ShieldCheck size={14} className="mt-0.5 shrink-0 text-slate-400" />
                <p className="leading-5">Price is recalculated on the server. Payment status is updated by the backend, not by the browser.</p>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
