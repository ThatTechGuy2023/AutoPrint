"use client";

import { useCallback, useEffect, useState } from "react";
import { Wallet, Plus, Loader2, ArrowDownLeft, ArrowUpRight, RotateCcw } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";
import { formatNaira } from "@/lib/pricing";

interface WalletTransaction {
  id: string;
  type: "deposit" | "print_charge" | "refund" | "adjustment";
  amountKobo: number;
  status: "reserved" | "posted" | "reversed" | "failed";
  jobId: string | null;
  depositReference: string | null;
  reason: string | null;
  createdAt: string;
}

interface WalletData {
  wallet: {
    balanceKobo: number;
    reservedKobo: number;
    availableKobo: number;
    currency: string;
  };
  transactions: WalletTransaction[];
}

function txLabel(tx: WalletTransaction) {
  switch (tx.type) {
    case "deposit":
      return "Wallet top-up";
    case "print_charge":
      return tx.status === "reserved" ? "Print charge (reserved)" : "Print charge";
    case "refund":
      return "Print refund";
    default:
      return "Adjustment";
  }
}

export default function WalletPanel() {
  const { user } = useAuth();
  const [data, setData] = useState<WalletData | null>(null);
  const [amount, setAmount] = useState("500");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<WalletData>("/api/wallet", { user });
      setData(res);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not load wallet.");
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (typeof window === "undefined" || !user) return;
    const params = new URLSearchParams(window.location.search);
    if (params.get("wallet") !== "return") return;

    const reference = (params.get("reference") || params.get("trxref") || params.get("ref") || "").trim();
    let cancelled = false;

    const confirmDeposit = async () => {
      setNotice("Confirming your payment...");
      setError(null);

      // If we have a reference, actively verify+credit server-side (idempotent).
      // This covers missed/delayed webhooks.
      if (reference) {
        for (let attempt = 0; attempt < 6 && !cancelled; attempt++) {
          try {
            const res = await apiFetch<{ ok: boolean; alreadyCredited?: boolean; status?: string; error?: string }>(
              "/api/wallet/verify",
              { method: "POST", body: JSON.stringify({ reference }), user }
            );
            if (cancelled) return;
            if (res.ok) {
              setNotice(res.alreadyCredited ? "Wallet already up to date." : "Payment confirmed. Your wallet has been funded.");
              await load();
              return;
            }
          } catch (e) {
            // Paystack may take a moment to mark the transaction successful; retry briefly.
            if (attempt === 5 && !cancelled) {
              setError(e instanceof Error ? e.message : "Could not confirm payment yet. If you were charged, it will be credited automatically.");
            }
          }
          if (attempt < 5) await new Promise((r) => setTimeout(r, 2500));
        }
      }

      // Fallback: webhook may credit asynchronously; poll balance a few times.
      for (let i = 0; i < 6 && !cancelled; i++) {
        await load();
        await new Promise((r) => setTimeout(r, 3000));
      }
      if (!cancelled) {
        setNotice((prev) => prev || "If your Paystack payment succeeded, your balance will update shortly.");
      }
    };

    void confirmDeposit();
    return () => {
      cancelled = true;
    };
  }, [user, load]);

  async function fund() {
    if (!user) return;
    setError(null);
    setNotice(null);
    setBusy(true);
    try {
      const res = await apiFetch<{ authorizationUrl: string }>("/api/wallet/fund", {
        method: "POST",
        body: JSON.stringify({ amountNgn: Number(amount) }),
        user,
      });
      window.location.href = res.authorizationUrl;
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not start payment.");
      setBusy(false);
    }
  }

  if (!user) return null;
  const availableNgn = data ? data.wallet.availableKobo / 100 : 0;

  return (
    <section id="wallet" className="card p-5 sm:p-6 mb-8 scroll-mt-24">
      <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="h-12 w-12 rounded-2xl bg-blue-500/10 text-brand flex items-center justify-center ring-1 ring-white/40 dark:ring-white/10">
            <Wallet size={20} />
          </div>
          <div>
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">AutoPrint Wallet</p>
            <p className="mt-0.5 text-2xl font-semibold tracking-tight text-ink">{formatNaira(availableNgn)}</p>
            {data && data.wallet.reservedKobo > 0 && (
              <p className="text-xs text-muted mt-0.5">{formatNaira(data.wallet.reservedKobo / 100)} reserved for active prints</p>
            )}
          </div>
        </div>
        <div className="flex items-center gap-2">
          <input
            type="number"
            min={100}
            max={1000000}
            step={100}
            value={amount}
            onChange={(e) => setAmount(e.target.value)}
            aria-label="Top-up amount in Naira"
            className="input w-32 !py-2.5"
          />
          <button onClick={() => void fund()} disabled={busy} className="btn-primary inline-flex items-center gap-1.5 whitespace-nowrap">
            {busy ? <Loader2 size={15} className="animate-spin" /> : <Plus size={15} />} Fund wallet
          </button>
        </div>
      </div>

      {error && <p className="mt-3 text-sm text-rose-600 dark:text-rose-400">{error}</p>}
      {notice && <p className="mt-3 text-sm text-brand">{notice}</p>}

      {data && data.transactions.length > 0 && (
        <div className="mt-5 border-t border-slate-200/70 dark:border-white/10 pt-4">
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted mb-2">Recent activity</p>
          <div className="divide-y divide-slate-200/60 dark:divide-white/10">
            {data.transactions.slice(0, 5).map((tx) => {
              const credit = tx.type === "deposit" || tx.type === "refund";
              const Icon = credit ? ArrowDownLeft : tx.status === "reversed" ? RotateCcw : ArrowUpRight;
              return (
                <div key={tx.id} className="flex items-center justify-between py-2.5 text-sm gap-3">
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span className={`flex h-7 w-7 items-center justify-center rounded-lg ${credit ? "bg-emerald-500/10 text-emerald-600 dark:text-emerald-400" : "bg-slate-500/10 text-muted"}`}>
                      <Icon size={14} />
                    </span>
                    <span className="text-ink truncate">{txLabel(tx)}</span>
                    <span className="text-xs text-muted shrink-0">{new Date(tx.createdAt).toLocaleDateString()}</span>
                  </div>
                  <span className={`font-medium whitespace-nowrap ${credit ? "text-emerald-600 dark:text-emerald-400" : tx.status === "reversed" ? "text-muted line-through" : "text-ink"}`}>
                    {credit ? "+" : "-"}{formatNaira(tx.amountKobo / 100)}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}