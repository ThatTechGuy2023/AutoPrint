import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { toBrowserKioskJob } from "@/lib/server/kiosk";
import { authorizeWalletJobForPrint, WalletAuthError } from "@/lib/server/walletAuth";

/**
 * Student-authorised wallet payment for a print job.
 * Reserves funds atomically on the server and queues the job for the Pi agent.
 * Client-supplied amounts are never trusted; price is recomputed server-side.
 */
export async function POST(req: NextRequest) {
  const user = await getRequestUser(req);
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  let body: { jobId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
  if (!jobId) return NextResponse.json({ error: "Job ID is required." }, { status: 400 });

  try {
    const result = await authorizeWalletJobForPrint({
      userId: user.uid,
      jobId,
      kioskId: process.env.KIOSK_ID || "kiosk-01",
    });
    return NextResponse.json(
      {
        ok: true,
        job: toBrowserKioskJob(result.job),
        amountKobo: result.amountKobo,
        walletTransactionId: result.transactionId,
      },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof WalletAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Could not authorise wallet payment." }, { status: 500 });
  }
}
