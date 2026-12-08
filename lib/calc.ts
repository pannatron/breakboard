// Pure business logic shared by server and client.

export type Promo = { sp: number; price: number; label?: string };

export type Board = {
  id: number;
  name: string;
  status: "open" | "closed";
  price_per_sp: number;
  total_sp: number;
  buyback_amount: number;
  sellback_pct: number;
  base_card_cost: number;
  promos: Promo[];
  notes?: string | null;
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
};

export type Resolution = "keep" | "buyback" | "sellback";

export type Draw = {
  id: number;
  board_id: number;
  turn_id: number;
  player_id: number;
  kind: "draw" | "last_one";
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

export const fmt = (n: number | null | undefined) =>
  n == null || Number.isNaN(n) ? "-" : Math.round(n).toLocaleString("th-TH");
export const baht = (n: number | null | undefined) => `${fmt(n)} ฿`;
export const pct = (n: number | null | undefined, digits = 0) =>
  n == null || !Number.isFinite(n) ? "-" : `${(n * 100).toFixed(digits)}%`;

/** Cheapest way to charge exactly n SP using single price + promo bundles. */
export function priceFor(n: number, pricePerSp: number, promos: Promo[]) {
  const list = n * pricePerSp;
  const bundles = promos.filter((p) => p.sp > 1 && p.price > 0);
  const cost: number[] = Array(n + 1).fill(Infinity);
  const pick: (number | null)[] = Array(n + 1).fill(null);
  cost[0] = 0;
  for (let i = 1; i <= n; i++) {
    if (cost[i - 1] + pricePerSp < cost[i]) {
      cost[i] = cost[i - 1] + pricePerSp;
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
  let singles = 0;
  for (let i = n; i > 0; ) {
    const p = pick[i];
    if (p === -1 || p == null) {
      singles++;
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
  const revenue = liveTurns.reduce((s, t) => s + t.charged_amount, 0);
  const listRevenue = liveTurns.reduce((s, t) => s + t.list_amount, 0);
  const payouts = liveDraws.reduce((s, d) => s + d.payout, 0);
  const goodsOut = liveDraws.reduce((s, d) => s + d.goods_value, 0);
  const pnl = revenue - payouts - goodsOut;

  const hitIds = new Set(liveDraws.filter((d) => d.prize_id != null).map((d) => d.prize_id));
  const regular = prizes.filter((p) => !p.is_last_one);
  const lastOne = prizes.find((p) => p.is_last_one) || null;
  const lastOneGiven = lastOne ? hitIds.has(lastOne.id) : false;
  const remainingPrizes = regular.filter((p) => !hitIds.has(p.id)).sort((a, b) => b.value - a.value);
  const hitPrizes = regular.filter((p) => hitIds.has(p.id));
  const remainingPrizeValue = remainingPrizes.reduce((s, p) => s + p.value, 0);
  const lastOneValue = lastOne && !lastOneGiven ? lastOne.value : 0;
  const remainingMisses = Math.max(0, remainingSp - remainingPrizes.length);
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
    allPrizeValue + Math.max(0, board.total_sp - regular.length) * missCost + (lastOne?.value || 0);
  const planPnl = planRevenue - planCost;
  const planMargin = planRevenue > 0 ? planPnl / planRevenue : 0;

  const bigThreshold = board.price_per_sp * 3;
  const bigRemaining = remainingPrizes.filter((p) => p.value >= bigThreshold);
  const hitChanceNext = remainingSp ? remainingPrizes.length / remainingSp : 0;
  const bigChanceNext = remainingSp ? bigRemaining.length / remainingSp : 0;

  // Player expected value per SP (market value of prizes + buyback for misses).
  const playerEvPerSp = remainingSp
    ? (remainingPrizeValue + remainingMisses * board.buyback_amount + lastOneValue) / remainingSp
    : 0;
  const playerEvRatio = board.price_per_sp ? playerEvPerSp / board.price_per_sp : 0;

  // Stress test: next K SP all land on the biggest remaining prizes.
  const k = Math.min(10, remainingSp);
  const topK = remainingPrizes.slice(0, k);
  const stressCost = topK.reduce((s, p) => s + p.value, 0) + Math.max(0, k - topK.length) * missCost;
  const stressPnl = pnl + k * conservativePrice - stressCost;

  // Player value per SP at board open, to judge whether the board got hotter or colder.
  const initialEvPerSp = board.total_sp
    ? (allPrizeValue + Math.max(0, board.total_sp - regular.length) * board.buyback_amount + (lastOne?.value || 0)) /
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
    missKeep: liveDraws.filter((d) => d.prize_id == null && d.resolution === "keep").length,
    missBuyback: liveDraws.filter((d) => d.prize_id == null && d.resolution === "buyback").length,
    hitKeep: liveDraws.filter((d) => d.prize_id != null && d.resolution === "keep").length,
    hitSellback: liveDraws.filter((d) => d.prize_id != null && d.resolution === "sellback").length,
  };

  return {
    soldSp,
    remainingSp,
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
