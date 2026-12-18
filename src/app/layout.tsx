import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";
import { Providers } from "@/components/Providers";
import { Nav } from "@/components/Nav";
import { Footer } from "@/components/Footer";
import { BottomNav } from "@/components/BottomNav";
import { ServiceWorkerRegister } from "@/components/ServiceWorkerRegister";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter" });

export const metadata: Metadata = {
  title: "AutoPrint — Print your documents. Skip the queue.",
  description:
    "Upload documents, pay securely, and collect your prints at an AutoPrint kiosk with a one-time OTP.",
  appleWebApp: {
    capable: true,
    statusBarStyle: "default",
    title: "AutoPrint",
  },
  icons: {
    icon: [
      { url: "/favicon.png", type: "image/png" },
      { url: "/icon.svg", type: "image/svg+xml" },
    ],
    apple: [{ url: "/apple-touch-icon.png" }],
  },
};

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
  themeColor: "#F6F9FF",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={inter.variable}>
      <body>
        <Providers>
          <div className="app-bg min-h-screen flex flex-col">
            <Nav />
            <main className="flex-1 pb-28 md:pb-8 animate-fade-in">{children}</main>
            <Footer />
            <BottomNav />
          </div>
          <ServiceWorkerRegister />
        </Providers>
      </body>
    </html>
  );
}
