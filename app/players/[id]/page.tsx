"use client";
import Link from "next/link";
import { use, useEffect, useState } from "react";
import { PlayerReport } from "@/components/player-report";
import { api, ErrorBox, MonthPicker, renamePlayerFlow } from "@/components/ui";
import { useRouter } from "next/navigation";

const monthLabel = (m: string) =>
  m === "all" ? "ทั้งหมด" : new Date(`${m}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });

export default function PlayerPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [month, setMonth] = useState("all");
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const [data, setData] = useState<any>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState<string | null>(null);
  const router = useRouter();
  const [rev, setRev] = useState(0);

  useEffect(() => {
    setShare(null);
    api(`/api/players/${id}?month=${month}`).then(setData).catch((e) => setError(e.message));
  }, [id, month, rev]);

  return (
    <div className="mx-auto max-w-5xl space-y-4">
      <div className="no-print flex flex-wrap items-center justify-between gap-2">
        <Link href="/players" className="text-xs text-muted hover:text-white">
          ← ผู้เล่นทั้งหมด
        </Link>
        <div className="flex flex-wrap gap-2">
          <MonthPicker value={month} onChange={setMonth} allowAll />
          {data && (
            <button
              className="btn-ghost"
              onClick={async () => {
                const r = await renamePlayerFlow(Number(id), data.player.name);
                if (!r) return;
                if (r.merged) router.replace(`/players/${r.id}`);
                else setRev((x) => x + 1);
              }}
            >
              ✎ แก้ชื่อ
            </button>
          )}
          <button
            className="btn-ghost"
            onClick={async () => {
              const { url } = await api<{ url: string }>(`/api/share?player=${id}&month=${month}`);
              setShare(url);
              navigator.clipboard?.writeText(url).catch(() => {});
            }}
          >
            ลิงก์รายงานให้ผู้เล่น
          </button>
          <button className="btn-ghost" onClick={() => window.print()}>
            พิมพ์ / PDF
          </button>
        </div>
      </div>
      {share && (
        <div className="no-print rounded-lg border border-gold/40 bg-gold/10 px-3 py-2 text-xs">
          คัดลอกลิงก์แล้ว (ดูได้อย่างเดียว ไม่ต้องล็อกอิน): <span className="break-all text-gold">{share}</span>
        </div>
      )}
      <ErrorBox error={error} />
      {data && <PlayerReport data={data} periodLabel={monthLabel(month)} />}
    </div>
  );
}
