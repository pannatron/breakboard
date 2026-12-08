import { notFound } from "next/navigation";
import { readPlayerReportToken } from "@/lib/auth";
import { playerSummary } from "@/lib/data";
import { PlayerReport } from "@/components/player-report";

export const dynamic = "force-dynamic";

export default async function PublicPlayerReport({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = await readPlayerReportToken(token);
  if (!t) notFound();
  const data = await playerSummary(t.playerId, { month: t.month }).catch(() => null);
  if (!data) notFound();
  const label =
    t.month === "all"
      ? "ทั้งหมด"
      : new Date(`${t.month}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <div className="mx-auto max-w-4xl">
      {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
      <PlayerReport data={data as any} periodLabel={label} />
      <p className="mt-6 text-center text-xs text-muted">รายงานนี้สร้างจากระบบ Breakboard ของร้าน</p>
    </div>
  );
}
