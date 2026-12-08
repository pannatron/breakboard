"use client";
import Link from "next/link";
import { Suspense, useEffect, useState } from "react";
import { useSearchParams } from "next/navigation";
import { api, Empty, thaiDate } from "@/components/ui";

type Log = { id: number; at: string; action: string; board_id: number | null; player_id: number | null; summary: string; detail: unknown };

const TONE: Record<string, string> = {
  "turn.create": "text-gold",
  "turn.void": "text-hit",
  "draw.update": "text-sky-400",
  "board.create": "text-good",
};

function Logs() {
  const sp = useSearchParams();
  const board = sp.get("board");
  const player = sp.get("player");
  const [rows, setRows] = useState<Log[]>([]);
  const [done, setDone] = useState(false);
  const [open, setOpen] = useState<number | null>(null);
  const base = `/api/logs?limit=100${board ? `&board=${board}` : ""}${player ? `&player=${player}` : ""}`;

  useEffect(() => {
    api<Log[]>(base).then((r) => {
      setRows(r);
      setDone(r.length < 100);
    });
  }, [base]);

  const more = async () => {
    const r = await api<Log[]>(`${base}&before=${rows[rows.length - 1].id}`);
    setRows([...rows, ...r]);
    setDone(r.length < 100);
  };

  return (
    <div className="space-y-4">
      <div className="flex items-end justify-between">
        <div>
          <h1 className="text-2xl font-bold">Log</h1>
          <p className="text-sm text-muted">ทุกการเปลี่ยนแปลงในระบบ: สร้างกระดาน บันทึกการจุ่ม ยกเลิก เปลี่ยน Buyback/ขายคืน แก้ราคา</p>
        </div>
        {(board || player) && (
          <Link href="/logs" className="btn-ghost">
            ดูทั้งหมด
          </Link>
        )}
      </div>
      {!rows.length ? (
        <Empty>ยังไม่มี log</Empty>
      ) : (
        <div className="card divide-y divide-line">
          {rows.map((l) => (
            <div key={l.id} className="px-4 py-2.5 text-sm">
              <div className="flex flex-wrap items-baseline gap-x-3">
                <span className="num w-32 shrink-0 text-xs text-muted">{thaiDate(l.at)}</span>
                <span className={`w-28 shrink-0 font-mono text-[11px] ${TONE[l.action] || "text-muted"}`}>{l.action}</span>
                <span className="flex-1">{l.summary}</span>
                <span className="flex gap-2 text-xs">
                  {l.board_id && (
                    <Link href={`/boards/${l.board_id}`} className="text-muted hover:text-gold">
                      กระดาน
                    </Link>
                  )}
                  {l.player_id && (
                    <Link href={`/players/${l.player_id}`} className="text-muted hover:text-gold">
                      ผู้เล่น
                    </Link>
                  )}
                  {l.detail != null && (
                    <button className="text-muted hover:text-white" onClick={() => setOpen(open === l.id ? null : l.id)}>
                      รายละเอียด
                    </button>
                  )}
                </span>
              </div>
              {open === l.id && (
                <pre className="mt-2 max-h-64 overflow-auto rounded-lg bg-panel2 p-2 text-[11px] text-muted">{JSON.stringify(l.detail, null, 2)}</pre>
              )}
            </div>
          ))}
        </div>
      )}
      {!done && rows.length > 0 && (
        <button className="btn-ghost" onClick={more}>
          โหลดเพิ่ม
        </button>
      )}
    </div>
  );
}

export default function LogsPage() {
  return (
    <Suspense>
      <Logs />
    </Suspense>
  );
}
