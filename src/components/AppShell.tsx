"use client";

import { usePathname } from "next/navigation";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";

export function AppShell({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const isKiosk = pathname?.startsWith("/kiosk");

  // The kiosk is a standalone full-screen surface with its own layout.
  if (isKiosk) return <>{children}</>;

  return (
    <div className="app-bg min-h-screen flex flex-col">
      <Nav />
      <main className="flex-1 pb-28 md:pb-8 animate-fade-in">{children}</main>
      <Footer />
      <BottomNav />
    </div>
  );
}
