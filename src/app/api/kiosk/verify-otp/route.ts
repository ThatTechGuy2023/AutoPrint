import { NextRequest, NextResponse } from "next/server";
import { redeemKioskOtp } from "@/lib/server/kioskOtp";

export async function POST(req: NextRequest) {
  // Existing machine-to-machine kiosk boundary. The browser uses the
  // session-scoped wrapper, which never needs this shared secret.
  const requiredKey = process.env.KIOSK_API_KEY;
  if (requiredKey) {
    const provided = req.headers.get("x-kiosk-key");
    if (provided !== requiredKey) return NextResponse.json({ error: "Unauthorized kiosk." }, { status: 401 });
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }

  const ip = req.headers.get("x-forwarded-for") || "local";
  const result = await redeemKioskOtp(body, ip);
  if (!result.ok) return NextResponse.json({ error: result.error }, { status: result.status });

  const job = result.job;
  return NextResponse.json({
    ok: true,
    job: {
      jobId: job.jobId,
      documentName: job.documentName,
      storagePath: job.storagePath ?? null,
      copies: job.copies,
      pageRangeMode: job.pageRangeMode,
      pageRangeStart: job.pageRangeStart,
      pageRangeEnd: job.pageRangeEnd,
      paperSize: job.paperSize,
      colourMode: job.colourMode,
      duplex: job.duplex,
      totalPrintedPages: job.totalPrintedPages,
      pageCount: job.pageCount,
      pricePerPage: job.pricePerPage,
      totalAmount: job.totalAmount,
      jobStatus: job.jobStatus,
      paymentStatus: job.paymentStatus,
      printPhase: job.printPhase,
      printerStatus: job.printerStatus,
      createdAt: job.createdAt,
    },
  });
}
