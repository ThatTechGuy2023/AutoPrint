import { NextRequest, NextResponse } from "next/server";
import { requireUser, type RequestUser } from "@/lib/serverAuth";
import { getOrCreateWallet, getWalletTransactions } from "@/lib/server/wallet";

export async function GET(req: NextRequest) {
  let user: RequestUser;
  try {
    user = await requireUser(req);
  } catch {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  try {
    const wallet = await getOrCreateWallet(user.uid);
    const transactions = await getWalletTransactions(user.uid);
    return NextResponse.json({ wallet, transactions }, { headers: { "Cache-Control": "no-store" } });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Could not load wallet.";
    return NextResponse.json({ error: message }, { status: 500 });
  }
}
