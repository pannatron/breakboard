"use client";
import Link from "next/link";
import { use, useCallback, useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { baht, fmt, pct, resolutionLabel } from "@/lib/calc";
import { api, Badge, ErrorBox, HeatTag, RiskBadge, Stat, useRole } from "@/components/ui";
import { BoardSettings } from "@/components/board-settings";
import { EntryGrid } from "@/components/board/entry-grid";
import { LedgerPanel } from "@/components/board/ledger-panel";
import { NumbersReport } from "@/components/board/numbers-report";
import { AdvisorPanel } from "@/components/board/advisor-panel";
import type { BoardData } from "@/components/board/types";
import { PrizePhoto } from "@/components/board/photo-picker";
import { AddPrizeFromDb, AutoPhotos } from "@/components/board/card-db-dialogs";

export default function BoardPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const [data, setData] = useState<BoardData | null>(null);
  const [players, setPlayers] = useState<string[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [showSettings, setShowSettings] = useState(false);
  // "✎ แก้ไข" on the board list opens straight into the settings box.
  useEffect(() => {
    if (new URLSearchParams(window.location.search).get("edit") === "1") {
      setShowSettings(true);
      window.history.replaceState(null, "", window.location.pathname);
    }
  }, []);
  const [closing, setClosing] = useState(false);
  const [dbDialog, setDbDialog] = useState<"auto" | "add" | null>(null);
  const { isAdmin } = useRole();
  const router = useRouter();

  const load = useCallback(async () => {
    try {
      setData(await api<BoardData>(`/api/boards/${id}`));
    } catch (e) {
      setError((e as Error).message);
    }
  }, [id]);

  const loadPlayers = useCallback(() => {
    // This board's owner's customers (each staff account keeps its own list).
    api<{ name: string }[]>(`/api/players?board=${id}`)
      .then((ps) => setPlayers(ps.map((p) => p.name)))
      .catch(() => {});
  }, [id]);

  useEffect(() => {
    load();
    loadPlayers();
  }, [load, loadPlayers]);

  const live = useMemo(() => (data ? data.draws.filter((d) => !d.voided) : []), [data]);
  const playerByTurn = useMemo(() => new Map((data?.turns || []).map((t) => [t.id, t.player_name])), [data]);

  if (error) return <ErrorBox error={error} />;
  if (!data) return <div className="text-sm text-muted">กำลังโหลด...</div>;
  const { board, stats, prizes } = data;
  const owedTotal = data.ledger.players.filter((p) => p.owed > 0).reduce((s, p) => s + p.owed, 0);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <Link href="/" className="text-xs text-muted hover:text-white">
            ← กระดานทั้งหมด
          </Link>
          <h1 className="mt-1 flex flex-wrap items-center gap-2 text-2xl font-bold">
            {board.name}
            {board.status === "open" ? <RiskBadge risk={stats.risk} /> : board.status === "draft" ? <Badge tone="gold">ร่าง · ยังไม่เปิดขาย</Badge> : <Badge>ปิดแล้ว</Badge>}
          </h1>
          <div className="mt-1 flex flex-wrap items-center gap-2 text-sm text-muted">
            <span className="num">{baht(board.price_per_sp)}/SP</span>
            {(board.promos || []).map((p, i) => (
              <Badge key={i} tone="gold">
                {p.label || `${p.sp} SP`} {fmt(p.price)}
              </Badge>
            ))}
            {!!board.early_sp && !!board.early_price && (
              <Badge tone="gold">
                {board.early_sp} SP แรก {fmt(board.early_price)}/SP{board.early_sp - stats.soldSp > 0 ? ` · เหลือ ${board.early_sp - stats.soldSp}` : " · หมดแล้ว"}
              </Badge>
            )}
            <span>· Buyback {baht(board.buyback_amount)}</span>
            <span>· ขายคืนรางวัล {board.sellback_pct}%</span>
            {board.notes && <span>· {board.notes}</span>}
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {board.status === "draft" && (
            <button
              className="btn-gold"
              disabled={closing}
              onClick={async () => {
                if (!confirm(`เปิดขาย "${board.name}"?\nหลังเปิดขายจะคีย์การจุ่มได้`)) return;
                setClosing(true);
                try {
                  setData(await api<BoardData>(`/api/boards/${board.id}`, { method: "PATCH", json: { status: "open" } }));
                } catch (e) {
                  alert((e as Error).message);
                } finally {
                  setClosing(false);
                }
              }}
            >
              ▶ เปิดขายกระดานนี้
            </button>
          )}
          {board.status === "open" ? (
            <button
              className="btn-gold"
              disabled={closing}
              onClick={async () => {
                const left = stats.remainingSp;
                if (!confirm(`จบกระดาน "${board.name}" และดูสรุป?${left ? `\nยังเหลือ ${left} ซองที่ยังไม่เปิด` : ""}\nหลังปิดจะคีย์เพิ่มไม่ได้ (เปิดใหม่ได้ที่ ตั้งค่า)`)) return;
                setClosing(true);
                try {
                  await api(`/api/boards/${board.id}`, { method: "PATCH", json: { status: "closed" } });
                  router.push(`/boards/${board.id}/report`);
                } catch (e) {
                  alert((e as Error).message);
                  setClosing(false);
                }
              }}
            >
              จบกระดาน & สรุป
            </button>
          ) : null}
          <Link href={`/boards/${board.id}/report`} className={board.status === "open" ? "btn-ghost" : "btn-gold"}>
            {board.status === "open" ? "ดูสรุป" : "รายงานสรุปกระดาน"}
          </Link>
          {isAdmin && (
            <Link href={`/boards/${board.id}/poster`} className="btn-ghost">
              🎨 ทำกระดาน
            </Link>
          )}
          <Link href={`/logs?board=${board.id}`} className="btn-ghost">
            Log
          </Link>
          <button className="btn-ghost" onClick={() => setShowSettings(true)}>
            ตั้งค่า
          </button>
        </div>
      </div>

      <div className="grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-6">
        <Stat label="ขายแล้ว" value={`${stats.soldSp}/${board.total_sp} SP`} sub={`เหลือ ${stats.remainingSp} ซอง`} tone="gold" />
        <Stat label="ค่าจุ่มรวม" value={baht(stats.revenue)} sub={stats.discounts ? `ส่วนลดโปร ${baht(stats.discounts)}` : `เฉลี่ย ${baht(stats.avgPricePerSp)}/SP`} />
        <Stat label="ร้านคืนเงิน (Buyback/ขายคืน)" value={baht(stats.payouts)} sub={`Buyback ${stats.resolutionCounts.missBuyback} · ขายคืน ${stats.resolutionCounts.hitSellback}`} />
        <Stat
          label="ลูกค้าค้างจ่ายรวม"
          value={baht(owedTotal)}
          tone={owedTotal ? "gold" : undefined}
          sub={(() => {
            const back = data.ledger.players.filter((p) => p.owed < 0).reduce((s, p) => s - p.owed, 0);
            return back ? `ร้านต้องจ่ายคืน ${fmt(back)}` : `${data.ledger.players.filter((p) => p.owed > 0).length} คนยังไม่จ่าย`;
          })()}
        />
        <Stat label="กำไรตอนนี้" value={baht(stats.pnl)} tone={stats.pnl >= 0 ? "good" : "bad"} sub={`การ์ดรางวัลออกไป ${baht(stats.goodsOut)}`} />
        <Stat label="คาดการณ์เมื่อขายหมด" value={baht(stats.projectedPnl)} tone={stats.projectedPnl >= 0 ? "good" : "bad"} sub={`margin ${pct(stats.projectedMargin, 1)}`} />
      </div>

      <div className="grid gap-5 xl:grid-cols-[minmax(0,1.25fr)_minmax(0,1fr)]">
        <EntryGrid
          data={data}
          players={players}
          onSaved={(d) => {
            setData(d);
            loadPlayers();
          }}
          reload={async () => {
            loadPlayers();
            await load();
          }}
        />

        <div className="space-y-5">
          <LedgerPanel data={data} reload={load} />

          <section className="card p-4">
            <div className="mb-3 flex items-center justify-between">
              <h2 className="font-semibold">เลขรางวัลจากโปสเตอร์</h2>
              <span className="text-xs text-muted">
                เหลือ {stats.remainingPrizes.length}/{prizes.filter((p) => !p.is_last_one).length}
              </span>
            </div>
            <div className="mb-3 flex flex-wrap gap-2">
              {isAdmin && prizes.some((p) => !p.photo_id) && (
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setDbDialog("auto")}>
                  🔎 หารูปการ์ดอัตโนมัติ ({prizes.filter((p) => !p.photo_id).length})
                </button>
              )}
              {isAdmin && board.status === "open" && (
                <button type="button" className="btn-ghost px-2.5 py-1 text-xs" onClick={() => setDbDialog("add")}>
                  ＋ เพิ่มรางวัลจากฐานข้อมูลการ์ด
                </button>
              )}
            </div>
            <div className="grid grid-cols-1 gap-1.5 sm:grid-cols-2">
              {prizes.map((p) => {
                const d = live.find((x) => x.prize_id === p.id);
                return (
                  <div key={p.id} className={`flex items-center gap-3 rounded-xl border-2 px-2.5 py-2 transition ${d ? "border-line opacity-45" : p.is_last_one ? "border-gold bg-gold/10" : "border-[#e3293b]/70 bg-panel2 hover:border-[#e3293b]"}`}>
                    <PrizePhoto prizeId={p.id} prizeName={p.name} photoId={p.photo_id} onChanged={load} />
                    <div className={`num grid h-11 w-14 shrink-0 place-items-center rounded-lg border-2 text-center leading-none ${d ? "border-line bg-panel text-muted" : "border-[#e3293b] bg-white text-ink"}`}>
                      {p.is_last_one ? (
                        <span className="text-xs font-bold">LAST<br />ONE</span>
                      ) : (
                        <span className="font-[family-name:var(--font-display)] text-xl font-extrabold"><span className="mr-0.5 text-[11px] font-semibold">No.</span>{p.number}</span>
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className={`truncate text-sm ${d ? "line-through" : ""}`}>{p.name}</div>
                      <div className="num text-xs">
                        {p.value ? (
                          d ? <span className="text-muted">{fmt(p.value)} ฿</span> : <span className="starburst mt-0.5 text-xs">{fmt(p.value)}</span>
                        ) : (
                          <span className="text-warn">ยังไม่ใส่มูลค่า</span>
                        )}
                        {d && (
                          <span className="ml-2 text-hit">
                            {playerByTurn.get(d.turn_id)} · {resolutionLabel(true, d.resolution)}
                          </span>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          <AdvisorPanel board={board} stats={stats} />
        </div>
      </div>

      <NumbersReport data={data} />

      {showSettings && <BoardSettings data={data} onClose={() => setShowSettings(false)} onSaved={() => {}} reload={load} />}
      {dbDialog === "auto" && (
        <AutoPhotos
          prizes={prizes.filter((p) => !p.photo_id).map((p) => ({ id: p.id, name: p.name }))}
          onClose={() => setDbDialog(null)}
          onDone={load}
        />
      )}
      {dbDialog === "add" && (
        <AddPrizeFromDb
          boardId={board.id}
          totalSp={board.total_sp}
          usedNumbers={prizes.map((p) => p.number).filter((n): n is number => n != null)}
          onClose={() => setDbDialog(null)}
          onDone={() => {
            setDbDialog(null);
            load();
          }}
        />
      )}
    </div>
  );
}

function Metric({ label, value, sub, tone }: { label: string; value: React.ReactNode; sub?: React.ReactNode; tone?: "good" | "bad" }) {
  return (
    <div className="rounded-lg bg-panel2 px-3 py-2">
      <div className="text-xs text-muted">{label}</div>
      <div className={`font-semibold ${tone === "good" ? "text-good" : tone === "bad" ? "text-hit" : ""}`}>{value}</div>
      {sub && <div className="text-xs text-muted">{sub}</div>}
    </div>
  );
}
