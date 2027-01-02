// Pure business logic shared by server and client.

export type Promo = { sp: number; price: number; label?: string };

export type Board = {
  id: number;
  /** Whose board: "admin" (the owner) or a staff name. */
  owner?: string;
  name: string;
  /** draft = poster being prepared, not selling yet. */
  status: "open" | "closed" | "draft";
  price_per_sp: number;
  total_sp: number;
  slots_per_row: number;
  /** Envelopes may be refilled: the same spot and number can be drawn again. */
  allow_repeat?: boolean;
  /** Opening promo: the board's first early_sp SP sell at early_price each. */
  early_sp?: number;
  early_price?: number;
  /** true: the opening price also comes off on top of the SP deals; false: the customer gets whichever is cheaper. */
  early_stack?: boolean;
  buyback_amount: number;
  sellback_pct: number;
  base_card_cost: number;
  promos: Promo[];
  notes?: string | null;
  /** Poster settings (theme, prize order, POP...), saved from the poster page. */
  poster?: Record<string, unknown> | null;
  created_at: string;
  closed_at?: string | null;
};

export type Prize = {
  id: number;
  board_id: number;
  number: number | null;
  name: string;
  value: number;
  is_last_one: boolean;
  sort: number;
  /** The shop's own photo of the card (card_photos.id). */
  photo_id?: number | null;
};

export type Resolution = "keep" | "buyback" | "sellback";

export const isPendingDraw = (d: Draw) =>
  d.kind === "draw" && d.number == null && d.slot_no == null && !d.blank_miss;

export type Draw = {
  blank_miss?: boolean;
  id: number;
  board_id: number;
  turn_id: number;
  player_id: number;
  /** draw = one SP; last_one = a LAST ONE card; bonus = another card of the same winning number (a prize group). */
  kind: "draw" | "last_one" | "bonus";
  slot_no: number | null;
  number: number | null;
  prize_id: number | null;
  resolution: Resolution;
  sellback_pct: number | null;
  payout: number;
  goods_value: number;
  voided: boolean;
  created_at: string;
};

export type Turn = {
  id: number;
  board_id: number;
  player_id: number;
  sp_count: number;
  list_amount: number;
  charged_amount: number;
  promo_label: string | null;
  note: string | null;
  voided: boolean;
  created_at: string;
};

/** Envelope position: slot_no 1..N is stored; staff talk in "row R, envelope E". */
/** The name a prize gets when the shop left it empty (only a picture is known). */
export const prizeFallbackName = (number: number | null | undefined, isLastOne: boolean) =>
  isLastOne ? "LAST ONE" : number ? `รางวัลเลข ${number}` : "รางวัล";

export const perRow = (b: { slots_per_row?: number | null }) => Math.max(1, b.slots_per_row || 10);
export const toSlot = (row: number, env: number, per: number) => (row - 1) * per + env;
export const fromSlot = (slot: number, per: number) => ({ row: Math.floor((slot - 1) / per) + 1, env: ((slot - 1) % per) + 1 });
export const slotLabel = (slot: number | null | undefined, per: number) => {
  if (slot == null) return "-";
  const { row, env } = fromSlot(slot, per);
  return `แถว ${row} ซอง ${env}`;
};

export const fmt = (n: number | null | undefined) =>
  n == null || Number.isNaN(n) ? "-" : Math.round(n).toLocaleString("th-TH");
export const baht = (n: number | null | undefined) => `${fmt(n)} ฿`;
export const pct = (n: number | null | undefined, digits = 0) =>
  n == null || !Number.isFinite(n) ? "-" : `${(n * 100).toFixed(digits)}%`;

/** Cheapest way to charge exactly n SP using single price + promo bundles. */
export function priceFor(n: number, pricePerSp: number, promos: Promo[], earlyCount = 0, earlyPrice = 0) {
  const list = n * pricePerSp;
  const bundles = promos.filter((p) => p.sp > 1 && p.price > 0);
  const cost: number[] = Array(n + 1).fill(Infinity);
  const pick: (number | null)[] = Array(n + 1).fill(null);
  cost[0] = 0;
  for (let i = 1; i <= n; i++) {
    // Singles can be placed before bundles, so each opening SP is discounted at most once.
    const single = i <= earlyCount && earlyPrice > 0 ? Math.min(pricePerSp, earlyPrice) : pricePerSp;
    if (cost[i - 1] + single < cost[i]) {
      cost[i] = cost[i - 1] + single;
      pick[i] = -1;
    }
    bundles.forEach((b, bi) => {
      if (b.sp <= i && cost[i - b.sp] + b.price < cost[i]) {
        cost[i] = cost[i - b.sp] + b.price;
        pick[i] = bi;
      }
    });
  }
  const used = new Map<number, number>();
  let opening = 0;
  let singles = 0;
  for (let i = n; i > 0; ) {
    const p = pick[i];
    if (p === -1 || p == null) {
      if (i <= earlyCount && earlyPrice > 0 && earlyPrice < pricePerSp) opening++;
      else singles++;
      i -= 1;
    } else {
      used.set(p, (used.get(p) || 0) + 1);
      i -= bundles[p].sp;
    }
  }
  const parts: string[] = [];
  used.forEach((count, bi) => {
    const b = bundles[bi];
    parts.push(`${b.label || `${b.sp} SP DEAL`} ×${count}`);
  });
  if (singles && parts.length) parts.push(`เดี่ยว ×${singles}`);
  return {
    opening,
    list,
    best: n === 0 ? 0 : cost[n],
    saved: list - (n === 0 ? 0 : cost[n]),
    label: parts.length ? parts.join(" + ") : null,
  };
}

/** Lowest per-SP price a player can get (used for conservative projections). */
export function minEffectivePrice(board: Pick<Board, "price_per_sp" | "promos">) {
  let p = board.price_per_sp;
  for (const pr of board.promos || []) if (pr.sp > 0 && pr.price > 0) p = Math.min(p, pr.price / pr.sp);
  return p;
}

/** Cash paid out and goods given away for one outcome. */
export function drawEconomics(
  board: Pick<Board, "buyback_amount" | "base_card_cost" | "sellback_pct">,
  prizeValue: number | null,
  resolution: Resolution,
  sellbackPct?: number | null
) {
  const isHit = prizeValue != null;
  if (!isHit) {
    if (resolution === "buyback") return { payout: board.buyback_amount, goods: 0 };
    return { payout: 0, goods: board.base_card_cost };
  }
  if (resolution === "sellback") {
    const p = sellbackPct ?? board.sellback_pct;
    return { payout: Math.round((prizeValue * p) / 100), goods: 0 };
  }
  return { payout: 0, goods: prizeValue };
}

export type RiskLevel = "low" | "medium" | "high";

export function boardStats(board: Board, prizes: Prize[], draws: Draw[], turns: Turn[]) {
  const liveDraws = draws.filter((d) => !d.voided);
  const liveTurns = turns.filter((t) => !t.voided);
  const spDraws = liveDraws.filter((d) => d.kind === "draw");
  const soldSp = spDraws.length;
  const remainingSp = Math.max(0, board.total_sp - soldSp);
  // Bought but number not keyed yet: still unknown, so they share the remaining prizes with unsold SP.
  const pendingSp = spDraws.filter(isPendingDraw).length;
  const unrevealed = remainingSp + pendingSp;
  const revenue = liveTurns.reduce((s, t) => s + t.charged_amount, 0);
  const listRevenue = liveTurns.reduce((s, t) => s + t.list_amount, 0);
  const payouts = liveDraws.reduce((s, d) => s + d.payout, 0);
  const goodsOut = liveDraws.reduce((s, d) => s + d.goods_value, 0);
  const pnl = revenue - payouts - goodsOut;

  const hitIds = new Set(liveDraws.filter((d) => d.prize_id != null).map((d) => d.prize_id));
  const regular = prizes.filter((p) => !p.is_last_one);
  // A board can have several LAST ONE prizes; all go to whoever buys the final SP.
  const lastOnes = prizes.filter((p) => p.is_last_one);
  const lastOne = lastOnes[0] || null;
  const lastOnesLeft = lastOnes.filter((p) => !hitIds.has(p.id));
  const lastOneGiven = lastOnes.length > 0 && lastOnesLeft.length === 0;
  const lastOnesValue = lastOnes.reduce((a, p) => a + p.value, 0);
  const remainingPrizes = regular.filter((p) => !hitIds.has(p.id)).sort((a, b) => b.value - a.value);
  // Cards that share a winning number come out together: count numbers, not cards, for the odds.
  const byNumber = (list: Prize[]) => {
    const m = new Map<number, number>();
    for (const p of list) m.set(p.number ?? -p.id, (m.get(p.number ?? -p.id) || 0) + p.value);
    return [...m.values()].sort((a, b) => b - a); // value of each winning number, biggest first
  };
  const remainingNumbers = byNumber(remainingPrizes);
  const prizeNumberCount = byNumber(regular).length;
  const hitPrizes = regular.filter((p) => hitIds.has(p.id));
  const remainingPrizeValue = remainingPrizes.reduce((s, p) => s + p.value, 0);
  const lastOneValue = lastOnesLeft.reduce((a, p) => a + p.value, 0);
  const remainingMisses = Math.max(0, unrevealed - remainingNumbers.length);
  const missCost = Math.max(board.buyback_amount, board.base_card_cost);

  const conservativePrice = minEffectivePrice(board);
  const avgPricePerSp = soldSp ? revenue / soldSp : board.price_per_sp;
  const remainingRevenue = remainingSp * conservativePrice;
  const remainingCost = remainingPrizeValue + remainingMisses * missCost + lastOneValue;
  const projectedPnl = pnl + remainingRevenue - remainingCost;
  const projectedRevenue = revenue + remainingRevenue;
  const projectedMargin = projectedRevenue > 0 ? projectedPnl / projectedRevenue : 0;

  // Plan at creation time (whole board, conservative price).
  const allPrizeValue = regular.reduce((s, p) => s + p.value, 0);
  const planRevenue = board.total_sp * conservativePrice;
  const planCost =
    allPrizeValue + Math.max(0, board.total_sp - prizeNumberCount) * missCost + lastOnesValue;
  const planPnl = planRevenue - planCost;
  const planMargin = planRevenue > 0 ? planPnl / planRevenue : 0;

  const bigThreshold = board.price_per_sp * 3;
  const bigRemaining = remainingPrizes.filter((p) => p.value >= bigThreshold);
  const bigNumbers = remainingNumbers.filter((v) => v >= bigThreshold).length;
  const hitChanceNext = unrevealed ? remainingNumbers.length / unrevealed : 0;
  const bigChanceNext = unrevealed ? bigNumbers / unrevealed : 0;

  // Player expected value per SP (market value of prizes + buyback for misses).
  const playerEvPerSp = unrevealed
    ? (remainingPrizeValue + remainingMisses * board.buyback_amount + lastOneValue) / unrevealed
    : 0;
  const playerEvRatio = board.price_per_sp ? playerEvPerSp / board.price_per_sp : 0;

  // Stress test: next K SP all land on the biggest remaining prizes.
  const k = Math.min(10, remainingSp);
  const topK = remainingNumbers.slice(0, k);
  const stressCost = topK.reduce((s, v) => s + v, 0) + Math.max(0, k - topK.length) * missCost;
  const stressPnl = pnl + k * conservativePrice - stressCost;

  // Player value per SP at board open, to judge whether the board got hotter or colder.
  const initialEvPerSp = board.total_sp
    ? (allPrizeValue + Math.max(0, board.total_sp - prizeNumberCount) * board.buyback_amount + lastOnesValue) /
      board.total_sp
    : 0;
  const heatIndex = initialEvPerSp ? playerEvPerSp / initialEvPerSp : 1;

  let risk: RiskLevel = "low";
  const reasons: string[] = [];
  if (projectedPnl < 0) {
    risk = "high";
    reasons.push("ถ้าขายจนหมดกระดาน คาดว่าร้านจะขาดทุน");
  } else if (projectedMargin < 0.12) {
    risk = "medium";
    reasons.push("กำไรที่คาดไว้ต่ำกว่า 12%");
  }
  if (remainingSp > 0 && stressPnl < 0)
    reasons.push(`ถ้า ${k} SP ถัดไปออกรางวัลใหญ่สุดติดกัน ร้านจะติดลบชั่วคราว ${Math.round(-stressPnl).toLocaleString()} บาท (เตรียมเงินสด)`);
  if (remainingSp > 0 && heatIndex < 0.75) reasons.push("รางวัลใหญ่ออกไปเยอะแล้ว กระดานอาจขายยาก ลองจัดโปรหรือเพิ่มรางวัล");
  if (remainingSp > 0 && playerEvRatio > 1) reasons.push("มูลค่ารางวัลที่เหลือสูงกว่าราคาต่อ SP ผู้เล่นได้เปรียบ");

  const heat = remainingSp === 0 ? "normal" : heatIndex >= 1.15 ? "hot" : heatIndex <= 0.75 ? "cold" : "normal";

  const resolutionCounts = {
    missKeep: liveDraws.filter((d) => !isPendingDraw(d) && d.prize_id == null && d.resolution === "keep").length,
    missBuyback: liveDraws.filter((d) => !isPendingDraw(d) && d.prize_id == null && d.resolution === "buyback").length,
    hitKeep: liveDraws.filter((d) => d.prize_id != null && d.resolution === "keep").length,
    hitSellback: liveDraws.filter((d) => d.prize_id != null && d.resolution === "sellback").length,
  };

  return {
    soldSp,
    remainingSp,
    pendingSp,
    revenue,
    listRevenue,
    discounts: listRevenue - revenue,
    payouts,
    goodsOut,
    pnl,
    cashNet: revenue - payouts,
    avgPricePerSp,
    conservativePrice,
    remainingPrizes,
    hitPrizes,
    remainingPrizeValue,
    remainingMisses,
    lastOne,
    lastOnes,
    lastOnesLeft,
    lastOneGiven,
    projectedPnl,
    projectedMargin,
    planPnl,
    planMargin,
    planRevenue,
    planCost,
    hitChanceNext,
    bigChanceNext,
    bigThreshold,
    playerEvPerSp,
    playerEvRatio,
    heat,
    heatIndex,
    initialEvPerSp,
    stressK: k,
    stressPnl,
    risk,
    reasons,
    resolutionCounts,
  };
}

export type BoardStats = ReturnType<typeof boardStats>;

export function monthRange(month: string) {
  const [y, m] = month.split("-").map(Number);
  const start = new Date(Date.UTC(y, m - 1, 1) - 7 * 3600 * 1000); // Asia/Bangkok month start
  const end = new Date(Date.UTC(y, m, 1) - 7 * 3600 * 1000);
  return { start: start.toISOString(), end: end.toISOString() };
}

export function currentMonth() {
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
}

export const resolutionLabel = (hit: boolean, r: Resolution) =>
  hit
    ? r === "sellback"
      ? "ขายคืนร้าน"
      : "รับการ์ดรางวัล"
    : r === "buyback"
      ? "Buyback"
      : "รับการ์ด PSA 10";

/* ---------------- Owner's mid-board advisor ---------------- */

/** P(at least one of `good` special slots is drawn within the next k of `total` remaining). */
function chanceAny(total: number, good: number, k: number) {
  if (good <= 0 || k <= 0) return 0;
  if (k > total - good) return 1;
  let none = 1;
  for (let i = 0; i < k; i++) none *= (total - good - i) / (total - i);
  return 1 - none;
}

export type Advice = ReturnType<typeof advise>;

/**
 * What happens if the shop stops now vs keeps selling, using poster values as the cost of prizes.
 * Stopping now: the shop keeps every unopened card, so profit stays at today's figure.
 */
export function advise(board: Board, s: BoardStats) {
  const R = s.remainingSp;
  const p = s.conservativePrice;
  const missCost = Math.max(board.buyback_amount, board.base_card_cost);
  const lastOneValue = s.lastOnesLeft.reduce((a, p) => a + p.value, 0);
  const prizeVals = s.remainingPrizes.map((x) => x.value).sort((a, b) => b - a);
  const misses = Math.max(0, R - prizeVals.length);
  const remainingCost = prizeVals.reduce((a, b) => a + b, 0) + misses * missCost + lastOneValue;
  const avgCost = R ? remainingCost / R : 0;
  const marginPerSp = p - avgCost;
  const big = s.remainingPrizes.filter((x) => x.value >= s.bigThreshold);

  // Worst case after k more sales: the most expensive remaining envelopes come out first.
  const costsDesc = [...prizeVals, ...Array(misses).fill(missCost)];
  const worstAfter = (k: number) => s.pnl + k * p - costsDesc.slice(0, k).reduce((a, b) => a + b, 0) - (k === R ? lastOneValue : 0);
  const expectedAfter = (k: number) => s.pnl + k * marginPerSp;

  const ks = [5, 10, 20, 30, 50].filter((k) => k < R);
  if (R > 0) ks.push(R);
  const scenarios = ks.map((k) => ({
    k,
    expected: expectedAfter(k),
    worst: worstAfter(k),
    bigChance: chanceAny(R, big.length, k),
  }));

  let breakEvenSp: number | null = null;
  if (s.pnl < 0 && marginPerSp > 0) {
    const k = Math.ceil(-s.pnl / marginPerSp);
    breakEvenSp = k <= R ? k : null;
  }
  // Lowest per-SP price at which the rest of the board still pays for itself on average.
  const floorPrice = Math.ceil(avgCost / 100) * 100;

  type Tone = "go" | "promo" | "stop" | "done";
  let tone: Tone = "go";
  let headline = "";
  const tips: string[] = [];
  if (R === 0) {
    tone = "done";
    headline = "ขายหมดกระดานแล้ว";
  } else if (marginPerSp <= 0) {
    tone = "stop";
    headline = "ขายต่อมีแนวโน้มขาดทุน: มูลค่ารางวัลที่เหลือสูงกว่าราคาขาย";
    tips.push(`ถ้าปิดตอนนี้ ร้านเก็บการ์ดที่เหลือไว้ กำไรอยู่ที่ ${fmt(s.pnl)} บาท`);
    tips.push(`ถ้าขายต่อจนหมด คาดว่าจะได้ ${fmt(expectedAfter(R))} บาท (แย่ลง ${fmt(-R * marginPerSp)})`);
    tips.push(`ถ้าจะขายต่อ ควรตั้งราคาไม่ต่ำกว่า ${fmt(floorPrice)}/SP หรือเติมซองไม่โดนเพิ่ม`);
  } else if (s.pnl < 0) {
    tone = "go";
    headline = big.length ? `ขายต่อ: รางวัลใหญ่ยังอยู่ ${big.length} ใบ ตอนนี้กระดานน่าเล่น` : "ขายต่อ: ยังไม่คืนทุน แต่ขายต่อคุ้มโดยเฉลี่ย";
    if (breakEvenSp) tips.push(`คาดว่าขายอีกประมาณ ${breakEvenSp} ซองจะกลับมาคุ้มทุน (เฉลี่ยกำไร ${fmt(marginPerSp)}/ซอง)`);
    tips.push(`ถ้าขายจนหมด คาดว่ากำไร ${fmt(expectedAfter(R))} บาท`);
    if (big.length) tips.push("อย่าเพิ่งจัดโปรลดราคา: ช่วงที่รางวัลใหญ่ยังไม่ออก ผู้เล่นได้เปรียบอยู่แล้ว เน้นโปรโมตว่ารางวัลใหญ่ยังอยู่");
    tips.push("ถ้าปิดตอนนี้จะขาดทุนจริง เพราะรางวัลที่ออกไปแล้วยังไม่ถูกชดเชย");
  } else if (s.heat === "cold") {
    tone = "promo";
    headline = "มีกำไรแล้ว แต่รางวัลดีออกไปเยอะ กระดานจะขายยากขึ้น";
    tips.push(`ปิดตอนนี้ได้กำไร ${fmt(s.pnl)} บาท · ขายต่อจนหมดคาดว่า ${fmt(expectedAfter(R))} บาท`);
    tips.push(`จัดโปรเคลียร์ได้: ลดได้ถึงประมาณ ${fmt(floorPrice)}/SP โดยเฉลี่ยยังไม่ขาดทุนกับซองที่เหลือ`);
    if (lastOneValue) tips.push(`ชู LAST ONE (${fmt(lastOneValue)}) เพื่อดึงคนมาเก็บซองท้ายๆ`);
  } else {
    tone = "go";
    headline = "ขายต่อได้ตามปกติ: มีกำไรแล้ว และซองที่เหลือยังคุ้ม";
    tips.push(`ขายต่อจนหมดคาดว่ากำไร ${fmt(expectedAfter(R))} บาท (เพิ่มอีก ${fmt(R * marginPerSp)})`);
    if (big.length) tips.push(`รางวัลใหญ่ยังอยู่ ${big.length} ใบ: เตรียมเงินสด/การ์ดไว้ เผื่อออกติดกัน`);
  }
  const worstNext10 = scenarios.find((x) => x.k === Math.min(10, R));
  if (R > 0 && worstNext10 && worstNext10.worst < 0)
    tips.push(`กรณีแย่สุด: ถ้า ${worstNext10.k} ซองถัดไปออกรางวัลใหญ่สุดติดกัน กำไรจะเหลือ ${fmt(worstNext10.worst)} บาท`);

  return { tone, headline, tips, scenarios, breakEvenSp, floorPrice, avgCost, marginPerSp, stopNow: s.pnl, sellAll: expectedAfter(R), bigLeft: big.length };
}

/**
 * Price of one round: n SP on top of the prevSp this player already has on the board,
 * of which earlyN fall inside the board's opening promo (its first early_sp SP).
 */
export function turnPrice(
  b: Pick<Board, "price_per_sp" | "promos" | "early_sp" | "early_price" | "early_stack">,
  prevSp: number,
  n: number,
  earlyN: number,
  previousEarly = 0
) {
  const rate = b.early_stack || !b.early_sp ? 0 : b.early_price || 0;
  const before = priceFor(prevSp, b.price_per_sp, b.promos || [], previousEarly, rate);
  const after = priceFor(prevSp + n, b.price_per_sp, b.promos || [], previousEarly + earlyN, rate);
  // Never below zero: a badly set bundle can make a bigger running total cheaper than a smaller one.
  let best = Math.max(0, after.best - before.best);
  let label = after.label;
  const cut = b.price_per_sp - (b.early_price || 0);
  if (earlyN > 0 && b.early_sp && b.early_price && cut > 0) {
    if (b.early_stack) best = Math.max(0, best - earlyN * cut);
    const used = b.early_stack ? earlyN : after.opening - before.opening;
    if (used > 0) label = [label, `${b.early_sp} SP แรก ×${used}`].filter(Boolean).join(" + ");
  }
  return { best, label, opening: after.opening };
}

/** One line naming the board's promotions, e.g. "3 SP DEAL 43,500 · 10 SP แรก 12,900/SP". */
export function promoText(b: Pick<Board, "promos" | "early_sp" | "early_price" | "early_stack">) {
  const parts = (b.promos || []).filter((p) => p.sp > 1 && p.price > 0).map((p) => `${p.label || `${p.sp} SP`} ${fmt(p.price)}`);
  if (b.early_sp && b.early_price) parts.push(`${b.early_sp} SP แรก ${fmt(b.early_price)}/SP${b.early_stack ? " (ลดซ้อนได้)" : ""}`);
  return parts.join(" · ");
}

/** A player's discounts as short lines: [label, amount], e.g. ["3 SP DEAL", 1200], ["10 SP แรก ×3 (12,900/SP)", 6000]. */
export function discountLines(
  b: Pick<Board, "promos" | "early_sp" | "early_price">,
  p: { saved: number; discount: number; dealSaved?: number; earlySaved?: number; earlySp?: number }
): [string, number][] {
  const out: [string, number][] = [];
  const deals = (b.promos || []).filter((x) => x.sp > 1 && x.price > 0).map((x) => x.label || `${x.sp} SP DEAL`);
  const deal = p.dealSaved ?? p.saved;
  const early = p.earlySaved ?? 0;
  if (deal > 0) out.push([deals.length ? deals.join(" / ") : "ส่วนลดโปร", deal]);
  if (early > 0) out.push([`${b.early_sp} SP แรก ×${p.earlySp} (${fmt(b.early_price)}/SP)`, early]);
  if (p.discount > 0) out.push(["ส่วนลดพิเศษ", p.discount]);
  return out;
}

/**
 * Winning numbers spread over the whole board: one in each equal slice of 1..total, with as many
 * different last digits as possible, in random order. So every range (1-10, 11-20, ...) has a chance.
 */
export function spreadNumbers(count: number, total: number, rnd: () => number = Math.random): number[] {
  if (count <= 0) return [];
  if (count >= total) return Array.from({ length: total }, (_, i) => i + 1).slice(0, count);
  let best: number[] = [];
  let bestScore = -1;
  for (let t = 0; t < 400; t++) {
    const nums: number[] = [];
    const used = new Set<number>();
    // Fill the slices in a random order, each time preferring a last digit not used yet.
    const order = Array.from({ length: count }, (_, i) => i).sort(() => rnd() - 0.5);
    const pick: number[] = new Array(count);
    for (const i of order) {
      const lo = Math.floor((i * total) / count) + 1;
      const hi = Math.floor(((i + 1) * total) / count);
      const all = Array.from({ length: hi - lo + 1 }, (_, k) => lo + k);
      const fresh = all.filter((n) => !used.has(n % 10));
      const from = fresh.length ? fresh : all;
      pick[i] = from[Math.floor(rnd() * from.length)];
      used.add(pick[i] % 10);
    }
    nums.push(...pick);
    const digits = new Set(nums.map((n) => n % 10)).size;
    if (new Set(nums).size === count && digits > bestScore) {
      best = nums;
      bestScore = digits;
      if (digits >= Math.min(10, count)) break;
    }
  }
  for (let i = best.length - 1; i > 0; i--) {
    const j = Math.floor(rnd() * (i + 1));
    [best[i], best[j]] = [best[j], best[i]];
  }
  return best;
}
