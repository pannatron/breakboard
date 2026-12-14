import type { Board, BoardStats, Draw, Prize, Turn } from "@/lib/calc";

export type TurnRow = Turn & { player_name: string };

export type LedgerPlayer = {
  id: number;
  name: string;
  sp: number;
  charges: number;
  list: number;
  saved: number;
  discount: number;
  /** saved split by where it came from: SP deals, and the opening promo (earlySp SP at the opening price). */
  dealSaved?: number;
  earlySaved?: number;
  earlySp?: number;
  payouts: number;
  paid: number;
  owed: number;
  keptCards: number;
  buybacks: number;
  sellbacks: number;
  hits: { prize_name: string; prize_value: number; number: number | null; kind: string; resolution: string; payout: number }[];
  numbers: { slot: number | null; number: number; prize: string | null }[];
};

export type Ledger = {
  perRow: number;
  players: LedgerPlayer[];
  payments: { id: number; player_id: number; amount: number; note: string | null; created_at: string }[];
};

export type BoardData = {
  board: Board;
  prizes: Prize[];
  draws: Draw[];
  turns: TurnRow[];
  stats: BoardStats;
  ledger: Ledger;
};
