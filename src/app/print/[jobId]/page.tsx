import { redirect } from "next/navigation";

export default async function PrintJobIndex({
  params,
}: {
  params: Promise<{ jobId: string }>;
}) {
  const { jobId } = await params;
  redirect(`/print/${jobId}/settings`);
}
