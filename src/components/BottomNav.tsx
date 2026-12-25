"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Printer, ReceiptText, User, X, LogOut, Wallet, IdCard, ChevronRight } from "lucide-react";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";

const items = [
  { href: "/", label: "Home", icon: Home, match: (p: string) => p === "/" },
  { href: "/upload", label: "Print", icon: Printer, match: (p: string) => p.startsWith("/upload") || p.startsWith("/print") },
  { href: "/dashboard", label: "Orders", icon: ReceiptText, match: (p: string) => p.startsWith("/dashboard") },
];

export function BottomNav() {
  const pathname = usePathname();
  const { user, logout } = useAuth();
  const [accountOpen, setAccountOpen] = useState(false);

  useEffect(() => { setAccountOpen(false); }, [pathname]);
  useEffect(() => {
    if (!accountOpen) return;
    const onKey = (e: KeyboardEvent) => { if (e.key === "Escape") setAccountOpen(false); };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [accountOpen]);

  if (pathname.startsWith("/kiosk")) return null;

  const accountActive = accountOpen || pathname.startsWith("/auth");

  return (
    <>
      {accountOpen && (
        <div className="md:hidden fixed inset-0 z-[60]">
          <button aria-label="Close account menu" className="absolute inset-0 bg-slate-900/20 dark:bg-black/40 backdrop-blur-[2px]" onClick={() => setAccountOpen(false)} />
          <div className="absolute inset-x-4 bottom-[calc(5.8rem+env(safe-area-inset-bottom))] mx-auto max-w-md animate-float-in">
            <div className="card overflow-hidden p-2">
              <div className="flex items-start justify-between gap-3 px-3 pt-3 pb-2">
                <div className="min-w-0">
                  <p className="text-xs font-semibold uppercase tracking-[0.16em] text-muted">Account</p>
                  {user ? (
                    <>
                      <p className="mt-1 text-base font-semibold text-ink truncate">{user.fullName || "Student"}</p>
                      <p className="text-sm text-muted truncate">{user.email || "Signed in"}</p>
                    </>
                  ) : (
                    <>
                      <p className="mt-1 text-base font-semibold text-ink">Welcome to AutoPrint</p>
                      <p className="text-sm text-muted">Sign in to manage orders and wallet.</p>
                    </>
                  )}
                </div>
                <button onClick={() => setAccountOpen(false)} className="rounded-xl p-2 text-muted hover:text-ink hover:bg-white/60 dark:hover:bg-white/10 transition">
                  <X size={18} />
                </button>
              </div>

              {user ? (
                <div className="space-y-1 p-1">
                  <Link href="/dashboard" onClick={() => setAccountOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm text-ink hover:bg-white/60 dark:hover:bg-white/10 transition">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-blue-500/10 text-brand"><ReceiptText size={17} /></span>
                    <span className="flex-1 font-medium">My orders</span>
                    <ChevronRight size={16} className="text-muted" />
                  </Link>
                  <Link href="/dashboard#wallet" onClick={() => setAccountOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm text-ink hover:bg-white/60 dark:hover:bg-white/10 transition">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-emerald-500/10 text-emerald-600 dark:text-emerald-400"><Wallet size={17} /></span>
                    <span className="flex-1 font-medium">Wallet & top up</span>
                    <ChevronRight size={16} className="text-muted" />
                  </Link>
                  <Link href="/dashboard#rfid" onClick={() => setAccountOpen(false)} className="flex items-center gap-3 rounded-2xl px-3 py-3 text-sm text-ink hover:bg-white/60 dark:hover:bg-white/10 transition">
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-500/10 text-violet-600 dark:text-violet-400"><IdCard size={17} /></span>
                    <span className="flex-1 font-medium">RFID card</span>
                    <ChevronRight size={16} className="text-muted" />
                  </Link>
                  <div className="my-1 h-px bg-slate-200/70 dark:bg-white/10" />
                  <button
                    onClick={() => { setAccountOpen(false); void logout(); }}
                    className="flex w-full items-center gap-3 rounded-2xl px-3 py-3 text-sm text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 transition"
                  >
                    <span className="flex h-9 w-9 items-center justify-center rounded-xl bg-rose-500/10"><LogOut size={17} /></span>
                    <span className="flex-1 text-left font-medium">Sign out</span>
                  </button>
                </div>
              ) : (
                <div className="grid gap-2 p-2">
                  <Link href="/auth/signin" onClick={() => setAccountOpen(false)} className="btn-primary w-full justify-center">Sign in</Link>
                  <Link href="/auth/signup" onClick={() => setAccountOpen(false)} className="btn-secondary w-full justify-center">Create account</Link>
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 px-4 pb-2 safe-bottom pointer-events-none">
        <div className="mx-auto max-w-md pointer-events-auto rounded-[1.75rem] border glass-nav backdrop-blur-2xl">
          <div className="grid grid-cols-4 items-center gap-1 px-2 py-2">
            {items.map((item) => {
              const active = item.match(pathname);
              const Icon = item.icon;
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[11px] font-medium transition-all duration-200 ${
                    active
                      ? "text-brand bg-white/80 dark:bg-white/10 shadow-[0_4px_14px_rgba(37,99,235,0.14)]"
                      : "text-slate-500 dark:text-slate-400 hover:text-ink hover:bg-white/60 dark:hover:bg-white/10"
                  }`}
                >
                  <Icon size={20} className={active ? "scale-105" : ""} />
                  <span>{item.label}</span>
                </Link>
              );
            })}
            <button
              type="button"
              onClick={() => setAccountOpen((v) => !v)}
              aria-label="Account menu"
              aria-expanded={accountOpen}
              className={`flex flex-col items-center justify-center gap-1 rounded-2xl py-2.5 text-[11px] font-medium transition-all duration-200 ${
                accountActive
                  ? "text-brand bg-white/80 dark:bg-white/10 shadow-[0_4px_14px_rgba(37,99,235,0.14)]"
                  : "text-slate-500 dark:text-slate-400 hover:text-ink hover:bg-white/60 dark:hover:bg-white/10"
              }`}
            >
              <span className="relative">
                <User size={20} className={accountActive ? "scale-105" : ""} />
                {user && <span className="absolute -top-0.5 -right-0.5 h-2 w-2 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900" />}
              </span>
              <span>{user ? "Account" : "Sign in"}</span>
            </button>
          </div>
        </div>
      </nav>
    </>
  );
}
