import { NextRequest, NextResponse } from "next/server";
import { getRequestUser } from "@/lib/serverAuth";
import { getCardSessionUserId, toBrowserKioskJob } from "@/lib/server/kiosk";
import { getJob } from "@/lib/server/jobsStore";
import { cancelWalletAuthorization, WalletAuthError } from "@/lib/server/walletAuth";

/** Student cancels a wallet-queued job before the Pi agent claims it. */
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
    const job = await getJob(jobId).catch(() => null);
    if (job) userId = getCardSessionUserId(req, job.userId);
  }
  if (!userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const job = await cancelWalletAuthorization(jobId, userId, "cancelled_by_student");
    return NextResponse.json(
      { ok: true, job: job ? toBrowserKioskJob(job) : null },
      { headers: { "Cache-Control": "no-store" } }
    );
  } catch (err) {
    if (err instanceof WalletAuthError) {
      return NextResponse.json({ error: err.message }, { status: err.status });
    }
    return NextResponse.json({ error: "Could not cancel this job." }, { status: 500 });
  }
}
