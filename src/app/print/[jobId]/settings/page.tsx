"use client";

import { useEffect, useMemo, useState } from "react";
import { useParams, useRouter } from "next/navigation";
import { ArrowRight, Loader2, AlertCircle, Minus, Plus } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { formatNaira, computePricing } from "@/lib/pricing";
import type { PublicJob } from "@/lib/types";

export default function PrintSettingsPage() {
  const { jobId } = useParams<{ jobId: string }>();
  const { user, loading } = useAuth();
  const router = useRouter();
  const [job, setJob] = useState<PublicJob | null>(null);
  const [fetching, setFetching] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  // form state
  const [copies, setCopies] = useState(1);
  const [pageRangeMode, setPageRangeMode] = useState<"all" | "custom">("all");
  const [rangeStart, setRangeStart] = useState(1);
  const [rangeEnd, setRangeEnd] = useState(1);
  const [paperSize] = useState<"A4">("A4");
  const [colourMode] = useState<"bw">("bw");
  const [duplex, setDuplex] = useState<"single" | "double">("single");

  useEffect(() => {
    if (!loading && !user) router.replace(`/auth/signin?next=/print/${jobId}/settings`);
  }, [loading, user, router, jobId]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const res = await apiFetch<{ job: PublicJob }>(`/api/jobs/${jobId}`, { user });
        setJob(res.job);
        setCopies(res.job.copies);
        setPageRangeMode(res.job.pageRangeMode);
        setRangeStart(res.job.pageRangeStart ?? 1);
        setRangeEnd(res.job.pageRangeEnd ?? res.job.pageCount);
        setDuplex(res.job.duplex);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Could not load job.");
      } finally {
        setFetching(false);
      }
    })();
  }, [user, jobId]);

  const pricing = useMemo(() => {
    if (!job) return null;
    try {
      return computePricing({
        pageCount: job.pageCount,
        copies,
        pageRangeMode,
        pageRangeStart: pageRangeMode === "custom" ? rangeStart : null,
        pageRangeEnd: pageRangeMode === "custom" ? rangeEnd : null,
        duplex,
      });
    } catch {
      return null;
    }
  }, [job, copies, pageRangeMode, rangeStart, rangeEnd, duplex]);

  const rangeError = useMemo(() => {
    if (!job || pageRangeMode === "all") return null;
    if (!Number.isInteger(rangeStart) || !Number.isInteger(rangeEnd)) return "Enter valid page numbers.";
    if (rangeStart < 1 || rangeEnd < rangeStart || rangeEnd > job.pageCount) {
      return `Page range must be between 1 and ${job.pageCount}.`;
    }
    return null;
  }, [job, pageRangeMode, rangeStart, rangeEnd]);

  const onContinue = async () => {
    if (!user || !job) return;
    setError(null);
    if (rangeError) { setError(rangeError); return; }
    setSaving(true);
    try {
      await apiFetch<{ job: PublicJob }>(`/api/jobs/${job.jobId}`, {
        method: "PATCH",
        user,
        body: JSON.stringify({
          copies,
          pageRangeMode,
          pageRangeStart: pageRangeMode === "custom" ? rangeStart : null,
          pageRangeEnd: pageRangeMode === "custom" ? rangeEnd : null,
          paperSize,
          colourMode,
          duplex,
        }),
      });
      router.push(`/print/${job.jobId}/confirm`);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not save settings.");
    } finally {
      setSaving(false);
    }
  };

  if (loading || fetching) return <div className="container-page py-16 text-muted">Loading print settings...</div>;
  if (!user) return null;
  if (!job) return <div className="container-page py-16"><div className="card p-6 text-red-700 bg-red-50 border-red-100">{error || "Job not found."}</div></div>;

  if (job.paymentStatus === "paid") {
    return (
      <div className="container-page py-16 max-w-2xl">
        <div className="card p-6 sm:p-8">
          <h1 className="text-2xl font-semibold text-ink">This job is already paid</h1>
          <p className="mt-2 text-muted">Settings can no longer be changed. You can view your order from the dashboard.</p>
          <button onClick={() => router.push("/dashboard")} className="btn-primary mt-6 w-full sm:w-auto">Go to my orders</button>
        </div>
      </div>
    );
  }

  return (
    <div className="container-page py-8 sm:py-14">
      <div className="max-w-5xl mx-auto">
        <div className="mb-6 sm:mb-8 animate-fade-up">
          <p className="text-sm font-semibold text-brand mb-2">Step 2 of 3</p>
          <h1 className="text-3xl sm:text-4xl font-semibold tracking-tight text-ink">Print settings</h1>
          <p className="mt-2 text-muted">Configure how your document should be printed. The price updates automatically.</p>
        </div>

        <div className="grid gap-5 lg:gap-6 lg:grid-cols-5">
          <div className="lg:col-span-3 space-y-5 min-w-0">
            <div className="card p-5 sm:p-6">
              <h2 className="font-semibold text-ink mb-1">Document</h2>
              <p className="text-sm text-muted mb-5">The file you uploaded.</p>
              <div className="rounded-2xl bg-white/60 dark:bg-white/5 border border-white/80 dark:border-white/10 px-4 py-3 flex items-center justify-between gap-4">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-ink truncate">{job.documentName}</p>
                  <p className="text-xs text-muted mt-0.5">{job.pageCount} {job.pageCount === 1 ? "page" : "pages"}</p>
                </div>
                <span className="text-xs font-medium text-slate-600 dark:text-slate-300 bg-white/80 dark:bg-white/10 border border-white/80 dark:border-white/10 px-2.5 py-1 rounded-full shrink-0">{(job.documentName.split('.').pop() || 'FILE').toUpperCase()}</span>
              </div>
            </div>

            <div className="card p-5 sm:p-6">
              <h2 className="font-semibold text-ink mb-5">Settings</h2>

              <div className="space-y-6">
                <div>
                  <label className="label">Number of copies</label>
                  <div className="flex flex-wrap items-center gap-3">
                    <button type="button" onClick={() => setCopies((c) => Math.max(1, c - 1))} className="h-11 w-11 rounded-xl border border-white/80 dark:border-white/10 bg-white/70 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 flex items-center justify-center text-ink shrink-0">
                      <Minus size={16} />
                    </button>
                    <input
                      type="number"
                      min={1}
                      max={50}
                      value={copies}
                      onChange={(e) => setCopies(Math.min(50, Math.max(1, Number(e.target.value) || 1)))}
                      className="input w-24 text-center"
                    />
                    <button type="button" onClick={() => setCopies((c) => Math.min(50, c + 1))} className="h-11 w-11 rounded-xl border border-white/80 dark:border-white/10 bg-white/70 dark:bg-white/10 hover:bg-white dark:hover:bg-white/15 flex items-center justify-center text-ink shrink-0">
                      <Plus size={16} />
                    </button>
                    <span className="text-sm text-muted">Max 50</span>
                  </div>
                </div>

                <div>
                  <label className="label">Page range</label>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 cursor-pointer transition ${pageRangeMode === "all" ? "border-blue-200 bg-blue-50/60 shadow-soft" : "border-white/80 bg-white/45 hover:bg-white/70"}`}>
                      <input type="radio" name="pageRange" checked={pageRangeMode === "all"} onChange={() => setPageRangeMode("all")} className="mt-1" />
                      <div>
                        <p className="text-sm font-medium text-ink">All pages</p>
                        <p className="text-xs text-muted mt-0.5">Print every page (1–{job.pageCount})</p>
                      </div>
                    </label>
                    <label className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 cursor-pointer transition ${pageRangeMode === "custom" ? "border-blue-200 bg-blue-50/60 shadow-soft" : "border-white/80 bg-white/45 hover:bg-white/70"}`}>
                      <input type="radio" name="pageRange" checked={pageRangeMode === "custom"} onChange={() => setPageRangeMode("custom")} className="mt-1" />
                      <div>
                        <p className="text-sm font-medium text-ink">Custom range</p>
                        <p className="text-xs text-muted mt-0.5">Choose specific pages</p>
                      </div>
                    </label>
                  </div>
                  {pageRangeMode === "custom" && (
                    <div className="mt-4 flex flex-wrap items-end gap-3">
                      <div>
                        <label className="label text-xs">From</label>
                        <input type="number" min={1} max={job.pageCount} value={rangeStart} onChange={(e) => setRangeStart(Number(e.target.value))} className="input w-28" />
                      </div>
                      <div className="pb-3 text-muted">to</div>
                      <div>
                        <label className="label text-xs">To</label>
                        <input type="number" min={1} max={job.pageCount} value={rangeEnd} onChange={(e) => setRangeEnd(Number(e.target.value))} className="input w-28" />
                      </div>
                      <p className="pb-3 text-xs text-muted">of {job.pageCount}</p>
                    </div>
                  )}
                  {rangeError && <p className="mt-2 text-xs text-red-600">{rangeError}</p>}
                </div>

                <div className="grid sm:grid-cols-2 gap-5">
                  <div>
                    <label className="label">Paper size</label>
                    <select className="input" value={paperSize} disabled>
                      <option value="A4">A4 (supported)</option>
                    </select>
                    <p className="mt-1.5 text-xs text-muted">More sizes can be added per kiosk.</p>
                  </div>
                  <div>
                    <label className="label">Colour mode</label>
                    <select className="input" value={colourMode} disabled>
                      <option value="bw">Black &amp; white (supported)</option>
                    </select>
                    <p className="mt-1.5 text-xs text-muted">Colour printing coming in a later version.</p>
                  </div>
                </div>

                <div>
                  <label className="label">Sides</label>
                  <div className="grid sm:grid-cols-2 gap-3">
                    <label className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 cursor-pointer transition ${duplex === "single" ? "border-blue-200 bg-blue-50/60 shadow-soft" : "border-white/80 bg-white/45 hover:bg-white/70"}`}>
                      <input type="radio" name="duplex" checked={duplex === "single"} onChange={() => setDuplex("single")} className="mt-1" />
                      <div>
                        <p className="text-sm font-medium text-ink">Single-sided</p>
                        <p className="text-xs text-muted mt-0.5">Print on one side of each sheet</p>
                      </div>
                    </label>
                    <label className={`flex items-start gap-3 rounded-2xl border px-4 py-3.5 cursor-pointer transition ${duplex === "double" ? "border-blue-200 bg-blue-50/60 shadow-soft" : "border-white/80 bg-white/45 hover:bg-white/70"}`}>
                      <input type="radio" name="duplex" checked={duplex === "double"} onChange={() => setDuplex("double")} className="mt-1" />
                      <div>
                        <p className="text-sm font-medium text-ink">Double-sided</p>
                        <p className="text-xs text-muted mt-0.5">Use both sides (when supported by kiosk)</p>
                      </div>
                    </label>
                  </div>
                </div>
              </div>
            </div>

            {error && (
              <div className="rounded-2xl bg-red-50/90 border border-red-100 px-4 py-3 text-sm text-red-700 flex gap-3">
                <AlertCircle size={18} className="shrink-0 mt-0.5" /><span>{error}</span>
              </div>
            )}

            <div className="flex flex-col-reverse sm:flex-row gap-3">
              <button onClick={() => router.push("/upload")} className="btn-secondary w-full sm:w-auto">Back</button>
              <button onClick={onContinue} disabled={saving || !!rangeError} className="btn-primary w-full sm:w-auto sm:ml-auto">
                {saving ? <><Loader2 size={16} className="animate-spin" /> Saving...</> : <>Continue <ArrowRight size={16} /></>}
              </button>
            </div>
          </div>

          <div className="lg:col-span-2 min-w-0">
            <div className="card p-5 sm:p-6 lg:sticky lg:top-24">
              <h3 className="font-semibold text-ink mb-4">Order summary</h3>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between gap-4"><span className="text-muted">Document</span><span className="text-ink font-medium text-right truncate max-w-[180px]">{job.documentName}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Document pages</span><span className="text-ink">{job.pageCount}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Copies</span><span className="text-ink">{copies}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Page range</span><span className="text-ink text-right">{pageRangeMode === "all" ? `All (1–${job.pageCount})` : `${rangeStart}–${rangeEnd}`}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Paper</span><span className="text-ink">{paperSize}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Colour</span><span className="text-ink">Black &amp; white</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Sides</span><span className="text-ink">{duplex === "double" ? "Double-sided" : "Single-sided"}</span></div>
                <div className="border-t border-slate-200/70 pt-3 flex justify-between gap-4"><span className="text-muted">Pages to print</span><span className="text-ink font-medium">{pricing?.totalPrintedPages ?? "—"}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Sheets to use</span><span className="text-ink">{pricing?.totalSheets ?? "—"}</span></div>
                <div className="flex justify-between gap-4"><span className="text-muted">Price per page</span><span className="text-ink">{formatNaira(pricing?.pricePerPage ?? job.pricePerPage)}</span></div>
                <div className="border-t border-slate-200/70 pt-3 flex justify-between gap-4 items-end">
                  <span className="font-semibold text-ink">Total</span>
                  <span className="font-semibold text-ink text-xl">{formatNaira(pricing?.totalAmount ?? 0)}</span>
                </div>
              </div>
              <p className="mt-5 text-xs text-muted leading-5">
                Prototype pricing. The server recalculates the final amount before payment is confirmed.
              </p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
