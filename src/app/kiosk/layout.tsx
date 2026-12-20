import type { Metadata, Viewport } from "next";

export const metadata: Metadata = {
  title: "AutoPrint Kiosk",
  description: "AutoPrint self-service printing kiosk.",
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#0A0A0A",
};

export default function KioskLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="kiosk-root min-h-[100dvh] bg-[#0A0A0A] text-white antialiased overflow-hidden">
      {children}
    </div>
  );
}
