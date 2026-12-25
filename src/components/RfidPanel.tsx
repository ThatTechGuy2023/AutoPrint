"use client";

import { useCallback, useEffect, useState } from "react";
import { CreditCard, Loader2, ShieldAlert, Link2, Ban, CheckCircle2 } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";
import { apiFetch } from "@/lib/client/api";

interface RfidCardItem {
  id: string;
  uidHash: string;
  status: "active" | "lost" | "deactivated" | "replaced";
  label: string | null;
  issuedAt: string;
  deactivatedAt: string | null;
  replacedByCardId: string | null;
}

export default function RfidPanel() {
  const { user } = useAuth();
  const [cards, setCards] = useState<RfidCardItem[]>([]);
  const [uid, setUid] = useState("");
  const [label, setLabel] = useState("");
  const [replaceId, setReplaceId] = useState("");
  const [busy, setBusy] = useState(false);
  const [enrolling, setEnrolling] = useState(false);
  const [enrollSeconds, setEnrollSeconds] = useState(0);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ cards: RfidCardItem[] }>("/api/rfid/cards", { user });
      setCards(res.cards);
    } catch {
      // Card features require server-side RFID config; keep dashboard usable.
    }
  }, [user]);

  useEffect(() => { void load(); }, [load]);

  // Tap-to-link enrollment: poll while the student taps an unlinked card at the kiosk.
  useEffect(() => {
    if (!enrolling || !user) return;
    let cancelled = false;
    let inFlight = false;
    const started = Date.now();
    setEnrollSeconds(0);

    const poll = async () => {
      if (cancelled || inFlight) return;
      if (Date.now() - started > 90_000) {
        setEnrolling(false);
        setError("No card tap detected. Start again and tap your card at the kiosk.");
        return;
      }
      inFlight = true;
      try {
        await apiFetch("/api/rfid/cards/enroll", {
          method: "POST",
          user,
          body: JSON.stringify({
            label: label.trim() || null,
            replaceCardId: replaceId || null,
          }),
        });
        if (cancelled) return;
        setEnrolling(false);
        setError(null);
        setSuccess("Card linked by kiosk tap. Tap it at the kiosk to see your wallet.");
        setLabel("");
        setReplaceId("");
        await load();
      } catch (e: unknown) {
        if (!cancelled) {
          const status = (e as { status?: number })?.status;
          if (status && status !== 404) {
            setEnrolling(false);
            setError(e instanceof Error ? e.message : "Could not link card.");
          }
        }
      } finally {
        inFlight = false;
      }
    };

    void poll();
    const interval = window.setInterval(() => {
      setEnrollSeconds(Math.floor((Date.now() - started) / 1000));
      void poll();
    }, 1200);
    return () => {
      cancelled = true;
      window.clearInterval(interval);
    };
  }, [enrolling, user, label, replaceId, load]);

  const link = async () => {
    if (!user || !uid.trim()) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      await apiFetch("/api/rfid/cards", {
        method: "POST",
        user,
        body: JSON.stringify({
          uid: uid.trim(),
          label: label.trim() || null,
          replaceCardId: replaceId || null,
        }),
      });
      setUid("");
      setLabel("");
      setReplaceId("");
      setSuccess("Card linked. Tap it at the kiosk to identify your wallet.");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not link card.");
    } finally {
      setBusy(false);
    }
  };

  const deactivate = async (cardId: string, reason: "lost" | "deactivated") => {
    if (!user) return;
    setError(null);
    setSuccess(null);
    setBusy(true);
    try {
      await apiFetch(`/api/rfid/cards/${cardId}/deactivate`, {
        method: "POST",
        user,
        body: JSON.stringify({ reason }),
      });
      setSuccess(reason === "lost" ? "Card reported lost. It can no longer identify your account." : "Card deactivated.");
      await load();
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "Could not deactivate card.");
    } finally {
      setBusy(false);
    }
  };

  const inactiveCards = cards.filter((c) => c.status !== "active");
  const activeCard = cards.find((c) => c.status === "active");

  return (
    <section id="rfid" className="card p-5 sm:p-6 mb-6 scroll-mt-24">
      <div className="flex items-center gap-3 mb-4">
        <div className="h-10 w-10 rounded-xl bg-slate-100 text-slate-700 flex items-center justify-center shrink-0">
          <CreditCard size={18} />
        </div>
        <div>
          <h2 className="font-semibold text-ink">RFID campus card</h2>
          <p className="text-xs text-muted">Your card identifies you at the kiosk. It does not store money.</p>
        </div>
      </div>

      {activeCard && (
        <div className="rounded-2xl border border-green-200 bg-green-50/70 px-4 py-3 mb-4 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 text-sm text-green-800">
            <CheckCircle2 size={16} />
            <span>Active card {activeCard.label ? `“${activeCard.label}”` : ""} ({activeCard.uidHash})</span>
          </div>
          <button
            onClick={() => deactivate(activeCard.id, "lost")}
            disabled={busy}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-red-700 hover:underline disabled:opacity-50"
          >
            <ShieldAlert size={14} /> Report lost
          </button>
        </div>
      )}

      {error && <div className="mb-3 rounded-xl bg-red-50 border border-red-100 px-3 py-2 text-sm text-red-700">{error}</div>}
      {success && <div className="mb-3 rounded-xl bg-green-50 border border-green-100 px-3 py-2 text-sm text-green-800">{success}</div>}

      <div className="mb-4 rounded-2xl border border-slate-200 bg-slate-50 px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div className="text-xs text-muted">
          <p className="font-medium text-ink">Link by tapping at the kiosk</p>
          <p className="mt-0.5">Start this, then tap your card on the kiosk reader. No printed UID needed.</p>
        </div>
        <button
          onClick={() => {
            setError(null);
            setSuccess(null);
            setEnrolling((v) => !v);
          }}
          disabled={busy}
          className="shrink-0 inline-flex items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-4 py-2 text-xs font-medium text-ink hover:bg-slate-100 disabled:opacity-50"
        >
          {enrolling ? `Waiting for tap (${enrollSeconds}s) — Cancel` : "Link by tap"}
        </button>
      </div>

      <div className="grid sm:grid-cols-3 gap-3">
        <input
          value={uid}
          onChange={(e) => setUid(e.target.value)}
          placeholder="Card UID (printed on card)"
          className="rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink"
          aria-label="Card UID"
        />
        <input
          value={label}
          onChange={(e) => setLabel(e.target.value)}
          placeholder="Label (optional)"
          className="rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink"
          aria-label="Card label"
        />
        {inactiveCards.length > 0 && (
          <select
            value={replaceId}
            onChange={(e) => setReplaceId(e.target.value)}
            className="rounded-xl border border-border bg-white px-3 py-2 text-sm text-ink"
            aria-label="Replace lost card"
          >
            <option value="">New card (no replacement)</option>
            {inactiveCards.map((c) => (
              <option key={c.id} value={c.id}>Replace {c.status} card {c.uidHash}</option>
            ))}
          </select>
        )}
        <button onClick={() => void link()} disabled={busy || enrolling || !uid.trim()} className="btn-primary justify-center disabled:opacity-50">
          {busy ? <Loader2 size={15} className="animate-spin" /> : <Link2 size={15} />} Link card
        </button>
      </div>

      {cards.length > 1 && (
        <div className="mt-4 divide-y divide-slate-100 text-xs text-muted">
          {cards.map((c) => (
            <div key={c.id} className="flex items-center justify-between gap-3 py-2">
              <span className="font-mono">{c.uidHash} {c.label ? `• ${c.label}` : ""}</span>
              <span className="inline-flex items-center gap-2">
                <span className="capitalize">{c.status}</span>
                {c.status === "active" && (
                  <button onClick={() => deactivate(c.id, "deactivated")} disabled={busy} className="text-red-700 hover:underline inline-flex items-center gap-1">
                    <Ban size={12} /> Deactivate
                  </button>
                )}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
