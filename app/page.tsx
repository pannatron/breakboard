"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { baht, currentMonth, pct, type Board, type BoardStats } from "@/lib/calc";
import { api, Empty, ErrorBox, HeatTag, RiskBadge, Stat, thaiDate, useRole } from "@/components/ui";

type Item = { board: Board; stats: BoardStats };
type Month = { totals: { revenue: number; pnl: number; sp: number; players: number; payouts: number; goods: number } };

const monthOf = ({ board }: Item) => new Date(Date.parse(board.created_at) + 7 * 3600000).toISOString().slice(0, 7);
const monthFormat = new Intl.DateTimeFormat("th-TH", { month: "long", year: "numeric", timeZone: "Asia/Bangkok" });
const monthLabel = (key: string) => monthFormat.format(new Date(key + "-01T00:00:00Z"));

export default function Dashboard() {
  const [items, setItems] = useState<Item[] | null>(null);
  const [month, setMonth] = useState<Month | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [cfg, setCfg] = useState<{ ai: string | null; db: string; auth: boolean } | null>(null);
  const [deleting, setDeleting] = useState<Item | null>(null);
  const { isAdmin } = useRole();

  const loadBoards = () => api<Item[]>("/api/boards").then(setItems).catch((e) => setError(e.message));
  useEffect(() => {
    loadBoards();
    api<Month>(`/api/reports?month=${currentMonth()}`).then(setMonth).catch(() => {});
    api<typeof cfg>("/api/config").then(setCfg).catch(() => {});
  }, []);

  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("");
  const [period, setPeriod] = useState("");
  const boards = (items || []).filter(i => isAdmin || i.board.status !== "draft");
  const months = [...new Set(boards.map(monthOf))].sort().reverse();
  const search = query.trim().toLowerCase();
  const filtered = boards.filter(i =>
    (!status || i.board.status === status) && (!period || monthOf(i) === period) &&
    i.board.name.toLowerCase().includes(search)
  );
  const open = filtered.filter(i => i.board.status === "open");
  const drafts = filtered.filter(i => i.board.status === "draft");
  const closed = new Map<string, Item[]>();
  for (const item of filtered) {
    if (item.board.status !== "closed") continue;
    const key = monthOf(item);
    if (!closed.has(key)) closed.set(key, []);
    closed.get(key)!.push(item);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold">กระดาน</h1>
          <p className="text-sm text-muted">เลือกกระดานเพื่อบันทึกการจุ่ม หรือสร้างกระดานใหม่จากโปสเตอร์</p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isAdmin && (
            <Link href="/boards/new?poster=1" className="btn-gold">
              🎨 ทำโปสเตอร์
            </Link>
          )}
          <Link href="/boards/new" className={isAdmin ? "btn-ghost" : "btn-gold"}>
            + สร้างกระดาน
          </Link>
        </div>
      </div>

      {cfg && (!cfg.auth || !cfg.ai || cfg.db === "pglite") && (
        <div className="card space-y-1 px-4 py-3 text-xs text-muted">
          {cfg.db === "pglite" && <div>• ตอนนี้ใช้ฐานข้อมูลในเครื่อง (PGlite ที่ .data/pglite) ขึ้น Vercel แล้วให้ต่อ Neon ผ่าน DATABASE_URL</div>}
          {!cfg.auth && <div>• ยังไม่ได้ตั้ง ADMIN_PASSWORD ใครเปิดลิงก์ก็เข้าได้ ต้องตั้งก่อน deploy</div>}
          {!cfg.ai && <div>• ยังไม่ได้ใส่ GEMINI_API_KEY ระบบจะอ่านรูปโปสเตอร์ไม่ได้ (โหมดตารางกับกรอกเองยังใช้ได้)</div>}
        </div>
      )}

      {month && (
        <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
          <Stat label="ยอดขายเดือนนี้" value={baht(month.totals.revenue)} sub={`${month.totals.sp} SP · ${month.totals.players} ผู้เล่น`} tone="gold" />
          <Stat label="จ่ายคืน (Buyback + ขายคืน)" value={baht(month.totals.payouts)} />
          <Stat label="มูลค่าการ์ดที่ออกไป" value={baht(month.totals.goods)} />
          <Stat label="กำไรเดือนนี้" value={baht(month.totals.pnl)} tone={month.totals.pnl >= 0 ? "good" : "bad"} />
        </div>
      )}

      <ErrorBox error={error} />
      {items && !items.length && (
        <Empty>
          ยังไม่มีกระดาน · <Link href="/boards/new" className="text-gold underline">สร้างกระดานแรก</Link> จากรูปโปสเตอร์ ตาราง หรือกรอกเอง
        </Empty>
      )}

      {boards.length > 0 && (
        <section className="space-y-3" aria-label="กรองรายการกระดาน">
          <div className="grid grid-cols-2 gap-2 md:grid-cols-[1fr_9rem_12rem_auto]">
            <input type="search" className="field col-span-2 min-w-0 md:col-span-1" aria-label="ค้นหาชื่อกระดาน"
              placeholder="ค้นหาชื่อกระดาน" value={query} onChange={e => setQuery(e.target.value)} />
            <select className="field min-w-0" aria-label="สถานะกระดาน" value={status} onChange={e => setStatus(e.target.value)}>
              <option value="">ทุกสถานะ</option>
              <option value="open">เปิดขาย</option>
              {isAdmin && <option value="draft">ร่าง</option>}
              <option value="closed">ปิดแล้ว</option>
            </select>
            <select className="field min-w-0" aria-label="เดือนที่สร้าง" value={period} onChange={e => setPeriod(e.target.value)}>
              <option value="">ทุกเดือนที่สร้าง</option>
              {months.map(key => <option key={key} value={key}>{monthLabel(key)}</option>)}
              {period && !months.includes(period) && <option value={period}>{monthLabel(period)}</option>}
            </select>
            <button className="btn-ghost col-span-2 md:col-span-1" disabled={!query && !status && !period}
              onClick={() => { setQuery(""); setStatus(""); setPeriod(""); }}>ล้างตัวกรอง</button>
          </div>
          <div role="status" className="text-sm text-muted">กระดาน · {filtered.length} / {boards.length}</div>
          {!filtered.length && <Empty>ไม่พบกระดานที่ตรงกับตัวกรอง</Empty>}
        </section>
      )}
      {open.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm text-good">เปิดขาย · {open.length}</h2>
          <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
            {open.map(i => <BoardCard key={i.board.id} item={i} onDelete={() => setDeleting(i)} />)}
          </div>
        </section>
      )}
      {isAdmin && drafts.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-medium text-muted">โปสเตอร์ที่เตรียมไว้ (ยังไม่เปิดขาย)</h2>
          <div className="grid gap-3 md:grid-cols-2 xl:grid-cols-3">
            {drafts.map((i) => (
              <DraftCard key={i.board.id} item={i} onDelete={() => setDeleting(i)} onLaunched={loadBoards} />
            ))}
          </div>
        </section>
      )}
      {closed.size > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm text-muted">ปิดแล้ว · {filtered.length - open.length - drafts.length}</h2>
          {[...closed.keys()].sort().reverse().map(key => {
            const group = closed.get(key)!;
            const expand = Boolean(search || period);
            return (
              <details key={key + String(expand)} open={expand} className="card">
                <summary className="cursor-pointer px-4 py-3 font-semibold text-gold">
                  {monthLabel(key)} <span className="float-right text-sm font-normal text-muted">{group.length} กระดาน</span>
                </summary>
                <div className="grid gap-3 p-3 pt-0 md:grid-cols-2 xl:grid-cols-3">
                  {group.map(i => <BoardCard key={i.board.id} item={i} onDelete={() => setDeleting(i)} />)}
                </div>
              </details>
            );
          })}
        </section>
      )}
      {deleting && (
        <DeleteBoard
          item={deleting}
          onClose={() => setDeleting(null)}
          onDone={() => {
            setDeleting(null);
            loadBoards();
            api<Month>(`/api/reports?month=${currentMonth()}`).then(setMonth).catch(() => {});
          }}
        />
      )}
    </div>
  );
}

/** Asks twice in one box: shows what will be lost, needs a tick, then the red button. */
function DeleteBoard({ item: { board, stats }, onClose, onDone }: { item: Item; onClose: () => void; onDone: () => void }) {
  const [sure, setSure] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const hasSales = stats.soldSp > 0;
  const remove = async () => {
    setBusy(true);
    setError(null);
    try {
      await api(`/api/boards/${board.id}`, { method: "DELETE" });
      onDone();
    } catch (e) {
      setError((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-black/70 p-4" onClick={onClose}>
      <div className="card w-full max-w-md space-y-4 p-5" onClick={(e) => e.stopPropagation()}>
        <h2 className="text-lg font-semibold text-hit">ลบกระดานนี้?</h2>
        <div className="rounded-xl border border-line bg-panel2 p-3">
          <div className="font-semibold">
            {board.name}
            <OwnerTag owner={board.owner} />
          </div>
          <div className="num mt-1 text-sm text-muted">
            ขายแล้ว {stats.soldSp}/{board.total_sp} SP · ค่าจุ่มรวม {baht(stats.revenue)}
          </div>
        </div>
        {hasSales ? (
          <p className="text-sm text-warn">
            กระดานนี้มีรายการจุ่มแล้ว ถ้าลบ รายการจุ่ม ยอดเครดิตลูกค้า และยอดชำระของกระดานนี้จะหายหมด ถ้าแค่จบกระดาน แนะนำกด "ปิดกระดาน" ในหน้าแก้ไขแทน ประวัติจะยังอยู่
          </p>
        ) : (
          <p className="text-sm text-muted">ยังไม่มีรายการจุ่ม ลบได้เลยโดยไม่กระทบยอดลูกค้า</p>
        )}
        <label className="flex items-center gap-3 text-sm">
          <input type="checkbox" className="h-5 w-5 accent-[var(--color-hit)]" checked={sure} onChange={(e) => setSure(e.target.checked)} />
          เข้าใจแล้ว ลบถาวร กู้คืนไม่ได้
        </label>
        <ErrorBox error={error} />
        <div className="flex justify-end gap-2">
          <button className="btn-ghost" onClick={onClose} disabled={busy}>
            ยกเลิก
          </button>
          <button className="btn-danger" onClick={remove} disabled={!sure || busy}>
            {busy ? "กำลังลบ…" : "ลบกระดาน"}
          </button>
        </div>
      </div>
    </div>
  );
}

function BoardCard({ item: { board, stats }, onDelete }: { item: Item; onDelete: () => void }) {
  const progress = stats.soldSp / board.total_sp;
  return (
    <div className="card group flex flex-col transition hover:border-gold/60">
    <Link href={`/boards/${board.id}`} className="block flex-1 p-4">
      <div className="flex items-start justify-between gap-2">
        <div>
          <div className="font-semibold">
            {board.name}
            <OwnerTag owner={board.owner} />
          </div>
          <div className="text-xs text-muted">
            {baht(board.price_per_sp)}/SP · เริ่ม {thaiDate(board.created_at, false)}
          </div>
        </div>
        {board.status === "open" ? <RiskBadge risk={stats.risk} /> : <span className="text-xs text-muted">ปิดแล้ว</span>}
      </div>
      <div className="mt-4 h-2 overflow-hidden rounded-full bg-panel2">
        <div className="h-full bg-gold" style={{ width: `${progress * 100}%` }} />
      </div>
      <div className="num mt-1 flex justify-between text-xs text-muted">
        <span>
          ขายแล้ว {stats.soldSp}/{board.total_sp} SP
        </span>
        <span>
          รางวัลเหลือ {stats.remainingPrizes.length} ใบ ({baht(stats.remainingPrizeValue)})
        </span>
      </div>
      <div className="num mt-3 grid grid-cols-2 gap-2 text-sm">
        <div>
          <div className="text-xs text-muted">กำไรตอนนี้</div>
          <div className={stats.pnl >= 0 ? "text-good" : "text-hit"}>{baht(stats.pnl)}</div>
        </div>
        <div>
          <div className="text-xs text-muted">คาดการณ์เมื่อขายหมด</div>
          <div className={stats.projectedPnl >= 0 ? "text-good" : "text-hit"}>
            {baht(stats.projectedPnl)} <span className="text-xs text-muted">({pct(stats.projectedMargin)})</span>
          </div>
        </div>
      </div>
      {board.status === "open" && (
        <div className="mt-2">
          <HeatTag heat={stats.heat} />
        </div>
      )}
    </Link>
      <div className="flex items-center gap-1 border-t border-line px-3 py-2 text-sm">
        <Link href={`/boards/${board.id}`} className="rounded-md px-2.5 py-1 font-semibold text-gold hover:bg-white/10">
          เปิด →
        </Link>
        <Link href={`/boards/${board.id}?edit=1`} className="rounded-md px-2.5 py-1 text-muted hover:bg-white/10 hover:text-white">
          ✎ แก้ไข
        </Link>
        <Link href={`/boards/${board.id}/report`} className="rounded-md px-2.5 py-1 text-muted hover:bg-white/10 hover:text-white">
          สรุป
        </Link>
        <button onClick={onDelete} className="ml-auto rounded-md px-2.5 py-1 text-muted hover:bg-hit/15 hover:text-hit">
          🗑 ลบ
        </button>
      </div>
    </div>
  );
}

/** A board still being prepared as a poster: edit the poster, or open it for sale. */
function DraftCard({ item: { board }, onDelete, onLaunched }: { item: Item; onDelete: () => void; onLaunched: () => void }) {
  const [busy, setBusy] = useState(false);
  const launch = async () => {
    if (!confirm(`เปิดขาย "${board.name}"?\nหลังเปิดขายจะคีย์การจุ่มได้ และเลขรางวัลจะเปลี่ยนทั้งกระดานไม่ได้เมื่อเริ่มขาย`)) return;
    setBusy(true);
    try {
      await api(`/api/boards/${board.id}`, { method: "PATCH", json: { status: "open" } });
      onLaunched();
    } catch (e) {
      alert((e as Error).message);
      setBusy(false);
    }
  };
  return (
    <div className="card flex flex-col border-dashed">
      <Link href={`/boards/${board.id}/poster`} className="block flex-1 p-4">
        <div className="flex items-start justify-between gap-2">
          <div className="font-semibold">
            {board.name}
            <OwnerTag owner={board.owner} />
          </div>
          <span className="rounded-full border border-gold/50 bg-gold/10 px-2 py-0.5 text-xs text-gold">ร่าง</span>
        </div>
        <div className="num mt-1 text-xs text-muted">
          {baht(board.price_per_sp)}/SP · {board.total_sp} SP · สร้าง {thaiDate(board.created_at, false)}
        </div>
      </Link>
      <div className="flex items-center gap-1 border-t border-line px-3 py-2 text-sm">
        <Link href={`/boards/${board.id}/poster`} className="rounded-md px-2.5 py-1 font-semibold text-gold hover:bg-white/10">
          🎨 แก้โปสเตอร์
        </Link>
        <button onClick={launch} disabled={busy} className="rounded-md px-2.5 py-1 text-good hover:bg-white/10">
          ▶ เปิดขาย
        </button>
        <button onClick={onDelete} className="ml-auto rounded-md px-2.5 py-1 text-muted hover:bg-hit/15 hover:text-hit">
          ลบ
        </button>
      </div>
    </div>
  );
}

/** Whose board it is, shown when the owner looks at a staff account's boards. */
function OwnerTag({ owner }: { owner?: string }) {
  const { isAdmin } = useRole();
  if (!isAdmin || !owner || owner === "admin") return null;
  return <span className="ml-2 rounded bg-sky-700/70 px-1.5 py-0.5 align-middle text-[10px] font-semibold text-white">{owner}</span>;
}
