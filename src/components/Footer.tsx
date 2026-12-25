"use client";

import { usePathname } from "next/navigation";
import Link from "next/link";
import { Printer } from "lucide-react";
import { getPublicSettings, APP_NAME } from "@/lib/config";

export function Footer() {
  const pathname = usePathname();
  const settings = getPublicSettings();
  if (pathname.startsWith("/kiosk")) return null;
  return (
    <footer className="border-t border-white/50 dark:border-white/10 bg-white/35 dark:bg-slate-950/30 backdrop-blur-2xl pb-24 md:pb-0">
      <div className="container-page py-10 grid gap-8 md:grid-cols-3">
        <div>
          <div className="flex items-center gap-2.5 mb-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-gradient-to-b from-blue-400 to-blue-600 text-white shadow-soft ring-1 ring-white/30">
              <Printer size={16} />
            </div>
            <span className="font-semibold text-ink">{APP_NAME}</span>
          </div>
          <p className="text-sm text-muted leading-6 max-w-xs">
            Self-service document printing for university campuses. Upload a PDF, image, or Word doc, pay, and collect with an OTP.
          </p>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-ink mb-3">Product</h4>
          <div className="flex flex-col gap-2 text-sm text-muted">
            <Link href="/upload" className="hover:text-ink transition">Start printing</Link>
            <Link href="/dashboard" className="hover:text-ink transition">My orders</Link>
            <Link href="/#faq" className="hover:text-ink transition">FAQ</Link>
          </div>
        </div>
        <div>
          <h4 className="text-sm font-semibold text-ink mb-3">Support</h4>
          <p className="text-sm text-muted mb-2">Need help with a print job?</p>
          <a href={`mailto:${settings.supportEmail}`} className="text-sm text-brand hover:underline">
            {settings.supportEmail}
          </a>
          <p className="text-xs text-muted mt-4">Prototype pricing: NGN {settings.pricePerPage}/page (configurable).</p>
        </div>
      </div>
      <div className="border-t border-white/60">
        <div className="container-page py-4 flex flex-col sm:flex-row items-center justify-between gap-2 text-xs text-muted">
          <span>© {new Date().getFullYear()} {APP_NAME}. Built for campus printing.</span>
          <span>Secure OTP collection · Multi-format · Mobile-first</span>
        </div>
      </div>
    </footer>
  );
}
