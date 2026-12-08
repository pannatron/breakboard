import { q, q1, type Row } from "./db";
import {
  boardStats,
  drawEconomics,
  monthRange,
  priceFor,
  type Board,
  type Draw,
  type Prize,
  type Promo,
  type Resolution,
  type Turn,
} from "./calc";

export class AppError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

export async function audit(
  action: string,
  summary: string,
  opts: { boardId?: number | null; playerId?: number | null; detail?: unknown } = {}
) {
  await q(
    `INSERT INTO audit_logs(action, board_id, player_id, summary, detail) VALUES ($1,$2,$3,$4,$5::jsonb)`,
    [action, opts.boardId ?? null, opts.playerId ?? null, summary, JSON.stringify(opts.detail ?? null)]
  );
}

const iso = (v: unknown) => (v instanceof Date ? v.toISOString() : (v as string));
function normalize<T extends Row>(r: T): T {
  const out: Row = { ...r };
  for (const k of ["created_at", "closed_at", "at"]) if (k in out && out[k]) out[k] = iso(out[k]);
  return out as T;
}

/* ---------------- Boards ---------------- */

export type BoardInput = {
  name: string;
  price_per_sp: number;
  total_sp: number;
  buyback_amount: number;
  sellback_pct: number;
  base_card_cost: number;
  promos: Promo[];
  notes?: string | null;
  source?: unknown;
  prizes: { number: number | null; name: string; value: number; is_last_one: boolean }[];
};

export function validateBoardInput(b: BoardInput) {
  if (!b.name?.trim()) throw new AppError("กรุณาใส่ชื่อกระดาน");
  if (!(b.price_per_sp > 0)) throw new AppError("ราคาต่อ SP ต้องมากกว่า 0");
  if (!(b.total_sp > 0 && b.total_sp <= 2000)) throw new AppError("จำนวน SP ต้องอยู่ระหว่าง 1-2000");
  const lastOnes = b.prizes.filter((p) => p.is_last_one);
  if (lastOnes.length > 1) throw new AppError("รางวัล LAST ONE มีได้ใบเดียว");
  const seen = new Set<number>();
  for (const p of b.prizes) {
    if (!p.name?.trim()) throw new AppError("การ์ดรางวัลทุกใบต้องมีชื่อ");
    if (p.is_last_one) continue;
    if (p.number == null || !Number.isInteger(p.number)) throw new AppError(`การ์ด "${p.name}" ยังไม่มีเลขรางวัล`);
    if (p.number < 1 || p.number > b.total_sp) throw new AppError(`เลข ${p.number} อยู่นอกช่วง 1-${b.total_sp}`);
    if (seen.has(p.number)) throw new AppError(`เลขรางวัล ${p.number} ซ้ำกัน`);
    seen.add(p.number);
  }
}

export async function createBoard(b: BoardInput) {
  validateBoardInput(b);
  const row = await q1(
    `INSERT INTO boards(name, price_per_sp, total_sp, buyback_amount, sellback_pct, base_card_cost, promos, notes, source)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb) RETURNING id`,
    [
      b.name.trim(),
      Math.round(b.price_per_sp),
      Math.round(b.total_sp),
      Math.round(b.buyback_amount || 0),
      Math.round(b.sellback_pct || 0),
      Math.round(b.base_card_cost || 0),
      JSON.stringify(b.promos || []),
      b.notes || null,
      JSON.stringify(b.source ?? null),
    ]
  );
  const id = row!.id as number;
  let sort = 0;
  for (const p of b.prizes) {
    await q(`INSERT INTO prizes(board_id, number, name, value, is_last_one, sort) VALUES ($1,$2,$3,$4,$5,$6)`, [
      id,
      p.is_last_one ? null : p.number,
      p.name.trim(),
      Math.round(p.value || 0),
      p.is_last_one,
      sort++,
    ]);
  }
  await audit("board.create", `สร้างกระดาน "${b.name}" (${b.total_sp} SP, ${b.prizes.length} รางวัล)`, {
    boardId: id,
    detail: { ...b, source: undefined },
  });
  return id;
}

export async function updateBoardSettings(id: number, patch: Partial<BoardInput> & { status?: "open" | "closed" }) {
  const board = await q1(`SELECT * FROM boards WHERE id=$1`, [id]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  const fields: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown, cast = "") => {
    vals.push(v);
    fields.push(`${col}=$${vals.length}${cast}`);
  };
  if (patch.name != null) set("name", patch.name);
  if (patch.price_per_sp != null) set("price_per_sp", Math.round(patch.price_per_sp));
  if (patch.buyback_amount != null) set("buyback_amount", Math.round(patch.buyback_amount));
  if (patch.sellback_pct != null) set("sellback_pct", Math.round(patch.sellback_pct));
  if (patch.base_card_cost != null) set("base_card_cost", Math.round(patch.base_card_cost));
  if (patch.promos != null) set("promos", JSON.stringify(patch.promos), "::jsonb");
  if (patch.notes !== undefined) set("notes", patch.notes);
  if (patch.status) {
    set("status", patch.status);
    fields.push(patch.status === "closed" ? "closed_at=now()" : "closed_at=NULL");
  }
  if (!fields.length) return;
  vals.push(id);
  await q(`UPDATE boards SET ${fields.join(", ")} WHERE id=$${vals.length}`, vals);
  await audit(
    patch.status ? `board.${patch.status === "closed" ? "close" : "reopen"}` : "board.update",
    patch.status
      ? `${patch.status === "closed" ? "ปิด" : "เปิด"}กระดาน "${board.name}"`
      : `แก้ไขการตั้งค่ากระดาน "${board.name}"`,
    { boardId: id, detail: patch }
  );
}

export async function updatePrize(prizeId: number, patch: { name?: string; value?: number }) {
  const p = await q1(`SELECT * FROM prizes WHERE id=$1`, [prizeId]);
  if (!p) throw new AppError("ไม่พบรางวัล", 404);
  await q(`UPDATE prizes SET name=COALESCE($1,name), value=COALESCE($2,value) WHERE id=$3`, [
    patch.name ?? null,
    patch.value != null ? Math.round(patch.value) : null,
    prizeId,
  ]);
  await audit("prize.update", `แก้ไขรางวัล "${p.name}"${patch.value != null ? ` มูลค่า → ${patch.value}` : ""}`, {
    boardId: p.board_id,
    detail: { prizeId, before: { name: p.name, value: p.value }, patch },
  });
}

export async function loadBoard(id: number) {
  const board = await q1<Board>(`SELECT * FROM boards WHERE id=$1`, [id]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  const [prizes, draws, turns] = await Promise.all([
    q<Prize>(`SELECT * FROM prizes WHERE board_id=$1 ORDER BY is_last_one, sort, id`, [id]),
    q<Draw>(`SELECT * FROM draws WHERE board_id=$1 ORDER BY id`, [id]),
    q<Turn & { player_name: string }>(
      `SELECT t.*, p.name AS player_name FROM turns t JOIN players p ON p.id=t.player_id WHERE t.board_id=$1 ORDER BY t.id`,
      [id]
    ),
  ]);
  const b = normalize(board);
  const ds = draws.map(normalize);
  const ts = turns.map(normalize);
  return { board: b, prizes, draws: ds, turns: ts, stats: boardStats(b, prizes, ds, ts) };
}

export async function listBoards() {
  const boards = (await q<Board>(`SELECT * FROM boards ORDER BY status='open' DESC, id DESC`)).map(normalize);
  if (!boards.length) return [];
  const [prizes, draws, turns] = await Promise.all([
    q<Prize>(`SELECT * FROM prizes`),
    q<Draw>(`SELECT * FROM draws WHERE NOT voided`),
    q<Turn>(`SELECT * FROM turns WHERE NOT voided`),
  ]);
  return boards.map((b) => ({
    board: b,
    stats: boardStats(
      b,
      prizes.filter((p) => p.board_id === b.id),
      draws.filter((d) => d.board_id === b.id),
      turns.filter((t) => t.board_id === b.id)
    ),
  }));
}

/* ---------------- Players ---------------- */

export async function findOrCreatePlayer(input: { id?: number | null; name?: string | null; contact?: string | null }) {
  if (input.id) {
    const p = await q1(`SELECT * FROM players WHERE id=$1`, [input.id]);
    if (!p) throw new AppError("ไม่พบผู้เล่น", 404);
    return p;
  }
  const name = (input.name || "").trim();
  if (!name) throw new AppError("กรุณาใส่ชื่อผู้เล่น");
  const existing = await q1(`SELECT * FROM players WHERE lower(name)=lower($1)`, [name]);
  if (existing) return existing;
  const p = await q1(`INSERT INTO players(name, contact) VALUES ($1,$2) RETURNING *`, [name, input.contact || null]);
  await audit("player.create", `เพิ่มผู้เล่น "${name}"`, { playerId: p!.id });
  return p!;
}

/* ---------------- Turns / draws ---------------- */

export type TurnInput = {
  boardId: number;
  player: { id?: number | null; name?: string | null };
  draws: { slotNo: number; number: number; resolution: Resolution; sellbackPct?: number | null }[];
  chargedAmount?: number | null;
  note?: string | null;
  lastOne?: { resolution: Resolution; sellbackPct?: number | null } | null;
};

export async function createTurn(input: TurnInput) {
  const { board, prizes, draws } = await loadBoard(input.boardId);
  if (board.status !== "open") throw new AppError("กระดานนี้ปิดแล้ว");
  const live = draws.filter((d) => !d.voided && d.kind === "draw");
  const remaining = board.total_sp - live.length;
  const n = input.draws.length;
  if (!n) throw new AppError("ยังไม่มีรายการจุ่ม");
  if (n > remaining) throw new AppError(`กระดานเหลือแค่ ${remaining} SP`);

  const usedSlots = new Set(live.map((d) => d.slot_no));
  const usedNumbers = new Set(live.map((d) => d.number));
  const seenSlots = new Set<number>();
  const seenNumbers = new Set<number>();
  input.draws.forEach((d, i) => {
    const row = `แถวที่ ${i + 1}`;
    for (const [label, v] of [
      ["ใบที่", d.slotNo],
      ["เลข", d.number],
    ] as const) {
      if (!Number.isInteger(v) || v < 1 || v > board.total_sp)
        throw new AppError(`${row}: ${label} ต้องเป็นตัวเลข 1-${board.total_sp}`);
    }
    if (usedSlots.has(d.slotNo) || seenSlots.has(d.slotNo)) throw new AppError(`${row}: ใบที่ ${d.slotNo} ถูกเปิดไปแล้ว`);
    if (usedNumbers.has(d.number) || seenNumbers.has(d.number)) throw new AppError(`${row}: เลข ${d.number} ออกไปแล้ว`);
    seenSlots.add(d.slotNo);
    seenNumbers.add(d.number);
  });

  const player = await findOrCreatePlayer(input.player);
  const price = priceFor(n, board.price_per_sp, board.promos || []);
  const charged = input.chargedAmount != null && input.chargedAmount >= 0 ? Math.round(input.chargedAmount) : price.best;
  const turn = await q1(
    `INSERT INTO turns(board_id, player_id, sp_count, list_amount, charged_amount, promo_label, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [board.id, player.id, n, price.list, charged, price.label, input.note || null]
  );
  const turnId = turn!.id as number;

  try {
    for (const d of input.draws) {
      const prize = prizes.find((p) => !p.is_last_one && p.number === d.number) || null;
      const resolution: Resolution = prize
        ? d.resolution === "sellback"
          ? "sellback"
          : "keep"
        : d.resolution === "buyback"
          ? "buyback"
          : "keep";
      const pctUsed = prize && resolution === "sellback" ? (d.sellbackPct ?? board.sellback_pct) : null;
      const eco = drawEconomics(board, prize ? prize.value : null, resolution, pctUsed);
      await q(
        `INSERT INTO draws(board_id, turn_id, player_id, kind, slot_no, number, prize_id, resolution, sellback_pct, payout, goods_value)
         VALUES ($1,$2,$3,'draw',$4,$5,$6,$7,$8,$9,$10)`,
        [board.id, turnId, player.id, d.slotNo, d.number, prize?.id ?? null, resolution, pctUsed, eco.payout, eco.goods]
      );
    }
  } catch (e) {
    await q(`DELETE FROM turns WHERE id=$1`, [turnId]);
    throw new AppError("บันทึกไม่สำเร็จ (ใบที่หรือเลขซ้ำกับรายการที่เพิ่งบันทึก) ลองโหลดหน้าใหม่", 409);
  }

  // LAST ONE: whoever buys the final SP of the board.
  let lastOneAwarded = false;
  const lastOne = prizes.find((p) => p.is_last_one);
  if (lastOne && live.length + n === board.total_sp) {
    const already = draws.some((d) => !d.voided && d.prize_id === lastOne.id);
    if (!already) {
      const resolution: Resolution = input.lastOne?.resolution === "sellback" ? "sellback" : "keep";
      const pctUsed = resolution === "sellback" ? (input.lastOne?.sellbackPct ?? board.sellback_pct) : null;
      const eco = drawEconomics(board, lastOne.value, resolution, pctUsed);
      await q(
        `INSERT INTO draws(board_id, turn_id, player_id, kind, prize_id, resolution, sellback_pct, payout, goods_value)
         VALUES ($1,$2,$3,'last_one',$4,$5,$6,$7,$8)`,
        [board.id, turnId, player.id, lastOne.id, resolution, pctUsed, eco.payout, eco.goods]
      );
      lastOneAwarded = true;
    }
  }

  const hits = input.draws
    .map((d) => prizes.find((p) => !p.is_last_one && p.number === d.number))
    .filter(Boolean) as Prize[];
  await audit(
    "turn.create",
    `${player.name} จุ่ม ${n} SP ที่ "${board.name}" จ่าย ${charged.toLocaleString()} บาท` +
      (hits.length ? ` · โดน ${hits.map((h) => `#${h.number} ${h.name}`).join(", ")}` : " · ไม่โดนรางวัล") +
      (lastOneAwarded ? " · ได้ LAST ONE" : ""),
    { boardId: board.id, playerId: player.id, detail: { turnId, input, price, charged } }
  );
  return { turnId, playerId: player.id as number, lastOneAwarded };
}

export async function voidTurn(turnId: number, reason?: string) {
  const t = await q1(
    `SELECT t.*, p.name AS player_name, b.name AS board_name FROM turns t JOIN players p ON p.id=t.player_id JOIN boards b ON b.id=t.board_id WHERE t.id=$1`,
    [turnId]
  );
  if (!t) throw new AppError("ไม่พบรายการ", 404);
  if (t.voided) return;
  await q(`UPDATE draws SET voided=true WHERE turn_id=$1`, [turnId]);
  await q(`UPDATE turns SET voided=true WHERE id=$1`, [turnId]);
  await audit("turn.void", `ยกเลิกรายการของ ${t.player_name} (${t.sp_count} SP) ที่ "${t.board_name}"${reason ? ` เหตุผล: ${reason}` : ""}`, {
    boardId: t.board_id,
    playerId: t.player_id,
    detail: { turnId, reason },
  });
}

/** Change what the player chose to do with a card (e.g. decides to sell back later). */
export async function updateDrawResolution(drawId: number, resolution: Resolution, sellbackPct?: number | null) {
  const d = await q1(`SELECT * FROM draws WHERE id=$1`, [drawId]);
  if (!d) throw new AppError("ไม่พบรายการ", 404);
  if (d.voided) throw new AppError("รายการนี้ถูกยกเลิกแล้ว");
  const board = await q1<Board>(`SELECT * FROM boards WHERE id=$1`, [d.board_id]);
  const prize = d.prize_id ? await q1<Prize>(`SELECT * FROM prizes WHERE id=$1`, [d.prize_id]) : null;
  const res: Resolution = prize ? (resolution === "sellback" ? "sellback" : "keep") : resolution === "buyback" ? "buyback" : "keep";
  const pctUsed = prize && res === "sellback" ? (sellbackPct ?? board!.sellback_pct) : null;
  const eco = drawEconomics(board!, prize ? prize.value : null, res, pctUsed);
  await q(`UPDATE draws SET resolution=$1, sellback_pct=$2, payout=$3, goods_value=$4 WHERE id=$5`, [
    res,
    pctUsed,
    eco.payout,
    eco.goods,
    drawId,
  ]);
  const player = await q1(`SELECT name FROM players WHERE id=$1`, [d.player_id]);
  await audit(
    "draw.update",
    `${player?.name}: เปลี่ยน${prize ? `รางวัล "${prize.name}"` : ` เลข ${d.number}`} เป็น ${res}${pctUsed ? ` ${pctUsed}%` : ""} (จ่าย ${eco.payout.toLocaleString()} บาท)`,
    { boardId: d.board_id, playerId: d.player_id, detail: { drawId, before: d.resolution, after: res, pctUsed } }
  );
}

/* ---------------- Summaries & reports ---------------- */

export async function playerSummary(playerId: number, opts: { month?: string | null; boardId?: number | null } = {}) {
  const player = await q1(`SELECT * FROM players WHERE id=$1`, [playerId]);
  if (!player) throw new AppError("ไม่พบผู้เล่น", 404);
  const cond: string[] = ["t.player_id=$1", "NOT t.voided"];
  const params: unknown[] = [playerId];
  if (opts.month && opts.month !== "all") {
    const r = monthRange(opts.month);
    params.push(r.start, r.end);
    cond.push(`t.created_at >= $${params.length - 1} AND t.created_at < $${params.length}`);
  }
  if (opts.boardId) {
    params.push(opts.boardId);
    cond.push(`t.board_id=$${params.length}`);
  }
  const turns = (
    await q(
      `SELECT t.*, b.name AS board_name, b.price_per_sp FROM turns t JOIN boards b ON b.id=t.board_id WHERE ${cond.join(" AND ")} ORDER BY t.id`,
      params
    )
  ).map(normalize);
  const turnIds = turns.map((t) => t.id);
  const draws = turnIds.length
    ? (
        await q(
          `SELECT d.*, pr.name AS prize_name, pr.value AS prize_value, pr.is_last_one
           FROM draws d LEFT JOIN prizes pr ON pr.id=d.prize_id
           WHERE d.turn_id = ANY($1::int[]) AND NOT d.voided ORDER BY d.id`,
          [turnIds]
        )
      ).map(normalize)
    : [];
  const spent = turns.reduce((s, t) => s + t.charged_amount, 0);
  const sp = turns.reduce((s, t) => s + t.sp_count, 0);
  const cashBack = draws.reduce((s, d) => s + d.payout, 0);
  const goods = draws.reduce((s, d) => s + d.goods_value, 0);
  const hits = draws.filter((d) => d.prize_id != null);
  return {
    player: normalize(player),
    turns,
    draws,
    totals: {
      turns: turns.length,
      sp,
      spent,
      saved: turns.reduce((s, t) => s + (t.list_amount - t.charged_amount), 0),
      cashBack,
      goods,
      hits: hits.length,
      prizeValue: hits.reduce((s, d) => s + (d.prize_value || 0), 0),
      net: cashBack + goods - spent,
    },
  };
}

export async function listPlayers(search?: string) {
  const rows = await q(
    `SELECT p.*,
       COALESCE(SUM(t.charged_amount) FILTER (WHERE NOT t.voided),0)::int AS spent,
       COALESCE(SUM(t.sp_count) FILTER (WHERE NOT t.voided),0)::int AS sp,
       COUNT(t.id) FILTER (WHERE NOT t.voided)::int AS turns,
       MAX(t.created_at) AS last_at
     FROM players p LEFT JOIN turns t ON t.player_id=p.id
     ${search ? "WHERE p.name ILIKE $1" : ""}
     GROUP BY p.id ORDER BY MAX(t.created_at) DESC NULLS LAST, p.name`,
    search ? [`%${search}%`] : []
  );
  return rows.map((r) => ({ ...normalize(r), last_at: r.last_at ? iso(r.last_at) : null }));
}

export async function monthlyReport(month: string) {
  const r = monthRange(month);
  const turns = (
    await q(
      `SELECT t.*, p.name AS player_name, b.name AS board_name FROM turns t
       JOIN players p ON p.id=t.player_id JOIN boards b ON b.id=t.board_id
       WHERE NOT t.voided AND t.created_at >= $1 AND t.created_at < $2 ORDER BY t.id`,
      [r.start, r.end]
    )
  ).map(normalize);
  const draws = (
    await q(
      `SELECT d.*, pr.name AS prize_name, pr.value AS prize_value, pr.number AS prize_number, pr.is_last_one, p.name AS player_name, b.name AS board_name
       FROM draws d JOIN turns t ON t.id=d.turn_id LEFT JOIN prizes pr ON pr.id=d.prize_id
       JOIN players p ON p.id=d.player_id JOIN boards b ON b.id=d.board_id
       WHERE NOT d.voided AND t.created_at >= $1 AND t.created_at < $2 ORDER BY d.id`,
      [r.start, r.end]
    )
  ).map(normalize);

  const sum = (arr: Row[], k: string) => arr.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const revenue = sum(turns, "charged_amount");
  const listRevenue = sum(turns, "list_amount");
  const payouts = sum(draws, "payout");
  const goods = sum(draws, "goods_value");
  const hits = draws.filter((d) => d.prize_id != null);
  const misses = draws.filter((d) => d.prize_id == null);

  const byBoard = new Map<number, Row>();
  for (const t of turns) {
    const b = byBoard.get(t.board_id) || { board_id: t.board_id, board_name: t.board_name, sp: 0, revenue: 0, payouts: 0, goods: 0, hits: 0 };
    b.sp += t.sp_count;
    b.revenue += t.charged_amount;
    byBoard.set(t.board_id, b);
  }
  for (const d of draws) {
    const b = byBoard.get(d.board_id);
    if (!b) continue;
    b.payouts += d.payout;
    b.goods += d.goods_value;
    if (d.prize_id != null) b.hits++;
  }
  const byPlayer = new Map<number, Row>();
  for (const t of turns) {
    const p = byPlayer.get(t.player_id) || { player_id: t.player_id, player_name: t.player_name, sp: 0, spent: 0, cashBack: 0, goods: 0, hits: 0 };
    p.sp += t.sp_count;
    p.spent += t.charged_amount;
    byPlayer.set(t.player_id, p);
  }
  for (const d of draws) {
    const p = byPlayer.get(d.player_id);
    if (!p) continue;
    p.cashBack += d.payout;
    p.goods += d.goods_value;
    if (d.prize_id != null) p.hits++;
  }
  const days = new Map<string, Row>();
  for (const t of turns) {
    const day = new Date(new Date(t.created_at).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const x = days.get(day) || { day, sp: 0, revenue: 0 };
    x.sp += t.sp_count;
    x.revenue += t.charged_amount;
    days.set(day, x);
  }

  return {
    month,
    totals: {
      turns: turns.length,
      players: byPlayer.size,
      sp: sum(turns, "sp_count"),
      revenue,
      discounts: listRevenue - revenue,
      payouts,
      buybackPaid: misses.filter((d) => d.resolution === "buyback").reduce((s, d) => s + d.payout, 0),
      sellbackPaid: hits.filter((d) => d.resolution === "sellback").reduce((s, d) => s + d.payout, 0),
      goods,
      pnl: revenue - payouts - goods,
      hits: hits.length,
      missBuyback: misses.filter((d) => d.resolution === "buyback").length,
      missKeep: misses.filter((d) => d.resolution === "keep").length,
      hitSellback: hits.filter((d) => d.resolution === "sellback").length,
      hitKeep: hits.filter((d) => d.resolution === "keep").length,
    },
    boards: [...byBoard.values()].map((b): Row => ({ ...b, pnl: b.revenue - b.payouts - b.goods })),
    players: [...byPlayer.values()]
      .map((p): Row => ({ ...p, net: p.cashBack + p.goods - p.spent }))
      .sort((a, b) => b.spent - a.spent),
    hits,
    days: [...days.values()].sort((a, b) => a.day.localeCompare(b.day)),
    turns,
  };
}

export async function listLogs(opts: { boardId?: number; playerId?: number; limit?: number; before?: number }) {
  const cond: string[] = [];
  const params: unknown[] = [];
  if (opts.boardId) {
    params.push(opts.boardId);
    cond.push(`board_id=$${params.length}`);
  }
  if (opts.playerId) {
    params.push(opts.playerId);
    cond.push(`player_id=$${params.length}`);
  }
  if (opts.before) {
    params.push(opts.before);
    cond.push(`id<$${params.length}`);
  }
  params.push(Math.min(opts.limit || 100, 500));
  return (
    await q(
      `SELECT * FROM audit_logs ${cond.length ? `WHERE ${cond.join(" AND ")}` : ""} ORDER BY id DESC LIMIT $${params.length}`,
      params
    )
  ).map(normalize);
}
