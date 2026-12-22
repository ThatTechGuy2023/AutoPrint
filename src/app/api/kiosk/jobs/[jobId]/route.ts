import { NextRequest, NextResponse } from "next/server";
import { getJob } from "@/lib/server/jobsStore";
import { isBrowserKioskSession, toBrowserKioskJob } from "@/lib/server/kiosk";

/**
 * Safe status read for the kiosk UI. Authorised either by the signed,
 * httpOnly browser session for this exact job, or by the existing kiosk key.
 */
export async function GET(req: NextRequest, ctx: { params: Promise<{ jobId: string }> }) {
  const { jobId } = await ctx.params;
  const job = await getJob(jobId);
  const sessionAuthorized = isBrowserKioskSession(req, jobId, job?.userId);
  const requiredKey = process.env.KIOSK_API_KEY;
  const keyAuthorized = requiredKey
    ? req.headers.get("x-kiosk-key") === requiredKey
    : process.env.NODE_ENV !== "production";

  if (!sessionAuthorized && !keyAuthorized) {
    return NextResponse.json({ error: "Unauthorized kiosk." }, { status: 401 });
  }
  if (!job) return NextResponse.json({ error: "Job not found." }, { status: 404 });

  return NextResponse.json({ ok: true, job: toBrowserKioskJob(job) }, {
    headers: { "Cache-Control": "no-store" },
  });
}
