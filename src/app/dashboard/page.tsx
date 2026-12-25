"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileText, Plus, Loader2, Clock, CheckCircle2, AlertCircle, Printer, XCircle, Hourglass } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import WalletPanel from "@/components/WalletPanel";
import RfidPanel from "@/components/RfidPanel";
import { formatNaira } from "@/lib/pricing";
import type { PublicJob, JobStatus } from "@/lib/types";

function statusMeta(status: JobStatus) {
  switch (status) {
    case "awaiting_payment":
      return { label: "Awaiting payment", className: "bg-amber-500/10 text-amber-700 dark:text-amber-300 border-amber-500/20", icon: Hourglass };
    case "paid":
      return { label: "Paid", className: "bg-blue-500/10 text-blue-700 dark:text-blue-300 border-blue-500/20", icon: CheckCircle2 };
    case "queued":
      return { label: "Queued", className: "bg-indigo-500/10 text-indigo-700 dark:text-indigo-300 border-indigo-500/20", icon: Clock };
    case "printing":
      return { label: "Printing", className: "bg-violet-500/10 text-violet-700 dark:text-violet-300 border-violet-500/20", icon: Printer };
    case "completed":
      return { label: "Completed", className: "bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 border-emerald-500/20", icon: CheckCircle2 };
    case "failed":
      return { label: "Failed", className: "bg-rose-500/10 text-rose-700 dark:text-rose-300 border-rose-500/20", icon: XCircle };
    case "expired":
      return { label: "Expired", className: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/20", icon: AlertCircle };
    default:
      return { label: status, className: "bg-slate-500/10 text-slate-600 dark:text-slate-300 border-slate-400/20", icon: Clock };
  }
}

export default function DashboardPage() {
  const { user, loading } = useAuth();
  const router = useRouter();
  const [jobs, setJobs] = useState<PublicJob[]>([]);
  const [fetching, setFetching] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [cancellingId, setCancellingId] = useState<string | null>(null);

  const cancelWalletJob = async (jobId: string) => {
    if (!user) return;
    setError(null);
    setCancellingId(jobId);
    try {
      await apiFetch("/api/kiosk/wallet/cancel", { method: "POST", user, body: JSON.stringify({ jobId }) });
      const res = await apiFetch<{ jobs: PublicJob[] }>("/api/jobs", { user });
      setJobs(res.jobs);
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not cancel this job.");
    } finally {
      setCancellingId(null);
    }
  };

  useEffect(() => {
    if (!loading && !user) router.replace("/auth/signin?next=/dashboard");
  }, [loading, user, router]);

  useEffect(() => {
    if (!user) return;
    (async () => {
      try {
        const res = await apiFetch<{ jobs: PublicJob[] }>("/api/jobs", { user });
        setJobs(res.jobs);
      } catch (e: unknown) {
        setError(e instanceof Error ? e.message : "Could not load orders.");
      } finally {
        setFetching(false);
      }
    })();
  }, [user]);

  if (loading || (!user && !loading)) {
    return <div className="container-page py-16 text-muted flex items-center gap-2"><Loader2 size={16} className="animate-spin" /> Loading...</div>;
  }
  if (!user) return null;

  return (
    <div className="container-page py-10 sm:py-14">
      <div className="max-w-5xl mx-auto">
        <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-4 mb-8">
          <div>
            <p className="text-sm font-semibold text-brand mb-2">Dashboard</p>
            <h1 className="text-3xl font-semibold tracking-tight text-ink">My orders</h1>
            <p className="mt-2 text-muted">Track your print jobs and their status.</p>
          </div>
          <Link href="/upload" className="btn-primary self-start">
            <Plus size={16} /> New print job
          </Link>
        </div>

        <WalletPanel />
        <RfidPanel />

        {error && <div className="mb-6 rounded-xl bg-red-50 border border-red-100 px-4 py-3 text-sm text-red-700">{error}</div>}

        {fetching ? (
          <div className="card p-10 text-center text-muted flex items-center justify-center gap-2">
            <Loader2 size={16} className="animate-spin" /> Loading your orders...
          </div>
        ) : jobs.length === 0 ? (
          <div className="card p-10 sm:p-14 text-center">
            <div className="h-14 w-14 rounded-2xl bg-slate-100 text-slate-500 flex items-center justify-center mx-auto mb-4">
              <FileText size={24} />
            </div>
            <h2 className="text-lg font-semibold text-ink">No print jobs yet</h2>
            <p className="mt-2 text-muted max-w-sm mx-auto">When you upload and pay for a document, it will appear here.</p>
            <Link href="/upload" className="btn-primary mt-6 inline-flex">Start your first print</Link>
          </div>
        ) : (
          <div className="space-y-4">
            {/* Desktop table */}
            <div className="hidden md:block card overflow-hidden">
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-slate-200/70 dark:border-white/10 bg-white/40 dark:bg-white/5 text-left text-muted">
                    <th className="px-5 py-3 font-medium">Job</th>
                    <th className="px-5 py-3 font-medium">Document</th>
                    <th className="px-5 py-3 font-medium">Date</th>
                    <th className="px-5 py-3 font-medium">Amount</th>
                    <th className="px-5 py-3 font-medium">Status</th>
                    <th className="px-5 py-3 font-medium"></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200/60 dark:divide-white/10">
                  {jobs.map((job) => {
                    const s = statusMeta(job.jobStatus);
                    const Icon = s.icon;
                    return (
                      <tr key={job.jobId} className="hover:bg-white/50 dark:hover:bg-white/5 transition-colors">
                        <td className="px-5 py-4 font-medium text-ink whitespace-nowrap">{job.jobId}</td>
                        <td className="px-5 py-4 text-muted max-w-[240px] truncate" title={job.documentName}>{job.documentName}</td>
                        <td className="px-5 py-4 text-muted whitespace-nowrap">{new Date(job.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</td>
                        <td className="px-5 py-4 text-ink whitespace-nowrap">{formatNaira(job.totalAmount)}</td>
                        <td className="px-5 py-4">
                          <span className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-xs font-medium ${s.className}`}>
                            <Icon size={13} /> {s.label}
                          </span>
                        </td>
                        <td className="px-5 py-4 text-right whitespace-nowrap">
                          <Link
                            href={job.paymentStatus === "paid" ? `/print/${job.jobId}/success${job.paymentMethod === "wallet" ? "?method=wallet" : ""}` : `/print/${job.jobId}/settings`}
                            className="text-brand hover:underline font-medium"
                          >
                            {job.paymentStatus === "paid" ? "View" : "Continue"}
                          </Link>
                          {job.paymentMethod === "wallet" && job.jobStatus === "queued" && (
                            <>
                              {" · "}
                              <button
                                type="button"
                                onClick={() => cancelWalletJob(job.jobId)}
                                disabled={cancellingId === job.jobId}
                                className="text-rose-600 dark:text-rose-400 hover:underline font-medium disabled:opacity-50"
                              >
                                {cancellingId === job.jobId ? "Cancelling..." : "Cancel"}
                              </button>
                            </>
                          )}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>

            {/* Mobile cards */}
            <div className="md:hidden space-y-3">
              {jobs.map((job) => {
                const s = statusMeta(job.jobStatus);
                const Icon = s.icon;
                return (
                  <Link
                    key={job.jobId}
                    href={job.paymentStatus === "paid" ? `/print/${job.jobId}/success${job.paymentMethod === "wallet" ? "?method=wallet" : ""}` : `/print/${job.jobId}/settings`}
                    className="card p-4 block"
                  >
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <p className="font-medium text-ink truncate">{job.documentName}</p>
                        <p className="text-xs text-muted mt-1">{job.jobId} • {new Date(job.createdAt).toLocaleDateString(undefined, { dateStyle: "medium" })}</p>
                      </div>
                      <span className={`inline-flex items-center gap-1 rounded-full border px-2 py-1 text-[11px] font-medium shrink-0 ${s.className}`}>
                        <Icon size={12} /> {s.label}
                      </span>
                    </div>
                    <div className="mt-3 flex items-center justify-between text-sm">
                      <span className="text-muted">{job.totalPrintedPages} pages • {job.copies} {job.copies === 1 ? "copy" : "copies"}</span>
                      <span className="font-semibold text-ink">{formatNaira(job.totalAmount)}</span>
                    </div>
                  </Link>
                );
              })}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
