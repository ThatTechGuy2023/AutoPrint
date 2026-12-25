import Link from "next/link";
import {
  ArrowRight,
  Upload,
  CreditCard,
  KeyRound,
  Clock,
  ShieldCheck,
  Smartphone,
  ChevronDown,
  Printer,
  Sparkles,
} from "lucide-react";
import { getPublicSettings } from "@/lib/config";

const faqs = [
  {
    q: "What file formats are supported?",
    a: "AutoPrint supports PDF, image (PNG/JPG/WEBP), and Word (DOC/DOCX) files. PDF is recommended for the most reliable layout.",
  },
  {
    q: "How do I collect my document?",
    a: "After payment, you'll receive a one-time OTP. Enter the OTP at the AutoPrint kiosk to release your print job.",
  },
  {
    q: "How long is my OTP valid?",
    a: "OTPs expire after a configurable time window (30 minutes by default). If it expires, you'll need to create a new print job.",
  },
  {
    q: "Can I print in colour or double-sided?",
    a: "The first version supports A4 black-and-white printing. Double-sided printing appears only when the selected kiosk/printer supports it.",
  },
  {
    q: "Is my payment real?",
    a: "This prototype uses a simulated test payment flow. No real money is transferred. The payment layer is structured so a real Nigerian payment gateway can be integrated later.",
  },
];

export default function HomePage() {
  const settings = getPublicSettings();

  return (
    <div>
      {/* Hero */}
      <section className="container-page pt-10 pb-14 sm:pt-20 sm:pb-24">
        <div className="grid gap-10 lg:grid-cols-2 lg:items-center">
          <div className="animate-fade-up">
            <div className="inline-flex items-center gap-2 rounded-full border border-white/70 dark:border-white/10 bg-white/60 dark:bg-white/5 dark:bg-white/10 backdrop-blur px-3.5 py-1.5 text-xs font-medium text-brand mb-6 shadow-soft dark:border-white/10">
              <Sparkles size={13} className="text-brand" />
              Campus self-service printing
            </div>
            <h1 className="text-4xl sm:text-5xl lg:text-6xl font-semibold tracking-tight text-ink leading-[1.05] max-w-xl">
              Print your documents.
              <span className="block text-brand">Skip the queue.</span>
            </h1>
            <p className="mt-5 text-base sm:text-lg text-muted leading-7 max-w-lg">
              Scan the kiosk QR code, upload your PDF, pay, and collect your prints with a one-time code. No waiting, no back-and-forth.
            </p>
            <div className="mt-8 flex flex-col sm:flex-row gap-3">
              <Link href="/upload" className="btn-primary px-6 py-3.5 text-base w-full sm:w-auto">
                Start Printing <ArrowRight size={18} />
              </Link>
              <a href="#how-it-works" className="btn-secondary px-6 py-3.5 text-base w-full sm:w-auto">
                See how it works
              </a>
            </div>
            <div className="mt-8 grid grid-cols-1 sm:flex sm:flex-wrap gap-x-6 gap-y-3 text-sm text-muted">
              <span className="flex items-center gap-2"><ShieldCheck size={16} className="text-brand" /> Secure OTP pickup</span>
              <span className="flex items-center gap-2"><Clock size={16} className="text-brand" /> Ready in minutes</span>
              <span className="flex items-center gap-2"><Smartphone size={16} className="text-brand" /> Built for mobile</span>
            </div>
          </div>

          <div className="relative animate-fade-up stagger-2">
            <div className="absolute -inset-4 bg-gradient-to-br from-blue-200/40 via-white/0 to-indigo-200/40 rounded-[2rem] blur-2xl pointer-events-none" />
            <div className="card relative p-5 sm:p-8 max-w-lg mx-auto lg:ml-auto">
              <div className="flex items-center justify-between mb-6 gap-4">
                <div className="min-w-0">
                  <p className="text-sm text-muted">Print job</p>
                  <p className="text-lg font-semibold text-ink truncate">Lecture-Notes.pdf</p>
                </div>
                <div className="h-12 w-12 rounded-2xl bg-brand-light border border-blue-100/80 dark:border-white/10 flex items-center justify-center text-brand shrink-0">
                  <Printer size={20} />
                </div>
              </div>
              <div className="space-y-3 text-sm">
                <div className="flex justify-between py-2 border-b border-slate-200/70 dark:border-white/10">
                  <span className="text-muted">Pages</span><span className="font-medium text-ink">12 pages</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-200/70 dark:border-white/10">
                  <span className="text-muted">Copies</span><span className="font-medium text-ink">2 copies</span>
                </div>
                <div className="flex justify-between py-2 border-b border-slate-200/70 dark:border-white/10 gap-4">
                  <span className="text-muted">Mode</span><span className="font-medium text-ink text-right">A4 · B&W · Single-sided</span>
                </div>
                <div className="flex justify-between py-2">
                  <span className="text-muted">Total</span><span className="font-semibold text-ink">NGN {(24 * settings.pricePerPage).toLocaleString("en-NG")}</span>
                </div>
              </div>
              <div className="mt-6 rounded-2xl bg-white/70 dark:bg-white/5 border border-white/80 dark:border-white/10 p-4 flex items-center justify-between gap-4 backdrop-blur">
                <div>
                  <p className="text-xs text-muted uppercase tracking-wide">Collection code</p>
                  <p className="text-2xl font-semibold tracking-[0.2em] text-ink mt-1">482913</p>
                </div>
                <div className="text-xs font-medium text-green-700 bg-green-50 border border-green-100 px-2.5 py-1 rounded-full">
                  Ready
                </div>
              </div>
            </div>
            <p className="text-xs text-muted text-center mt-3">Example preview — actual pricing is shown before payment.</p>
          </div>
        </div>
      </section>

      {/* How it works */}
      <section id="how-it-works" className="container-page pb-10 sm:pb-16">
        <div className="surface-soft p-6 sm:p-10">
          <div className="max-w-2xl">
            <p className="text-sm font-semibold text-brand mb-2">How it works</p>
            <h2 className="text-3xl font-semibold tracking-tight text-ink">Three steps to your printed document.</h2>
            <p className="mt-3 text-muted leading-7">Designed for the campus rush. Start on your phone, finish at the kiosk.</p>
          </div>
          <div className="mt-8 grid gap-4 md:grid-cols-3">
            {[
              { icon: Upload, title: "1. Upload your document", desc: "Select a file from your phone or laptop. We’ll show a preview and page count before you pay." },
              { icon: CreditCard, title: "2. Pay securely", desc: "Review your print settings and total cost. Complete the test payment to confirm your job." },
              { icon: KeyRound, title: "3. Collect using your OTP", desc: "Get a one-time code and enter it at the AutoPrint kiosk. Your document prints when you’re there." },
            ].map((s) => (
              <div key={s.title} className="rounded-2xl border border-white/70 dark:border-white/10 bg-white/60 dark:bg-white/5 p-5 sm:p-6 backdrop-blur">
                <div className="h-11 w-11 rounded-xl bg-white border border-blue-100/80 dark:border-white/10 flex items-center justify-center text-brand mb-4 shadow-soft">
                  <s.icon size={20} />
                </div>
                <h3 className="text-base font-semibold text-ink mb-2">{s.title}</h3>
                <p className="text-sm text-muted leading-6">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Benefits */}
      <section className="container-page py-10 sm:py-16">
        <div className="grid gap-8 lg:grid-cols-2 lg:items-start">
          <div>
            <p className="text-sm font-semibold text-brand mb-2">Why AutoPrint</p>
            <h2 className="text-3xl font-semibold tracking-tight text-ink">Built for busy students.</h2>
            <p className="mt-3 text-muted leading-7 max-w-lg">
              No more emailing files to a shop or waiting in line. AutoPrint gives you a clear, self-service flow from upload to pickup.
            </p>
          </div>
          <div className="grid gap-4 sm:grid-cols-2">
            {[
              { title: "Clear pricing", desc: `See the total before you pay. Prototype price: NGN ${settings.pricePerPage} per page.` },
              { title: "Private pickup", desc: "Your one-time OTP links the job to you at the kiosk." },
              { title: "Mobile-first", desc: "Works smoothly on the phone you scanned the QR code with." },
              { title: "Job tracking", desc: "See your order status and history from your dashboard." },
            ].map((b) => (
              <div key={b.title} className="card p-5">
                <h3 className="font-semibold text-ink mb-1.5">{b.title}</h3>
                <p className="text-sm text-muted leading-6">{b.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* FAQ */}
      <section id="faq" className="container-page pb-10 sm:pb-16">
        <div className="surface-soft p-6 sm:p-10">
          <div className="max-w-2xl mb-8">
            <p className="text-sm font-semibold text-brand mb-2">FAQ</p>
            <h2 className="text-3xl font-semibold tracking-tight text-ink">Common questions.</h2>
          </div>
          <div className="max-w-3xl divide-y divide-slate-200/70 dark:divide-white/10 rounded-2xl border border-white/70 dark:border-white/10 bg-white/55 dark:bg-white/5 backdrop-blur">
            {faqs.map((f) => (
              <details key={f.q} className="group px-5 py-4">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
                  <span>{f.q}</span>
                  <ChevronDown size={18} className="text-muted shrink-0 transition group-open:rotate-180" />
                </summary>
                <p className="mt-3 text-sm text-muted leading-6 pr-6">{f.a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* Support / CTA */}
      <section id="support" className="container-page pb-16 sm:pb-20">
        <div className="card p-6 sm:p-10 flex flex-col md:flex-row items-start md:items-center justify-between gap-6">
          <div>
            <h2 className="text-2xl font-semibold tracking-tight text-ink">Ready to print?</h2>
            <p className="mt-2 text-muted leading-7 max-w-xl">
              Upload your document and get a pickup code in a few steps. For help, contact{" "}
              <a href={`mailto:${settings.supportEmail}`} className="text-brand hover:underline">{settings.supportEmail}</a>.
            </p>
          </div>
          <Link href="/upload" className="btn-primary px-6 py-3.5 shrink-0 w-full md:w-auto">
            Start Printing <ArrowRight size={18} />
          </Link>
        </div>
      </section>
    </div>
  );
}
