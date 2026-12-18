"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { Home, Printer, ReceiptText, User } from "lucide-react";
import { useAuth } from "@/lib/auth/AuthContext";

const items = [
  { href: "/", label: "Home", icon: Home, match: (p: string) => p === "/" },
  { href: "/upload", label: "Print", icon: Printer, match: (p: string) => p.startsWith("/upload") || p.startsWith("/print") },
  { href: "/dashboard", label: "Orders", icon: ReceiptText, match: (p: string) => p.startsWith("/dashboard") },
];

export function BottomNav() {
  const pathname = usePathname();
  const { user } = useAuth();

  return (
    <nav className="md:hidden fixed bottom-0 inset-x-0 z-50 px-3 pb-2 safe-bottom pointer-events-none">
      <div className="mx-auto max-w-md pointer-events-auto rounded-2xl border border-white/70 bg-white/65 backdrop-blur-2xl shadow-[0_8px_30px_rgba(15,23,42,0.12)]">
        <div className="grid grid-cols-4 items-center gap-1 px-2 py-2">
          {items.map((item) => {
            const active = item.match(pathname);
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-[11px] font-medium transition-all duration-200 ${
                  active ? "text-brand bg-blue-50/80" : "text-slate-500 hover:text-ink hover:bg-white/70"
                }`}
              >
                <Icon size={20} className={active ? "scale-105" : ""} />
                <span>{item.label}</span>
              </Link>
            );
          })}
          <Link
            href={user ? "/dashboard" : "/auth/signin"}
            className={`flex flex-col items-center justify-center gap-1 rounded-xl py-2.5 text-[11px] font-medium transition-all duration-200 ${
              pathname.startsWith("/auth") ? "text-brand bg-blue-50/80" : "text-slate-500 hover:text-ink hover:bg-white/70"
            }`}
          >
            <User size={20} />
            <span>{user ? "Account" : "Sign in"}</span>
          </Link>
        </div>
      </div>
    </nav>
  );
}
