import { q, q1, type Row } from "./db";
import { scope } from "./scope";
import { currentShop } from "./shop";
import { shopInfo } from "./platform";
import {
  boardStats,
  isPendingDraw,
  drawEconomics,
  monthRange,
  perRow,
  prizeFallbackName,
  turnPrice,
  slotLabel,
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
  // Written in the background: the log is not worth a database round-trip on every save.
  // The entry goes in the log of whoever owns the board (or the player), and records who did it.
  scope()
    .then((s) =>
      q(
        `INSERT INTO audit_logs(action, board_id, player_id, summary, detail, owner, actor)
         VALUES ($1,$2,$3,$4,$5::jsonb, COALESCE((SELECT owner FROM boards WHERE id=$2),(SELECT owner FROM players WHERE id=$3),$6), $6)`,
        [action, opts.boardId ?? null, opts.playerId ?? null, summary, JSON.stringify(opts.detail ?? null), s.me]
      )
    )
    .catch((e) => console.error("audit log failed", e));
}

/* ---------------- Who may see what ---------------- */

/** Staff may only touch their own boards; the owner (admin) may touch every board. */
async function ownBoard(boardId: number) {
  const s = await scope();
  if (s.admin) return;
  const b = await q1<{ owner: string }>(`SELECT owner FROM boards WHERE id=$1`, [boardId]);
  if (!b || b.owner !== s.me) throw new AppError("ไม่พบกระดาน", 404);
}

/** Staff may only touch their own players. */
export const assertOwnPlayer = (playerId: number) => ownPlayer(playerId);
async function ownPlayer(playerId: number) {
  const s = await scope();
  if (s.admin) return;
  const p = await q1<{ owner: string }>(`SELECT owner FROM players WHERE id=$1`, [playerId]);
  if (!p || p.owner !== s.me) throw new AppError("ไม่พบผู้เล่น", 404);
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
  slots_per_row?: number;
  allow_repeat?: boolean;
  early_sp?: number;
  early_price?: number;
  early_stack?: boolean;
  buyback_amount: number;
  sellback_pct: number;
  base_card_cost: number;
  promos: Promo[];
  notes?: string | null;
  source?: unknown;
  /** "draft": a poster being prepared; it opens for sale later. */
  status?: "open" | "draft";
  prizes: { number: number | null; name: string; value: number; is_last_one: boolean; poster_number?: number | null; list_number?: number | null }[];
};

/**
 * A bundle (e.g. 3 SP DEAL 105,000) is the price of all its SP together. A price far below that,
 * like "PROMO 10 SP ONLY 33,900", is a per-SP price for the board's first SP: that belongs in the
 * opening promo, and as a bundle it would sell 10 SP for 33,900.
 */
export function validatePromos(promos: Promo[] | undefined, pricePerSp: number) {
  for (const p of promos || []) {
    if (!(p.sp > 1 && p.price > 0)) continue;
    if (pricePerSp > 0 && p.price < p.sp * pricePerSp * 0.5)
      throw new AppError(
        `โปร "${p.label || `${p.sp} SP`}" ราคา ${p.price.toLocaleString()} ถูกเกินไปสำหรับ ${p.sp} SP (ปกติ ${(p.sp * pricePerSp).toLocaleString()}) ` +
          `ถ้าเป็นราคาต่อ SP ของ ${p.sp} SP แรก ให้ใส่ในช่อง "โปรเปิดกระดาน" แทน`
      );
  }
}

export function validateBoardInput(b: BoardInput) {
  if (!b.name?.trim()) throw new AppError("กรุณาใส่ชื่อกระดาน");
  if (!(b.price_per_sp > 0)) throw new AppError("ราคาต่อ SP ต้องมากกว่า 0");
  validatePromos(b.promos, b.price_per_sp);
  if (!(b.total_sp > 0 && b.total_sp <= 2000)) throw new AppError("จำนวน SP ต้องอยู่ระหว่าง 1-2000");
  for (const p of b.prizes) {
    // The card's name is optional (the shop may only have its picture): it gets a plain name instead.
    if (!p.name?.trim()) p.name = prizeFallbackName(p.number, p.is_last_one);
    if (p.is_last_one) continue;
    if (p.number == null || !Number.isInteger(p.number)) throw new AppError(`การ์ด "${p.name}" ยังไม่มีเลขรางวัล`);
    if (p.number < 1 || p.number > b.total_sp) throw new AppError(`เลข ${p.number} อยู่นอกช่วง 1-${b.total_sp}`);
    // The same number on several cards is a prize group: whoever draws it gets all of them.
  }
}

/** The shop's plan limits how many boards can be on the go (drafts and open ones) at once. */
async function checkBoardLimit() {
  const info = await shopInfo(await currentShop());
  if (!info || !Number.isFinite(info.plan.boards)) return;
  const r = await q1<{ n: number }>(`SELECT count(*)::int AS n FROM boards WHERE status<>'closed'`);
  if ((r?.n ?? 0) >= info.plan.boards)
    throw new AppError(`แพ็กเกจ ${info.plan.name} เปิดกระดานที่ยังไม่ปิดได้ ${info.plan.boards} กระดาน ปิดกระดานเก่าก่อน หรืออัปเกรดแพ็กเกจ`, 403);
}

export async function createBoard(b: BoardInput) {
  validateBoardInput(b);
  await checkBoardLimit();
  const owner = (await scope()).me;
  const row = await q1(
    `INSERT INTO boards(name, price_per_sp, total_sp, buyback_amount, sellback_pct, base_card_cost, promos, notes, source, slots_per_row, status, owner, early_sp, early_price, early_stack)
     VALUES ($1,$2,$3,$4,$5,$6,$7::jsonb,$8,$9::jsonb,$10,$11,$12,$13,$14,$15) RETURNING id`,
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
      Math.max(1, Math.round(b.slots_per_row || 10)),
      b.status === "draft" ? "draft" : "open",
      owner,
      Math.max(0, Math.round(b.early_sp || 0)),
      Math.max(0, Math.round(b.early_price || 0)),
      !!b.early_stack,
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
  await audit("board.create", `${b.status === "draft" ? "สร้างโปสเตอร์ (กระดานร่าง)" : "สร้างกระดาน"} "${b.name}" (${b.total_sp} SP, ${b.prizes.length} รางวัล)`, {
    boardId: id,
    detail: { ...b, source: undefined },
  });
  return id;
}

export async function updateBoardSettings(id: number, patch: Partial<Omit<BoardInput, "status">> & { status?: "open" | "closed"; poster?: Record<string, unknown> | null }) {
  await ownBoard(id);
  const board = await q1(`SELECT * FROM boards WHERE id=$1`, [id]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  // Poster settings are saved on their own (often, while the shop tweaks the design): no audit entry.
  if (patch.poster !== undefined) {
    if (patch.poster !== null && (typeof patch.poster !== "object" || JSON.stringify(patch.poster).length > 20000)) throw new AppError("ข้อมูลโปสเตอร์ไม่ถูกต้อง");
    await q(`UPDATE boards SET poster=$1::jsonb WHERE id=$2`, [patch.poster === null ? null : JSON.stringify(patch.poster), id]);
    const { poster: _p, ...rest } = patch;
    if (!Object.keys(rest).length) return;
    patch = rest;
  }
  const fields: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown, cast = "") => {
    vals.push(v);
    fields.push(`${col}=$${vals.length}${cast}`);
  };
  if (patch.name != null) set("name", patch.name);
  if (patch.price_per_sp != null) set("price_per_sp", Math.round(patch.price_per_sp));
  if (patch.total_sp != null && Number(patch.total_sp) !== board.total_sp) {
    const total = Math.round(Number(patch.total_sp));
    if (!(total > 0 && total <= 2000)) throw new AppError("จำนวน SP ต้องอยู่ระหว่าง 1-2000");
    const used = await q1(
      `SELECT COUNT(*)::int AS sold, COALESCE(MAX(slot_no),0)::int AS max_slot, COALESCE(MAX(number),0)::int AS max_num
       FROM draws WHERE board_id=$1 AND NOT voided AND kind='draw'`,
      [id]
    );
    const maxPrize = await q1(`SELECT COALESCE(MAX(number),0)::int AS n FROM prizes WHERE board_id=$1`, [id]);
    const floor = Math.max(used!.sold, used!.max_slot, used!.max_num, maxPrize!.n);
    if (total < floor) throw new AppError(`ลด SP เหลือ ${total} ไม่ได้ เพราะมีซอง/เลข/รางวัลถึง ${floor} แล้ว`);
    set("total_sp", total);
  }
  if (patch.buyback_amount != null) set("buyback_amount", Math.round(patch.buyback_amount));
  if (patch.slots_per_row != null) set("slots_per_row", Math.max(1, Math.round(patch.slots_per_row)));
  if (patch.allow_repeat != null) set("allow_repeat", !!patch.allow_repeat);
  const earlyChanged =
    (patch.early_sp != null && Math.round(patch.early_sp) !== board.early_sp) ||
    (patch.early_price != null && Math.round(patch.early_price) !== board.early_price) ||
    (patch.early_stack != null && !!patch.early_stack !== board.early_stack);
  if (patch.early_sp != null) set("early_sp", Math.max(0, Math.round(patch.early_sp)));
  if (patch.early_price != null) set("early_price", Math.max(0, Math.round(patch.early_price)));
  if (patch.early_stack != null) set("early_stack", !!patch.early_stack);
  if (patch.sellback_pct != null) set("sellback_pct", Math.round(patch.sellback_pct));
  if (patch.base_card_cost != null) set("base_card_cost", Math.round(patch.base_card_cost));
  if (patch.promos != null || patch.price_per_sp != null)
    validatePromos(patch.promos ?? board.promos, patch.price_per_sp ?? board.price_per_sp);
  if (patch.promos != null) set("promos", JSON.stringify(patch.promos), "::jsonb");
  // A new price or deal changes what every round costs: re-price the board, keeping manual discounts.
  // Saving the price settings always re-prices, so a board priced wrong earlier is fixed by saving it again.
  const priceChanged = patch.price_per_sp != null || patch.promos != null;
  if (patch.notes !== undefined) set("notes", patch.notes);
  if (patch.status) {
    if (patch.status === "open" && board.status === "closed") await checkBoardLimit();
    set("status", patch.status);
    fields.push(patch.status === "closed" ? "closed_at=now()" : "closed_at=NULL");
  }
  if (!fields.length) return;
  vals.push(id);
  await q(`UPDATE boards SET ${fields.join(", ")} WHERE id=$${vals.length}`, vals);
  // The opening promo can be set on a board that is already running: re-price everyone on it.
  if (earlyChanged || priceChanged) await recomputeBoard(id);
  await audit(
    patch.status ? `board.${patch.status === "closed" ? "close" : board.status === "draft" ? "launch" : "reopen"}` : "board.update",
    patch.status
      ? `${patch.status === "closed" ? "ปิด" : board.status === "draft" ? "เปิดขาย" : "เปิด"}กระดาน "${board.name}"`
      : `แก้ไขการตั้งค่ากระดาน "${board.name}"`,
    { boardId: id, detail: patch }
  );
}

/** A prize's number can move only while nobody has drawn it, and only to a number nobody has drawn. */
async function checkPrizeNumber(boardId: number, number: number, _exceptPrizeId: number | null) {
  const board = await q1(`SELECT total_sp FROM boards WHERE id=$1`, [boardId]);
  if (!Number.isInteger(number) || number < 1 || number > board!.total_sp) throw new AppError(`เลขรางวัลต้องอยู่ระหว่าง 1-${board!.total_sp}`);
  // Another card with this number is fine: they become one prize group (won together).
  const drawn = await q1(`SELECT id FROM draws WHERE board_id=$1 AND number=$2 AND NOT voided`, [boardId, number]);
  if (drawn) throw new AppError(`เลข ${number} มีคนจับได้ไปแล้ว ตั้งเป็นเลขรางวัลไม่ได้`);
}

export async function addPrize(boardId: number, input: { number: number; name: string; value: number; photo_id?: number | null }) {
  if (!input.name?.trim()) input = { ...input, name: prizeFallbackName(Number(input.number), false) };
  await ownBoard(boardId);
  await checkPrizeNumber(boardId, Number(input.number), null);
  const sort = await q1(`SELECT COALESCE(MAX(sort),0)::int + 1 AS s FROM prizes WHERE board_id=$1`, [boardId]);
  const row = await q1<{ id: number }>(
    `INSERT INTO prizes(board_id, number, name, value, is_last_one, sort, photo_id) VALUES ($1,$2,$3,$4,false,$5,$6) RETURNING id`,
    [boardId, Number(input.number), input.name.trim(), Math.round(Number(input.value) || 0), sort!.s, input.photo_id ? Number(input.photo_id) : null]
  );
  await audit("prize.create", `เพิ่มรางวัลเลข ${input.number} "${input.name}"`, { boardId });
  return row!.id;
}

export async function deletePrize(prizeId: number) {
  const p = await q1(`SELECT * FROM prizes WHERE id=$1`, [prizeId]);
  if (!p) throw new AppError("ไม่พบรางวัล", 404);
  await ownBoard(p.board_id);
  const drawn = await q1(`SELECT id FROM draws WHERE prize_id=$1 AND NOT voided`, [prizeId]);
  if (drawn) throw new AppError(`รางวัล "${p.name}" มีคนได้ไปแล้ว ลบไม่ได้ (ยกเลิกรายการจุ่มนั้นก่อน)`);
  await q(`UPDATE draws SET prize_id=NULL WHERE prize_id=$1`, [prizeId]);
  await q(`DELETE FROM prizes WHERE id=$1`, [prizeId]);
  await audit("prize.delete", `ลบรางวัล${p.number ? `เลข ${p.number} ` : " "}"${p.name}"`, { boardId: p.board_id });
}

/** Deletes a board with its envelopes, turns, prizes and the payments recorded against it. */
export async function deleteBoard(id: number) {
  await ownBoard(id);
  const b = await q1(`SELECT * FROM boards WHERE id=$1`, [id]);
  if (!b) throw new AppError("ไม่พบกระดาน", 404);
  await q(`DELETE FROM payments WHERE board_id=$1`, [id]);
  await q(`DELETE FROM boards WHERE id=$1`, [id]);
  await audit("board.delete", `ลบกระดาน "${b.name}" (${b.total_sp} SP)`, { detail: { boardId: id, name: b.name } });
}

export async function updatePrize(prizeId: number, patch: { correctBuyback?: { id: number; player: number; payout: number; from: number; pct: number }; name?: string; value?: number; number?: number; photo_id?: number | null }) {
  const p = await q1(`SELECT * FROM prizes WHERE id=$1`, [prizeId]);
  if (!p) throw new AppError("ไม่พบรางวัล", 404);
  await ownBoard(p.board_id);
  const fix = patch.correctBuyback;
  if (fix) {
    if (!Number.isInteger(patch.number) || !patch.number || patch.number < 1 || patch.number === p.number ||
        p.number !== fix.from || p.name !== patch.name || p.value !== patch.value || p.is_last_one ||
        !Number.isInteger(fix.pct) || fix.pct < 0 || fix.pct > 100) throw new AppError("ข้อมูลรางวัลไม่ตรงกัน");
    const payout = Math.round(p.value * fix.pct / 100);
    // Replace one existing buyback and move its prize in the same statement.
    const result = await q1(
      `WITH eligible AS (
        SELECT d.id FROM draws d JOIN boards b ON b.id=d.board_id JOIN prizes p ON p.board_id=b.id
        WHERE p.id=$1 AND p.number=$2 AND p.value=$3 AND p.name=$4 AND b.status='open'
          AND b.sellback_pct=$5 AND b.total_sp >= $6 AND d.number=$6 AND d.id=$7
          AND d.player_id=$8 AND d.payout=$9 AND NOT d.voided AND d.kind='draw'
          AND d.prize_id IS NULL AND d.resolution='buyback'
          AND NOT EXISTS (SELECT 1 FROM prizes WHERE board_id=b.id AND number=$6)
          AND NOT EXISTS (SELECT 1 FROM draws WHERE board_id=b.id AND NOT voided
            AND (prize_id=p.id OR (number=$6 AND id<>d.id)))
        FOR UPDATE OF d,p
      ), moved AS (
        UPDATE prizes SET number=$6 WHERE id=$1 AND EXISTS (SELECT 1 FROM eligible) RETURNING id
      ) UPDATE draws SET prize_id=moved.id,resolution='sellback',sellback_pct=$5,payout=$10,goods_value=0
        FROM moved WHERE draws.id IN (SELECT id FROM eligible) RETURNING draws.id`,
      [prizeId, p.number, p.value, p.name, fix.pct, patch.number, fix.id, fix.player, fix.payout, payout]
    );
    if (!result) throw new AppError("ซองหรือรางวัลเปลี่ยนแล้ว หรือเลขซ้ำ กรุณาตรวจสอบอีกครั้ง", 409);
    await audit("prize.correct", `แก้ ${p.name} เลข ${p.number} → ${patch.number} จาก Buyback ${fix.payout} เป็นขายคืน ${payout}`,
      { boardId: p.board_id, playerId: fix.player, detail: { prizeId, fix, number: patch.number, payout } });
    return;
  }
  if (patch.photo_id !== undefined) {
    await q(`UPDATE prizes SET photo_id=$1 WHERE id=$2`, [patch.photo_id ? Number(patch.photo_id) : null, prizeId]);
    if (patch.name == null && patch.value == null && patch.number == null) return;
  }
  if (patch.number != null && !p.is_last_one && Number(patch.number) !== p.number) {
    const drawn = await q1(`SELECT id FROM draws WHERE prize_id=$1 AND NOT voided`, [prizeId]);
    if (drawn) throw new AppError(`รางวัล "${p.name}" มีคนได้ไปแล้ว เปลี่ยนเลขไม่ได้`);
    await checkPrizeNumber(p.board_id, Number(patch.number), prizeId);
    await q(`UPDATE prizes SET number=$1 WHERE id=$2`, [Number(patch.number), prizeId]);
  }
  // A name cleared to nothing goes back to the plain name ("รางวัลเลข 12").
  const newName = patch.name == null ? null : patch.name.trim() || prizeFallbackName(patch.number ?? p.number, p.is_last_one);
  await q(`UPDATE prizes SET name=COALESCE($1,name), value=COALESCE($2,value) WHERE id=$3`, [
    newName,
    patch.value != null ? Math.round(patch.value) : null,
    prizeId,
  ]);
  await audit("prize.update", `แก้ไขรางวัล "${p.name}"${patch.value != null ? ` มูลค่า → ${patch.value}` : ""}`, {
    boardId: p.board_id,
    detail: { prizeId, before: { name: p.name, value: p.value }, patch },
  });
}

export async function loadBoard(id: number) {
  await ownBoard(id);
  const [board, prizes, draws, turns] = await Promise.all([
    q1<Board>(`SELECT * FROM boards WHERE id=$1`, [id]),
    q<Prize>(`SELECT * FROM prizes WHERE board_id=$1 ORDER BY is_last_one, sort, id`, [id]),
    q<Draw>(`SELECT * FROM draws WHERE board_id=$1 ORDER BY id`, [id]),
    q<Turn & { player_name: string }>(
      `SELECT t.*, p.name AS player_name FROM turns t JOIN players p ON p.id=t.player_id WHERE t.board_id=$1 ORDER BY t.id`,
      [id]
    ),
  ]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  const b = normalize(board);
  const ds = draws.map(normalize);
  const ts = turns.map(normalize);
  return { board: b, prizes, draws: ds, turns: ts, stats: boardStats(b, prizes, ds, ts) };
}

export async function listBoards() {
  const { view } = await scope();
  const mine = view ? `WHERE owner=$1` : "";
  const args = view ? [view] : [];
  const inMine = view ? `AND board_id IN (SELECT id FROM boards WHERE owner=$1)` : "";
  const boards = (await q<Board>(`SELECT * FROM boards ${mine} ORDER BY status='open' DESC, id DESC`, args)).map(normalize);
  if (!boards.length) return [];
  const [prizes, draws, turns] = await Promise.all([
    q<Prize>(`SELECT * FROM prizes WHERE true ${inMine}`, args),
    q<Draw>(`SELECT * FROM draws WHERE NOT voided ${inMine}`, args),
    q<Turn>(`SELECT * FROM turns WHERE NOT voided ${inMine}`, args),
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

/** A player in `owner`'s list (the board's owner): by id, or by name (made when new). */
export async function findOrCreatePlayer(input: { id?: number | null; name?: string | null; contact?: string | null }, owner: string) {
  if (input.id) {
    const p = await q1(`SELECT * FROM players WHERE id=$1 AND owner=$2`, [input.id, owner]);
    if (!p) throw new AppError("ไม่พบผู้เล่น", 404);
    return p;
  }
  const name = (input.name || "").trim();
  if (!name) throw new AppError("กรุณาใส่ชื่อผู้เล่น");
  const existing = await q1(`SELECT * FROM players WHERE owner=$2 AND lower(name)=lower($1)`, [name, owner]);
  if (existing) return existing;
  const p = await q1(`INSERT INTO players(name, contact, owner) VALUES ($1,$2,$3) RETURNING *`, [name, input.contact || null, owner]);
  await audit("player.create", `เพิ่มผู้เล่น "${name}"`, { playerId: p!.id });
  return p!;
}

/* ---------------- Turns / draws ---------------- */

export type TurnInput = {
  boardId: number;
  player: { id?: number | null; name?: string | null };
  // slotNo/number null = bought now, envelope and number keyed in later (see fillDraw).
  draws: { blankMiss?: boolean; slotNo: number | null; number: number | null; resolution: Resolution; sellbackPct?: number | null }[];
  chargedAmount?: number | null;
  note?: string | null;
  lastOne?: { resolution: Resolution; sellbackPct?: number | null } | null;
};

/**
 * Fix a player's name. If the new name already belongs to another player (the typo made a
 * second customer), pass merge=true to move everything onto that player and drop the typo one.
 */
export async function renamePlayer(id: number, rawName: string, opts: { merge?: boolean } = {}) {
  const name = (rawName || "").trim().replace(/\s+/g, " ");
  if (!name) throw new AppError("ใส่ชื่อใหม่");
  await ownPlayer(id);
  const player = await q1<{ id: number; name: string; owner: string }>(`SELECT id, name, owner FROM players WHERE id=$1`, [id]);
  if (!player) throw new AppError("ไม่พบผู้เล่น", 404);
  if (player.name === name) return { id, name, merged: false };
  const other = await q1<{ id: number; name: string }>(`SELECT id, name FROM players WHERE owner=$3 AND lower(name)=lower($1) AND id<>$2`, [name, id, player.owner]);
  if (!other) {
    await q(`UPDATE players SET name=$1 WHERE id=$2`, [name, id]);
    await audit("player.rename", `แก้ชื่อ ${player.name} → ${name}`, { playerId: id, detail: { from: player.name, to: name } });
    return { id, name, merged: false };
  }
  if (!opts.merge) return { conflict: { id: other.id, name: other.name } };
  const boards = await q<{ board_id: number }>(`SELECT DISTINCT board_id FROM turns WHERE player_id=$1`, [id]);
  await q(`UPDATE turns SET player_id=$1 WHERE player_id=$2`, [other.id, id]);
  await q(`UPDATE draws SET player_id=$1 WHERE player_id=$2`, [other.id, id]);
  await q(`UPDATE payments SET player_id=$1 WHERE player_id=$2`, [other.id, id]);
  await q(`UPDATE audit_logs SET player_id=$1 WHERE player_id=$2`, [other.id, id]);
  await q(`UPDATE players SET contact=COALESCE(players.contact, p.contact), note=COALESCE(players.note, p.note) FROM players p WHERE players.id=$1 AND p.id=$2`, [other.id, id]);
  await q(`DELETE FROM players WHERE id=$1`, [id]);
  // Their rounds on a shared board now count together for the SP deals.
  for (const b of boards) await recomputeCharges(b.board_id, other.id);
  await audit("player.merge", `รวมชื่อ ${player.name} เข้ากับ ${other.name}`, { playerId: other.id, detail: { from: player.name, fromId: id } });
  return { id: other.id, name: other.name, merged: true };
}

/** The cards won with a number, in list order (several when the shop groups them: "HIT 2 ใบ"). */
export function prizesOf(prizes: Prize[], number: number | null | undefined): Prize[] {
  if (number == null) return [];
  return prizes.filter((p) => !p.is_last_one && p.number === number).sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id - b.id);
}

/** The draws row for another card of a prize group, with the same choice (keep / sell back) as the SP. */
function bonusRow(board: Board, turnId: number, playerId: number, number: number, p: Prize, resolution: Resolution, pctUsed: number | null): unknown[] {
  const res: Resolution = resolution === "sellback" ? "sellback" : "keep";
  const pct = res === "sellback" ? (pctUsed ?? board.sellback_pct) : null;
  const eco = drawEconomics(board, p.value, res, pct);
  return [board.id, turnId, playerId, "bonus", null, number, p.id, res, pct, eco.payout, eco.goods];
}

export async function createTurn(input: TurnInput) {
  const { board, prizes, draws } = await loadBoard(input.boardId);
  if (board.status === "draft") throw new AppError("กระดานนี้ยังเป็นร่าง กด \"เปิดขายกระดานนี้\" ก่อน");
  if (board.status !== "open") throw new AppError("กระดานนี้ปิดแล้ว");
  const live = draws.filter((d) => !d.voided && d.kind === "draw");
  const remaining = board.total_sp - live.length;
  const n = input.draws.length;
  if (!n) throw new AppError("ยังไม่มีรายการจุ่ม");
  // With refills the board can sell more than its envelope count.
  if (!board.allow_repeat && n > remaining) throw new AppError(`กระดานเหลือแค่ ${remaining} SP`);

  const per = perRow(board);
  const usedSlots = new Set(live.map((d) => d.slot_no));
  const usedNumbers = new Set(live.map((d) => d.number));
  const seenSlots = new Set<number>();
  const seenNumbers = new Set<number>();
  input.draws.forEach((d, i) => {
    if (d.slotNo == null && d.number == null) return; // No position or number to validate.
    const row = `รายการที่ ${i + 1}`;
    // A number can be recorded without an envelope position.
    for (const [label, v] of [
      ["ตำแหน่งซอง", d.slotNo],
      ["เลข", d.number],
    ] as const) {
      if (v == null) continue;
      if (v == null || !Number.isInteger(v) || v < 1 || v > board.total_sp)
        throw new AppError(`${row}: ${label} ต้องเป็นตัวเลข 1-${board.total_sp}`);
    }
    const slotNo = d.slotNo, number = d.number;
    if (!board.allow_repeat) {
      if (slotNo != null && (usedSlots.has(slotNo) || seenSlots.has(slotNo))) throw new AppError(`${row}: ${slotLabel(slotNo, per)} ถูกเปิดไปแล้ว`);
      if (number != null && (usedNumbers.has(number) || seenNumbers.has(number))) throw new AppError(`${row}: เลข ${number} ออกไปแล้ว`);
    }
    if (slotNo != null) seenSlots.add(slotNo);
    if (number != null) seenNumbers.add(number);
  });

  const player = await findOrCreatePlayer(input.player, board.owner || "admin");
  // Deals are counted on everything this player has drawn on this board (play now, settle later).
  const prevSp = live.filter((d) => d.player_id === player.id).length;
  // Opening promo: the board's first early_sp SP (in the order they were sold).
  const earlyN = Math.max(0, Math.min(n, (board.early_sp || 0) - live.length));
  const tp = turnPrice(board, prevSp, n, earlyN, live.slice(0, board.early_sp || 0).filter(d => d.player_id === player.id).length);
  const price = { list: n * board.price_per_sp, best: tp.best, label: tp.label };
  const charged = input.chargedAmount != null && input.chargedAmount >= 0 ? Math.round(input.chargedAmount) : price.best;
  const turn = await q1(
    `INSERT INTO turns(board_id, player_id, sp_count, list_amount, charged_amount, promo_label, note)
     VALUES ($1,$2,$3,$4,$5,$6,$7) RETURNING *`,
    [board.id, player.id, n, price.list, charged, price.label, input.note || null]
  );
  const turnId = turn!.id as number;

  try {
    // One INSERT for every envelope in this turn (one database round-trip instead of one per SP).
    // [board, turn, player, kind, slot, number, prize, resolution, sellback %, payout, goods]
    const rows: unknown[][] = input.draws.flatMap((d): unknown[][] => {
      if (d.slotNo == null && d.number == null && d.blankMiss !== true)
        return [[board.id, turnId, player.id, "draw", null, null, null, d.resolution === "buyback" ? "buyback" : "keep", null, 0, 0]];
      if (d.number == null) {
        // Envelope opened, number not recorded: counts as a miss (Buyback/keep). Key the number later if it won.
        const res: Resolution = d.resolution === "buyback" ? "buyback" : "keep";
        const eco = drawEconomics(board, null, res, null);
        return [[board.id, turnId, player.id, "draw", d.slotNo, null, null, res, null, eco.payout, eco.goods, d.slotNo == null]];
      }
      // A winning number may hold several cards (a prize group): the SP gets the first, and each
      // other card gets its own "bonus" row so the player can keep or sell back each one.
      const group = prizesOf(prizes, d.number);
      const prize = group[0] || null;
      const resolution: Resolution = prize
        ? d.resolution === "sellback"
          ? "sellback"
          : "keep"
        : d.resolution === "buyback"
          ? "buyback"
          : "keep";
      const pctUsed = prize && resolution === "sellback" ? (d.sellbackPct ?? board.sellback_pct) : null;
      const eco = drawEconomics(board, prize ? prize.value : null, resolution, pctUsed);
      const main = [board.id, turnId, player.id, "draw", d.slotNo, d.number, prize?.id ?? null, resolution, pctUsed, eco.payout, eco.goods];
      return [main, ...group.slice(1).map((p) => bonusRow(board, turnId, player.id, d.number!, p, resolution, pctUsed))];
    });
    // Only an explicitly completed, positionless miss has the extra flag.
    const values = rows
      .map((row, i) => {
        if (row.length === 11) row.push(false);
        return `(${row.map((_, k) => `$${i * 12 + k + 1}`).join(",")})`;
      })
      .join(",");
    await q(
      `INSERT INTO draws(board_id, turn_id, player_id, kind, slot_no, number, prize_id, resolution, sellback_pct, payout, goods_value, blank_miss) VALUES ${values}`,
      rows.flat()
    );
  } catch (e) {
    await q(`DELETE FROM turns WHERE id=$1`, [turnId]);
    throw new AppError("บันทึกไม่สำเร็จ (ซองหรือเลขซ้ำกับรายการที่เพิ่งบันทึก) ลองโหลดหน้าใหม่", 409);
  }

  // LAST ONE: whoever buys the final SP of the board gets every LAST ONE prize (a board may have several).
  let lastOneAwarded = false;
  if (live.length + n === board.total_sp) {
    for (const lastOne of prizes.filter((p) => p.is_last_one)) {
      const already = draws.some((d) => !d.voided && d.prize_id === lastOne.id);
      if (already) continue;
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

  const hits = input.draws.flatMap((d) => (d.number == null ? [] : prizesOf(prizes, d.number)));
  const pendingN = input.draws.filter((d) => d.number == null && d.slotNo == null && d.blankMiss !== true).length;
  await audit(
    "turn.create",
    `${player.name} ${pendingN === n ? "ซื้อ" : "จุ่ม"} ${n} SP ที่ "${board.name}" จ่าย ${charged.toLocaleString()} บาท` +
      (pendingN === n ? " · รอคีย์เลข" : hits.length ? ` · โดน ${hits.map((h) => `#${h.number} ${h.name}`).join(", ")}` : " · ไม่โดนรางวัล") +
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
  await ownBoard(t.board_id);
  if (t.voided) return;
  await q(`UPDATE draws SET voided=true WHERE turn_id=$1`, [turnId]);
  await q(`UPDATE turns SET voided=true WHERE id=$1`, [turnId]);
  // Board no longer full: the LAST ONE award no longer stands.
  const b = await q1(`SELECT total_sp FROM boards WHERE id=$1`, [t.board_id]);
  const sold = await q1(`SELECT COUNT(*)::int AS n FROM draws WHERE board_id=$1 AND kind='draw' AND NOT voided`, [t.board_id]);
  if (sold!.n < b!.total_sp) await q(`UPDATE draws SET voided=true WHERE board_id=$1 AND kind='last_one'`, [t.board_id]);
  // A cancelled round can move later SP into the opening promo, so re-price the whole board then.
  const eb = await q1(`SELECT early_sp FROM boards WHERE id=$1`, [t.board_id]);
  if (eb?.early_sp) await recomputeBoard(t.board_id);
  else await recomputeCharges(t.board_id, t.player_id);
  await audit("turn.void", `ยกเลิกรายการของ ${t.player_name} (${t.sp_count} SP) ที่ "${t.board_name}"${reason ? ` เหตุผล: ${reason}` : ""}`, {
    boardId: t.board_id,
    playerId: t.player_id,
    detail: { turnId, reason },
  });
}

/** Re-price a player's turns on a board in order, so deals stay counted on their running total. */
export async function recomputeCharges(boardId: number, playerId: number) {
  const board = await q1<Board>(`SELECT * FROM boards WHERE id=$1`, [boardId]);
  if (!board) return;
  const turns = await q(`SELECT * FROM turns WHERE board_id=$1 AND player_id=$2 AND NOT voided ORDER BY id`, [boardId, playerId]);
  const early = await earlyByTurn(board);
  let cum = 0, previousEarly = 0;
  for (const t of turns) {
    const tp = turnPrice(board, cum, t.sp_count, early.get(t.id) || 0, previousEarly);
    // A manual discount (ส่วนลดพิเศษ) stays on its turn when the deal price is recomputed.
    // A discount can only lower a round's price, never raise it, and never past zero.
    const discount = Math.min(tp.best, Math.max(0, t.discount || 0));
    const charged = tp.best - discount;
    if (charged !== t.charged_amount || tp.label !== t.promo_label || discount !== (t.discount || 0))
      await q(`UPDATE turns SET charged_amount=$1, promo_label=$2, discount=$3 WHERE id=$4`, [charged, tp.label, discount, t.id]);
    previousEarly += early.get(t.id) || 0;
    cum += t.sp_count;
  }
}

/** How many of each round's SP fall inside the board's opening promo (its first early_sp SP sold). */
async function earlyByTurn(board: Board) {
  const m = new Map<number, number>();
  if (!board.early_sp || !board.early_price) return m;
  const rows = await q<{ turn_id: number }>(
    `SELECT turn_id FROM draws WHERE board_id=$1 AND kind='draw' AND NOT voided ORDER BY id LIMIT $2`,
    [board.id, board.early_sp]
  );
  for (const r of rows) m.set(r.turn_id, (m.get(r.turn_id) || 0) + 1);
  return m;
}

/** Re-price every player on a board (after the opening promo changes, or a cancelled round shifts the order). */
export async function recomputeBoard(boardId: number) {
  const players = await q<{ player_id: number }>(`SELECT DISTINCT player_id FROM turns WHERE board_id=$1 AND NOT voided`, [boardId]);
  for (const p of players) await recomputeCharges(boardId, p.player_id);
}

/** Set a player's extra discount on a board (total, in baht). It is kept on their latest turn. */
export async function setDiscount(boardId: number, playerId: number, amount: number) {
  const value = Math.max(0, Math.round(Number(amount) || 0));
  await ownBoard(boardId);
  const board = await q1<Board>(`SELECT * FROM boards WHERE id=$1`, [boardId]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  const turns = await q(`SELECT * FROM turns WHERE board_id=$1 AND player_id=$2 AND NOT voided ORDER BY id`, [boardId, playerId]);
  if (!turns.length) throw new AppError("ผู้เล่นคนนี้ยังไม่ได้จุ่มกระดานนี้");
  const early = await earlyByTurn(board);
  const base = new Map<number, number>();
  let run = 0, previousEarly = 0;
  for (const t of turns) {
    base.set(t.id, turnPrice(board, run, t.sp_count, early.get(t.id) || 0, previousEarly).best);
    previousEarly += early.get(t.id) || 0;
    run += t.sp_count;
  }
  const full = [...base.values()].reduce((a, b) => a + b, 0);
  if (value > full) throw new AppError(`ส่วนลดเกินค่าจุ่ม (${full.toLocaleString()} บาท)`);
  const lastTurn = turns[turns.length - 1];
  // The latest turn must be able to absorb it; spread the rest backwards if needed.
  let left = value;
  const perTurn = new Map<number, number>();
  for (let i = turns.length - 1; i >= 0; i--) {
    const t = turns[i];
    const take = Math.min(left, base.get(t.id) || 0);
    perTurn.set(t.id, take);
    left -= take;
  }
  for (const t of turns) await q(`UPDATE turns SET discount=$1 WHERE id=$2`, [perTurn.get(t.id) || 0, t.id]);
  await recomputeCharges(boardId, playerId);
  const player = await q1(`SELECT name FROM players WHERE id=$1`, [playerId]);
  await audit("discount.set", `${player?.name}: ส่วนลดพิเศษ ${value.toLocaleString()} บาท ที่ "${board.name}"`, {
    boardId,
    playerId,
    detail: { amount: value, lastTurnId: lastTurn.id },
  });
}

/* ---------------- Credit: payments & balances ---------------- */

export async function addPayment(input: { playerId: number; boardId?: number | null; amount: number; method?: string | null; note?: string | null }) {
  const amount = Math.round(Number(input.amount));
  if (!amount) throw new AppError("ใส่จำนวนเงิน");
  await ownPlayer(input.playerId);
  if (input.boardId) await ownBoard(input.boardId);
  const player = await q1(`SELECT * FROM players WHERE id=$1`, [input.playerId]);
  if (!player) throw new AppError("ไม่พบผู้เล่น", 404);
  const row = await q1(`INSERT INTO payments(player_id, board_id, amount, method, note) VALUES ($1,$2,$3,$4,$5) RETURNING id`, [
    input.playerId,
    input.boardId ?? null,
    amount,
    input.method || null,
    input.note || null,
  ]);
  await audit(
    "payment.add",
    amount > 0 ? `${player.name} ชำระ ${amount.toLocaleString()} บาท` : `ร้านจ่ายให้ ${player.name} ${(-amount).toLocaleString()} บาท`,
    { boardId: input.boardId ?? null, playerId: input.playerId, detail: input }
  );
  return row!.id as number;
}

export async function voidPayment(id: number) {
  const p = await q1(`SELECT pm.*, pl.name FROM payments pm JOIN players pl ON pl.id=pm.player_id WHERE pm.id=$1`, [id]);
  if (!p) throw new AppError("ไม่พบรายการชำระ", 404);
  await ownPlayer(p.player_id);
  await q(`UPDATE payments SET voided=true WHERE id=$1`, [id]);
  await audit("payment.void", `ยกเลิกรายการชำระของ ${p.name} (${Number(p.amount).toLocaleString()} บาท)`, {
    boardId: p.board_id,
    playerId: p.player_id,
    detail: { id },
  });
}

/**
 * Per-player settlement on one board.
 * owed = charges − cash the shop pays back (buyback / sell-back) − payments already made.
 * owed > 0: player still has to pay; owed < 0: shop has to pay the player.
 */
export async function boardLedger(boardId: number) {
  await ownBoard(boardId);
  const board = await q1<Board>(`SELECT * FROM boards WHERE id=$1`, [boardId]);
  const per = perRow(board || { slots_per_row: 10 });
  const [players, draws, paymentRows] = await Promise.all([
    q(
    `SELECT p.id, p.name,
       COALESCE((SELECT SUM(sp_count) FROM turns t WHERE t.board_id=$1 AND t.player_id=p.id AND NOT t.voided),0)::int AS sp,
       COALESCE((SELECT SUM(charged_amount) FROM turns t WHERE t.board_id=$1 AND t.player_id=p.id AND NOT t.voided),0)::int AS charges,
       COALESCE((SELECT SUM(list_amount) FROM turns t WHERE t.board_id=$1 AND t.player_id=p.id AND NOT t.voided),0)::int AS list,
       COALESCE((SELECT SUM(discount) FROM turns t WHERE t.board_id=$1 AND t.player_id=p.id AND NOT t.voided),0)::int AS discount,
       COALESCE((SELECT SUM(payout) FROM draws d WHERE d.board_id=$1 AND d.player_id=p.id AND NOT d.voided),0)::int AS payouts,
       COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.board_id=$1 AND pm.player_id=p.id AND NOT pm.voided),0)::int AS paid
     FROM players p
     WHERE EXISTS (SELECT 1 FROM turns t WHERE t.board_id=$1 AND t.player_id=p.id AND NOT t.voided)
        OR EXISTS (SELECT 1 FROM payments pm WHERE pm.board_id=$1 AND pm.player_id=p.id AND NOT pm.voided)`,
    [boardId]
    ),
    q(
      `SELECT d.player_id, d.kind, d.slot_no, d.number, d.blank_miss, d.resolution, d.payout, d.sellback_pct, pr.name AS prize_name, pr.value AS prize_value
       FROM draws d LEFT JOIN prizes pr ON pr.id=d.prize_id WHERE d.board_id=$1 AND NOT d.voided ORDER BY d.id`,
      [boardId]
    ),
    q(`SELECT * FROM payments WHERE board_id=$1 AND NOT voided ORDER BY id DESC`, [boardId]),
  ]);
  const payments = paymentRows.map(normalize);
  // Where each player's discount came from: SP deals vs the opening promo (first SP of the board).
  const breakdown = new Map<number, { dealSaved: number; earlySaved: number; earlySp: number }>();
  if (board) {
    const [turnRows, early] = await Promise.all([
      q(`SELECT id, player_id, sp_count, list_amount FROM turns WHERE board_id=$1 AND NOT voided ORDER BY id`, [boardId]),
      earlyByTurn(board),
    ]);
    const openingCounts = new Map<number, number>();
    const run = new Map<number, number>();
    for (const t of turnRows) {
      const cum = run.get(t.player_id) || 0;
      const e = early.get(t.id) || 0;
      const prior = openingCounts.get(t.player_id) || 0;
      openingCounts.set(t.player_id, prior + e);
      const priced = turnPrice(board, cum, t.sp_count, e, prior);
      const base = priced.best;
      const dealOnly = turnPrice(board, cum, t.sp_count, 0).best;
      const x = breakdown.get(t.player_id) || { dealSaved: 0, earlySaved: 0, earlySp: 0 };
      if (!board.early_stack) {
        x.earlySp = priced.opening;
        const saved = priced.opening * (board.price_per_sp - (board.early_price || 0));
        x.dealSaved += t.list_amount - base - (saved - x.earlySaved);
        x.earlySaved = saved;
      } else {
        x.dealSaved += t.list_amount - dealOnly;
        x.earlySaved += dealOnly - base;
        if (base < dealOnly) x.earlySp += e;
      }
      breakdown.set(t.player_id, x);
      run.set(t.player_id, cum + t.sp_count);
    }
  }
  return {
    perRow: per,
    payments,
    players: players
      .map((p) => {
        const mine = draws.filter((d) => d.player_id === p.id && !isPendingDraw(d as Draw));
        const bd = breakdown.get(p.id) || { dealSaved: 0, earlySaved: 0, earlySp: 0 };
        return {
          ...p,
          ...bd,
          saved: p.list - p.charges - p.discount, // deal savings only; the manual discount is shown on its own
          owed: p.charges - p.payouts - p.paid,
          hits: mine.filter((d) => d.prize_name),
          keptCards: mine.filter((d) => !d.prize_name && d.resolution === "keep").length,
          buybacks: mine.filter((d) => d.resolution === "buyback").length,
          sellbacks: mine.filter((d) => d.resolution === "sellback").length,
          numbers: mine.filter((d) => d.kind === "draw" && d.number != null).map((d) => ({ slot: d.slot_no, number: d.number, prize: d.prize_name })),
        };
      })
      .sort((a, b) => b.owed - a.owed),
  };
}

/** Change what the player chose to do with a card (e.g. decides to sell back later). */
export async function updateDrawResolution(drawId: number, resolution: Resolution, sellbackPct?: number | null) {
  const d = await q1(`SELECT * FROM draws WHERE id=$1`, [drawId]);
  if (!d) throw new AppError("ไม่พบรายการ", 404);
  await ownBoard(d.board_id);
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
    `${player?.name}: เปลี่ยน${prize ? `รางวัล "${prize.name}"` : d.number != null ? ` เลข ${d.number}` : ` ${slotLabel(d.slot_no, perRow(board!))}`} เป็น ${res}${pctUsed ? ` ${pctUsed}%` : ""} (จ่าย ${eco.payout.toLocaleString()} บาท)`,
    { boardId: d.board_id, playerId: d.player_id, detail: { drawId, before: d.resolution, after: res, pctUsed } }
  );
}

/**
 * Key in the envelope and/or number for an SP that was saved without them
 * ("ซื้อก่อน คีย์เลขทีหลัง", or an envelope saved without its number).
 */
export async function fillDraw(drawId: number, input: { blankMiss?: boolean; slotNo?: number | null; number?: number | null; resolution?: Resolution | null }) {
  const d = await q1(`SELECT * FROM draws WHERE id=$1`, [drawId]);
  if (!d) throw new AppError("ไม่พบรายการ", 404);
  if (d.voided) throw new AppError("รายการนี้ถูกยกเลิกแล้ว");
  if (d.number != null) throw new AppError("ซองนี้คีย์เลขไปแล้ว");
  const { board, prizes, draws } = await loadBoard(d.board_id);
  const per = perRow(board);
  const slotNo = input.slotNo ?? (d.slot_no as number | null);
  const number = input.number ?? null;
  if (slotNo == null && number == null && input.blankMiss !== true) throw new AppError("ใส่ซองที่หรือเลขที่ได้");
  for (const [label, v] of [
    ["ตำแหน่งซอง", slotNo],
    ["เลข", number],
  ] as const) {
    if (v == null) continue;
    if (!Number.isInteger(v) || v! < 1 || v! > board.total_sp) throw new AppError(`${label} ต้องเป็นตัวเลข 1-${board.total_sp}`);
  }
  const live = draws.filter((x) => !x.voided && x.kind === "draw" && x.id !== drawId);
  if (!board.allow_repeat) {
    if (slotNo != null && live.some((x) => x.slot_no === slotNo)) throw new AppError(`${slotLabel(slotNo, per)} ถูกเปิดไปแล้ว`);
    if (number != null && live.some((x) => x.number === number)) throw new AppError(`เลข ${number} ออกไปแล้ว`);
  }
  if (number == null) {
    // Envelope only, no number: counts as a miss (Buyback/keep).
    const res: Resolution = (input.resolution ?? d.resolution) === "buyback" ? "buyback" : "keep";
    const eco = drawEconomics(board, null, res, null);
    const updated = await q1(`UPDATE draws SET slot_no=$1, resolution=$2, sellback_pct=NULL, payout=$3, goods_value=$4, blank_miss=$6
      WHERE id=$5 AND kind='draw' AND number IS NULL AND NOT voided AND NOT blank_miss RETURNING id`,
      [slotNo, res, eco.payout, eco.goods, drawId, slotNo == null]);
    if (!updated) throw new AppError("ซองนี้ถูกบันทึกแล้ว กรุณารีเฟรช", 409);
    const player = await q1(`SELECT name FROM players WHERE id=$1`, [d.player_id]);
    await audit("draw.fill", `${player?.name}: คีย์ ${slotLabel(slotNo, per)} (ยังไม่ใส่เลข) ที่ "${board.name}"`, {
      boardId: board.id,
      playerId: d.player_id,
      detail: { drawId, slotNo },
    });
    return { hit: null };
  }
  const group = prizesOf(prizes, number);
  const prize = group[0] || null;
  const wanted = input.resolution ?? d.resolution;
  const resolution: Resolution = prize ? "keep" : wanted === "buyback" ? "buyback" : "keep";
  const eco = drawEconomics(board, prize ? prize.value : null, resolution, null);
  try {
    await q(`UPDATE draws SET blank_miss=false, slot_no=$1, number=$2, prize_id=$3, resolution=$4, sellback_pct=NULL, payout=$5, goods_value=$6 WHERE id=$7`, [
      slotNo,
      number,
      prize?.id ?? null,
      resolution,
      eco.payout,
      eco.goods,
      drawId,
    ]);
  } catch {
    throw new AppError("ซองหรือเลขซ้ำกับรายการที่เพิ่งบันทึก ลองโหลดหน้าใหม่", 409);
  }
  // The other cards of a prize group, one row each (see createTurn).
  for (const p of group.slice(1)) {
    const r = bonusRow(board, d.turn_id, d.player_id, number, p, resolution, null);
    await q(
      `INSERT INTO draws(board_id, turn_id, player_id, kind, slot_no, number, prize_id, resolution, sellback_pct, payout, goods_value) VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11)`,
      r,
    );
  }
  const player = await q1(`SELECT name FROM players WHERE id=$1`, [d.player_id]);
  await audit(
    "draw.fill",
    `${player?.name}: คีย์ ${slotLabel(slotNo, per)} → เลข ${number}${prize ? ` · โดน ${group.map((p) => p.name).join(" + ")}` : " · ไม่โดนรางวัล"} ที่ "${board.name}"`,
    { boardId: board.id, playerId: d.player_id, detail: { drawId, slotNo, number } }
  );
  return { hit: prize ? { name: group.map((p) => p.name).join(" + "), value: group.reduce((s, p) => s + p.value, 0) } : null };
}

/* ---------------- Summaries & reports ---------------- */

export async function playerSummary(playerId: number, opts: { month?: string | null; boardId?: number | null } = {}) {
  await ownPlayer(playerId);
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
          `SELECT d.*, pr.name AS prize_name, pr.value AS prize_value, pr.is_last_one, b.slots_per_row
           FROM draws d LEFT JOIN prizes pr ON pr.id=d.prize_id JOIN boards b ON b.id=d.board_id
           WHERE d.turn_id = ANY($1::int[]) AND NOT d.voided ORDER BY d.id`,
          [turnIds]
        )
      ).map(normalize)
    : [];
  const payments = (
    await q(
      `SELECT pm.*, b.name AS board_name FROM payments pm LEFT JOIN boards b ON b.id=pm.board_id WHERE pm.player_id=$1 AND NOT pm.voided ORDER BY pm.id DESC`,
      [playerId]
    )
  ).map(normalize);
  const allTime = await q1(
    `SELECT
       COALESCE((SELECT SUM(charged_amount) FROM turns WHERE player_id=$1 AND NOT voided),0)::int AS charges,
       COALESCE((SELECT SUM(payout) FROM draws WHERE player_id=$1 AND NOT voided),0)::int AS payouts,
       COALESCE((SELECT SUM(amount) FROM payments WHERE player_id=$1 AND NOT voided),0)::int AS paid`,
    [playerId]
  );
  const spent = turns.reduce((s, t) => s + t.charged_amount, 0);
  const sp = turns.reduce((s, t) => s + t.sp_count, 0);
  const cashBack = draws.reduce((s, d) => s + d.payout, 0);
  const goods = draws.reduce((s, d) => s + d.goods_value, 0);
  const hits = draws.filter((d) => d.prize_id != null);
  // Per-board profit/loss: money back + value of cards kept − what was charged.
  const byBoard = new Map<number, { board_id: number; board_name: string; sp: number; spent: number; cashBack: number; goods: number; hits: number; last_at: string }>();
  for (const t of turns) {
    const r = byBoard.get(t.board_id) || { board_id: t.board_id, board_name: t.board_name, sp: 0, spent: 0, cashBack: 0, goods: 0, hits: 0, last_at: t.created_at };
    r.sp += t.sp_count;
    r.spent += t.charged_amount;
    r.last_at = t.created_at;
    byBoard.set(t.board_id, r);
  }
  for (const d of draws) {
    const r = byBoard.get(d.board_id);
    if (!r) continue;
    r.cashBack += d.payout;
    r.goods += d.goods_value;
    if (d.prize_id != null) r.hits += 1;
  }
  const boards = [...byBoard.values()].map((r) => ({ ...r, net: r.cashBack + r.goods - r.spent })).reverse();
  return {
    player: normalize(player),
    boards,
    turns,
    draws,
    payments,
    balance: { ...allTime!, owed: allTime!.charges - allTime!.payouts - allTime!.paid },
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
      boards: byBoard.size,
      won: boards.filter((b) => b.net > 0).length,
    },
  };
}

export async function listPlayers(search?: string, opts: { boardId?: number | null } = {}) {
  // A board's page lists that board's owner's players; otherwise the players of whoever is viewing.
  let owner = (await scope()).view;
  if (opts.boardId) {
    await ownBoard(opts.boardId);
    owner = (await q1<{ owner: string }>(`SELECT owner FROM boards WHERE id=$1`, [opts.boardId]))?.owner ?? owner;
  }
  const where: string[] = [];
  const args: unknown[] = [];
  if (search) {
    args.push(`%${search}%`);
    where.push(`p.name ILIKE $${args.length}`);
  }
  if (owner) {
    args.push(owner);
    where.push(`p.owner=$${args.length}`);
  }
  const rows = await q(
    `SELECT p.*,
       COALESCE(SUM(t.charged_amount) FILTER (WHERE NOT t.voided),0)::int AS spent,
       COALESCE(SUM(t.sp_count) FILTER (WHERE NOT t.voided),0)::int AS sp,
       COUNT(t.id) FILTER (WHERE NOT t.voided)::int AS turns,
       MAX(t.created_at) AS last_at,
       COUNT(DISTINCT t.board_id) FILTER (WHERE NOT t.voided)::int AS boards,
       (COALESCE((SELECT SUM(payout + goods_value) FROM draws d WHERE d.player_id=p.id AND NOT d.voided),0)
         - COALESCE(SUM(t.charged_amount) FILTER (WHERE NOT t.voided),0))::int AS net,
       (COALESCE(SUM(t.charged_amount) FILTER (WHERE NOT t.voided),0)
         - COALESCE((SELECT SUM(payout) FROM draws d WHERE d.player_id=p.id AND NOT d.voided),0)
         - COALESCE((SELECT SUM(amount) FROM payments pm WHERE pm.player_id=p.id AND NOT pm.voided),0))::int AS owed
     FROM players p LEFT JOIN turns t ON t.player_id=p.id
     ${where.length ? `WHERE ${where.join(" AND ")}` : ""}
     GROUP BY p.id ORDER BY MAX(t.created_at) DESC NULLS LAST, p.name`,
    args
  );
  return rows.map((r) => ({ ...normalize(r), last_at: r.last_at ? iso(r.last_at) : null }));
}

export async function monthlyReport(month: string) {
  const r = monthRange(month);
  // Only the boards (and players) of whoever is viewing; the owner may see everyone's together.
  const { view } = await scope();
  const ob = view ? `AND b.owner=$3` : "";
  const args = view ? [r.start, r.end, view] : [r.start, r.end];
  const turns = (
    await q(
      `SELECT t.*, p.name AS player_name, b.name AS board_name FROM turns t
       JOIN players p ON p.id=t.player_id JOIN boards b ON b.id=t.board_id
       WHERE NOT t.voided AND t.created_at >= $1 AND t.created_at < $2 ${ob} ORDER BY t.id`,
      args
    )
  ).map(normalize);
  const draws = (
    await q(
      `SELECT d.*, pr.name AS prize_name, pr.value AS prize_value, pr.number AS prize_number, pr.is_last_one, p.name AS player_name, b.name AS board_name
       FROM draws d JOIN turns t ON t.id=d.turn_id LEFT JOIN prizes pr ON pr.id=d.prize_id
       JOIN players p ON p.id=d.player_id JOIN boards b ON b.id=d.board_id
       WHERE NOT d.voided AND t.created_at >= $1 AND t.created_at < $2 ${ob} ORDER BY d.id`,
      args
    )
  ).map(normalize);

  const sum = (arr: Row[], k: string) => arr.reduce((s, x) => s + (Number(x[k]) || 0), 0);
  const paymentsRows = await q(
    `SELECT amount FROM payments WHERE NOT voided AND created_at >= $1 AND created_at < $2 ${view ? `AND player_id IN (SELECT id FROM players WHERE owner=$3)` : ""}`,
    args
  );
  const received = paymentsRows.filter((p) => p.amount > 0).reduce((s, p) => s + p.amount, 0);
  const paidOut = paymentsRows.filter((p) => p.amount < 0).reduce((s, p) => s - p.amount, 0);
  const outstanding = await q1(
    `SELECT
       (COALESCE((SELECT SUM(charged_amount) FROM turns WHERE NOT voided ${view ? "AND board_id IN (SELECT id FROM boards WHERE owner=$1)" : ""}),0)
        - COALESCE((SELECT SUM(payout) FROM draws WHERE NOT voided ${view ? "AND board_id IN (SELECT id FROM boards WHERE owner=$1)" : ""}),0)
        - COALESCE((SELECT SUM(amount) FROM payments WHERE NOT voided ${view ? "AND player_id IN (SELECT id FROM players WHERE owner=$1)" : ""}),0))::int AS owed`,
    view ? [view] : []
  );
  const revenue = sum(turns, "charged_amount");
  const listRevenue = sum(turns, "list_amount");
  const payouts = sum(draws, "payout");
  const goods = sum(draws, "goods_value");
  const hits = draws.filter((d) => d.prize_id != null);
  const misses = draws.filter((d) => d.prize_id == null && !isPendingDraw(d as Draw));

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
  // Attribute prizes and refunds to the Bangkok sale date, including later corrections.
  const turnCosts = new Map<number, number>();
  for (const d of draws) {
    turnCosts.set(d.turn_id, (turnCosts.get(d.turn_id) || 0) + d.payout + d.goods_value);
  }
  const days = new Map<string, Row>();
  for (const t of turns) {
    const day = new Date(new Date(t.created_at).getTime() + 7 * 3600 * 1000).toISOString().slice(0, 10);
    const x = days.get(day) || { day, sp: 0, revenue: 0, pnl: 0 };
    x.sp += t.sp_count;
    x.revenue += t.charged_amount;
    x.pnl += t.charged_amount - (turnCosts.get(t.id) || 0);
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
      received,
      paidOut,
      outstandingNow: outstanding!.owed,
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
  const { view } = await scope();
  if (view) {
    params.push(view);
    cond.push(`owner=$${params.length}`);
  }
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

/* ---------------- Card photo library (the shop's own photos) ---------------- */

export async function addCardPhoto(name: string, data: string) {
  name = (name || "").trim() || "การ์ดรางวัล";
  if (!/^data:image\/(jpeg|png|webp);base64,/.test(data)) throw new AppError("ไฟล์รูปไม่ถูกต้อง");
  if (data.length > 1_500_000) throw new AppError("รูปใหญ่เกินไป");
  const r = await q1<{ id: number }>(`INSERT INTO card_photos (name, data) VALUES ($1,$2) RETURNING id`, [name, data]);
  await audit("photo.add", `เพิ่มรูปการ์ด "${name}"`, {});
  return { id: r!.id, name };
}

/** Search the library by name: every word typed must appear (case-insensitive). */
export async function searchCardPhotos(query: string) {
  const words = (query || "").trim().split(/\s+/).filter(Boolean).slice(0, 6);
  const where = words.map((_, i) => `name ILIKE $${i + 1}`).join(" AND ");
  return q<{ id: number; name: string }>(
    `SELECT id, name FROM card_photos ${where ? `WHERE ${where}` : ""} ORDER BY id DESC LIMIT 40`,
    words.map((w) => `%${w}%`)
  );
}

export async function cardPhotoData(id: number) {
  const r = await q1<{ data: string }>(`SELECT data FROM card_photos WHERE id=$1`, [id]);
  return r?.data || null;
}

/**
 * Give the prizes new winning numbers in one go (e.g. spread across every range). Only while
 * nobody has drawn on the board, so no envelope already opened points at a number.
 */
export async function renumberPrizes(boardId: number, numbers: Record<string, number>) {
  await ownBoard(boardId);
  const board = await q1(`SELECT * FROM boards WHERE id=$1`, [boardId]);
  if (!board) throw new AppError("ไม่พบกระดาน", 404);
  const drawn = await q1(`SELECT id FROM draws WHERE board_id=$1 AND NOT voided LIMIT 1`, [boardId]);
  if (drawn) throw new AppError("กระดานนี้เริ่มขายแล้ว เปลี่ยนเลขรางวัลทั้งกระดานไม่ได้");
  const prizes = await q(`SELECT id, is_last_one FROM prizes WHERE board_id=$1`, [boardId]);
  const ids = new Set(prizes.filter((p) => !p.is_last_one).map((p) => String(p.id)));
  // The same number on several prizes is a prize group (they are won together), so repeats are allowed.
  for (const [pid, n] of Object.entries(numbers)) {
    if (!ids.has(pid)) throw new AppError("รางวัลไม่ถูกต้อง");
    if (!Number.isInteger(n) || n < 1 || n > board.total_sp) throw new AppError(`เลขรางวัลต้องอยู่ระหว่าง 1-${board.total_sp}`);
  }
  for (const [pid, n] of Object.entries(numbers)) await q(`UPDATE prizes SET number=$1 WHERE id=$2`, [n, Number(pid)]);
  await audit("prize.renumber", `สุ่มเลขรางวัลใหม่ทั้งกระดาน "${board.name}"`, { boardId, detail: numbers });
}

// Move one SP, never rename or merge a player. Draw IDs preserve opening-promo order.
export async function reassignDraw(id: number, input: {
  boardId: number; turnId: number; playerId: number; current: string; name: string;
  slot: number | null; number: number | null; last: boolean;
}) {
  if (!Number.isInteger(input.boardId) || typeof input.name !== "string" || !input.name.trim())
    throw new AppError("กรุณาระบุชื่อและกระดาน");
  const { board, turns, draws } = await loadBoard(input.boardId);
  const stale = new AppError("ข้อมูลซองเปลี่ยนแล้ว กรุณารีเฟรชและตรวจสอบอีกครั้ง", 409);
  const t = turns.find(x => x.id === input.turnId && !x.voided);
  const group = draws.filter(x => !x.voided && x.turn_id === input.turnId);
  const envelopes = group.filter(x => x.kind === "draw");
  const d = envelopes.find(x => x.id === id);
  if (!t || !d || t.player_name !== input.current || t.player_id !== input.playerId ||
      group.some(x => x.player_id !== t.player_id) || envelopes.length !== t.sp_count ||
      d.slot_no !== input.slot || d.number !== input.number) throw stale;

  const last = envelopes.at(-1)?.id === id && group.some(x => x.kind === "last_one");
  if (last !== input.last) throw stale;
  const extras = group.filter(x => x.kind === "bonus" && x.number === d.number);
  if (extras.length && envelopes.some(x => x.id !== id && x.number === d.number))
    throw new AppError("เลขซ้ำในชุดเดียวกัน แยกรางวัลของซองนี้ไม่ได้");
  const ids = [id, ...extras.map(x => x.id)];
  if (last) ids.push(...group.filter(x => x.kind === "last_one").map(x => x.id));
  const target = await findOrCreatePlayer({ name: input.name }, board.owner || "admin");
  if (target.id === t.player_id) throw new AppError("เป็นบัญชีเดิม กรุณาระบุชื่ออื่น");

  // Lock the original purchase and split it only when other envelopes remain.
  const moved = await q1(
    `WITH src AS (
       SELECT t.* FROM turns t JOIN draws d ON d.turn_id=t.id JOIN players p ON p.id=t.player_id
       WHERE t.id=$1 AND t.board_id=$2 AND t.player_id=$3 AND t.sp_count=$4 AND NOT t.voided
         AND d.id=$5 AND d.player_id=$3 AND NOT d.voided AND p.name=$6
         AND d.slot_no IS NOT DISTINCT FROM $7::int AND d.number IS NOT DISTINCT FROM $8::int
       FOR UPDATE OF t,d
     ), split AS (
       INSERT INTO turns(board_id,player_id,sp_count,list_amount,charged_amount,created_at)
       SELECT board_id,$9,1,list_amount/sp_count,list_amount/sp_count,created_at FROM src WHERE sp_count>1
       RETURNING id
     ), original AS (
       UPDATE turns t SET player_id=CASE WHEN s.sp_count=1 THEN $9 ELSE s.player_id END,
         sp_count=GREATEST(1,s.sp_count-1),
         list_amount=CASE WHEN s.sp_count=1 THEN s.list_amount ELSE s.list_amount-s.list_amount/s.sp_count END
       FROM src s WHERE t.id=s.id RETURNING t.id
     )
     UPDATE draws d SET player_id=$9, turn_id=COALESCE((SELECT id FROM split),o.id)
     FROM original o WHERE d.turn_id=o.id AND d.id=ANY($10::int[]) RETURNING d.turn_id`,
    [t.id, board.id, t.player_id, t.sp_count, id, input.current, d.slot_no, d.number, target.id, ids]
  );
  if (!moved) throw stale;
  await audit("draw.reassign", `เปลี่ยนผู้ซื้อซอง #${id}: ${input.current} → ${target.name}`, {
    boardId: board.id, playerId: target.id, detail: { ids, from: t.player_id, turnId: t.id, toTurn: moved.turn_id },
  });
  await Promise.all([t.player_id, target.id].map(player => recomputeCharges(board.id, player)));
  return { ok: true };
}
