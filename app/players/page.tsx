"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { baht } from "@/lib/calc";
import { api, Empty, thaiDate } from "@/components/ui";

type P = { id: number; name: string; contact: string | null; spent: number; sp: number; turns: number; last_at: string | null };

export default function PlayersPage() {
  const [rows, setRows] = useState<P[] | null>(null);
  const [q, setQ] = useState("");
  useEffect(() => {
    const t = setTimeout(() => api<P[]>(`/api/players${q ? `?q=${encodeURIComponent(q)}` : ""}`).then(setRows), 200);
    return () => clearTimeout(t);
  }, [q]);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <h1 className="text-2xl font-bold">ผู้เล่น</h1>
        <input className="field w-64" placeholder="ค้นหาชื่อ" value={q} onChange={(e) => setQ(e.target.value)} />
      </div>
      {rows && !rows.length ? (
        <Empty>ยังไม่มีผู้เล่น ผู้เล่นจะถูกเพิ่มอัตโนมัติตอนบันทึกการจุ่ม</Empty>
      ) : (
        <div className="card overflow-x-auto">
          <table className="data">
            <thead>
              <tr>
                <th>ชื่อ</th>
                <th>รอบ</th>
                <th>SP</th>
                <th>ยอดจ่ายรวม</th>
                <th>เล่นล่าสุด</th>
              </tr>
            </thead>
            <tbody>
              {rows?.map((p) => (
                <tr key={p.id}>
                  <td>
                    <Link href={`/players/${p.id}`} className="font-medium hover:text-gold">
                      {p.name}
                    </Link>
                  </td>
                  <td className="num">{p.turns}</td>
                  <td className="num">{p.sp}</td>
                  <td className="num">{baht(p.spent)}</td>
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
