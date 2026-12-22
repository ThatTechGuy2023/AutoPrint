import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { getCardSessionUserId, toBrowserKioskJob } from "@/lib/server/kiosk";
import { getJob } from "@/lib/server/jobsStore";
import { authorizeWalletJobForPrint, WalletAuthError } from "@/lib/server/walletAuth";

/**
 * Student-authorised wallet payment for a print job.
 * Accepts either a signed-in student token or a fresh, active RFID card kiosk
 * session. Reserves funds atomically on the server and queues the job for the
 * Pi agent. Client-supplied amounts are never trusted.
 */
export async function POST(req: NextRequest) {
  let body: { jobId?: unknown };
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: "Invalid JSON." }, { status: 400 });
  }
  const jobId = typeof body?.jobId === "string" ? body.jobId.trim() : "";
  if (!jobId) return NextResponse.json({ error: "Job ID is required." }, { status: 400 });

  const user = await getRequestUser(req);
  let userId = user?.uid ?? null;
  if (!userId) {
    // Card tap authorisation: the job owner must match the card's student id.
    const job = await getJob(jobId).catch(() => null);
    if (job) userId = getCardSessionUserId(req, job.userId);
  }
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const result = await authorizeWalletJobForPrint({
      userId,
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
