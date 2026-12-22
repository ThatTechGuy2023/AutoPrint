import { getJobsByUser } from "@/lib/server/jobsStore";
import { toBrowserKioskJob } from "@/lib/server/kiosk";
import { getOrCreateWallet } from "@/lib/server/wallet";
import { getCardsForUser } from "@/lib/server/rfid";

/** Data safe to show on the kiosk after an active RFID card identifies a student. */
export async function getCardSessionSummary(userId: string) {
  const [wallet, allJobs, cards] = await Promise.all([
    getOrCreateWallet(userId),
    getJobsByUser(userId),
    getCardsForUser(userId).catch(() => []),
  ]);

  const eligibleJobs = allJobs
    .filter((job) => {
      if (job.jobStatus === "awaiting_payment" && job.paymentStatus === "awaiting_payment") return true;
      if (job.paymentMethod === "wallet" && job.paymentStatus === "paid" && job.jobStatus === "queued") return true;
      return false;
    })
    .sort((a, b) => a.createdAt.localeCompare(b.createdAt))
    .map(toBrowserKioskJob);

  return {
    wallet: {
      balanceKobo: wallet.balanceKobo,
      reservedKobo: wallet.reservedKobo,
      availableKobo: wallet.availableKobo,
      currency: wallet.currency,
    },
    eligibleJobs,
    activeCard: cards.find((c) => c.status === "active") ?? null,
  };
}
