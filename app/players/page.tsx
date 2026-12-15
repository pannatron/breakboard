"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { baht } from "@/lib/calc";
import { api, BalanceBadge, Empty, renamePlayerFlow, thaiDate, useRole } from "@/components/ui";

type P = { id: number; name: string; owner?: string; contact: string | null; spent: number; sp: number; turns: number; boards: number; net: number; owed: number; last_at: string | null };

export default function PlayersPage() {
  const [rows, setRows] = useState<P[] | null>(null);
  const { isAdmin } = useRole();
  const [q, setQ] = useState("");
  const [onlyOwed, setOnlyOwed] = useState(false);
  const [rev, setRev] = useState(0);
  useEffect(() => {
    const t = setTimeout(() => api<P[]>(`/api/players${q ? `?q=${encodeURIComponent(q)}` : ""}`).then(setRows), 200);
    return () => clearTimeout(t);
  }, [q, rev]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">ผู้เล่น</h1>
        <div className="flex items-center gap-3">
          <label className="flex items-center gap-1.5 text-sm text-muted">
            <input type="checkbox" checked={onlyOwed} onChange={(e) => setOnlyOwed(e.target.checked)} /> เฉพาะคนที่มียอดค้าง
          </label>
          <input className="field w-56" placeholder="ค้นหาชื่อ" value={q} onChange={(e) => setQ(e.target.value)} />
        </div>
      </div>
      {rows && !rows.length ? (
        <Empty>ยังไม่มีผู้เล่น ผู้เล่นจะถูกเพิ่มอัตโนมัติตอนบันทึกการจุ่ม</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>กระดาน</th>
                <th>SP</th>
                <th>ค่าจุ่มรวม</th>
                <th>กำไร/ขาดทุน</th>
                <th>สถานะยอด</th>
                <th>เล่นล่าสุด</th>
              </tr>
            </thead>
            <tbody>
              {rows?.filter((p) => !onlyOwed || p.owed !== 0).map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/players/${p.id}`} className="font-medium hover:text-gold">
                      {p.name}
                      {isAdmin && p.owner && p.owner !== "admin" && <span className="ml-1.5 rounded bg-sky-700/70 px-1.5 py-0.5 text-[10px] font-semibold text-white">{p.owner}</span>}
                    </Link>
                    <button
                      className="ml-2 text-xs text-muted hover:text-gold"
                      title="แก้ชื่อ"
                      onClick={async () => {
                        if (await renamePlayerFlow(p.id, p.name)) setRev((x) => x + 1);
                      }}
                    >
                      ✎
                    </button>
                  </td>
                  <td className="num">{p.boards}</td>
                  <td className="num">{p.sp}</td>
                  <td className="num">{baht(p.spent)}</td>
                  <td className={`num font-bold ${p.net >= 0 ? "text-good" : "text-hit"}`}>
                    {p.turns ? `${p.net >= 0 ? "+" : "−"}${baht(Math.abs(p.net))}` : "-"}
                  </td>
                  <td>
                    <BalanceBadge owed={p.owed} size="sm" />
                  </td>
                  <td className="text-xs text-muted">{thaiDate(p.last_at)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
