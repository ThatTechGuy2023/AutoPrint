"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Printer, Menu, X, LogOut, LayoutDashboard } from "lucide-react";
import { useState } from "react";
import { useAuth } from "@/lib/auth/AuthContext";

export function Nav() {
  const { user, loading, logout, isDemo } = useAuth();
  const [open, setOpen] = useState(false);
  const pathname = usePathname();

  const close = () => setOpen(false);
  if (pathname.startsWith("/kiosk")) return null;

  return (
    <header className="sticky top-0 z-40 border-b border-white/50 bg-white/45 backdrop-blur-2xl supports-[backdrop-filter]:bg-white/40">
      <div className="absolute inset-x-0 top-0 h-px bg-white/80 pointer-events-none" />
      <div className="container-page flex h-16 items-center justify-between gap-4">
        <Link href="/" className="flex items-center gap-2.5 min-w-0" onClick={close}>
          <div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-gradient-to-b from-blue-500 to-blue-600 text-white shadow-[0_8px_18px_rgba(37,99,235,0.28)] ring-1 ring-white/40">
            <Printer size={18} />
          </div>
          <div className="flex items-center gap-2 min-w-0">
            <span className="text-lg font-semibold tracking-tight text-ink">AutoPrint</span>
            {isDemo && (
              <span className="hidden sm:inline-flex rounded-full bg-amber-50/90 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-amber-700 border border-amber-200/80">
                Demo
              </span>
            )}
          </div>
        </Link>

        <nav className="hidden md:flex items-center gap-1">
          <Link href="/#how-it-works" className="px-3 py-2 text-sm text-muted hover:text-ink transition rounded-xl hover:bg-white/60">How it works</Link>
          <Link href="/#faq" className="px-3 py-2 text-sm text-muted hover:text-ink transition rounded-xl hover:bg-white/60">FAQ</Link>
          {user && (
            <Link href="/dashboard" className={`px-3 py-2 text-sm transition rounded-xl hover:bg-white/60 ${pathname === "/dashboard" ? "text-ink font-medium bg-white/70 shadow-soft" : "text-muted hover:text-ink"}`}>
              My orders
            </Link>
          )}
        </nav>

        <div className="hidden md:flex items-center gap-3">
          {!loading && user ? (
            <>
              <span className="text-sm text-muted max-w-[180px] truncate">{user.fullName}</span>
              <button onClick={() => logout()} className="btn-ghost px-3 py-2">
                <LogOut size={16} /> Sign out
              </button>
              <Link href="/upload" className="btn-primary px-4 py-2.5">Start Printing</Link>
            </>
          ) : !loading ? (
            <>
              <Link href="/auth/signin" className="btn-ghost px-3 py-2">Sign in</Link>
              <Link href="/upload" className="btn-primary px-4 py-2.5">Start Printing</Link>
            </>
          ) : (
            <div className="h-9 w-24 rounded-xl bg-white/60 animate-pulse" />
          )}
        </div>

        <button className="md:hidden p-2.5 rounded-xl text-muted hover:text-ink hover:bg-white/70 transition" onClick={() => setOpen((v) => !v)} aria-label="Toggle menu">
          {open ? <X size={22} /> : <Menu size={22} />}
        </button>
      </div>

      {open && (
        <div className="md:hidden border-t border-white/60 bg-white/70 backdrop-blur-2xl animate-fade-in">
          <div className="container-page py-4 flex flex-col gap-1 safe-bottom">
            <Link href="/#how-it-works" onClick={close} className="px-3 py-3 text-sm text-muted hover:text-ink rounded-xl hover:bg-white/70">How it works</Link>
            <Link href="/#faq" onClick={close} className="px-3 py-3 text-sm text-muted hover:text-ink rounded-xl hover:bg-white/70">FAQ</Link>
            {user && (
              <Link href="/dashboard" onClick={close} className="px-3 py-3 text-sm text-muted hover:text-ink rounded-xl hover:bg-white/70 flex items-center gap-2">
                <LayoutDashboard size={16} /> My orders
              </Link>
            )}
            <div className="border-t border-slate-200/70 mt-2 pt-3 flex flex-col gap-2">
              {!loading && user ? (
                <>
                  <div className="px-3 py-1 text-sm text-muted">Signed in as <span className="text-ink font-medium">{user.fullName}</span></div>
                  <Link href="/upload" onClick={close} className="btn-primary w-full">Start Printing</Link>
                  <button onClick={() => { logout(); close(); }} className="btn-secondary w-full">Sign out</button>
                </>
              ) : (
                <>
                  <Link href="/auth/signin" onClick={close} className="btn-secondary w-full">Sign in</Link>
                  <Link href="/upload" onClick={close} className="btn-primary w-full">Start Printing</Link>
                </>
              )}
            </div>
            {isDemo && <p className="px-3 pt-2 text-xs text-amber-700">Demo mode: data is stored locally on this device.</p>}
          </div>
        </div>
      )}
    </header>
  );
}
