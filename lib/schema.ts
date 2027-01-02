// Idempotent schema; runs once per server instance on first query.
// Money is stored as whole baht (integer).
export const SCHEMA_SQL = `
CREATE TABLE IF NOT EXISTS boards (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  price_per_sp INTEGER NOT NULL,
  total_sp INTEGER NOT NULL DEFAULT 100,
  buyback_amount INTEGER NOT NULL DEFAULT 0,
  sellback_pct INTEGER NOT NULL DEFAULT 70,
  base_card_cost INTEGER NOT NULL DEFAULT 0,
  promos JSONB NOT NULL DEFAULT '[]'::jsonb,
  notes TEXT,
  source JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  closed_at TIMESTAMPTZ
);

ALTER TABLE boards ADD COLUMN IF NOT EXISTS slots_per_row INTEGER NOT NULL DEFAULT 10;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS allow_repeat BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS early_sp INTEGER NOT NULL DEFAULT 0;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS early_price INTEGER NOT NULL DEFAULT 0;
ALTER TABLE boards ADD COLUMN IF NOT EXISTS early_stack BOOLEAN NOT NULL DEFAULT false;
-- How the shop set up the board's poster (theme, order, POP...). See components/board/poster/themes.ts.
ALTER TABLE boards ADD COLUMN IF NOT EXISTS poster JSONB;

-- The shop's own card photos, searchable by name and reused across boards.
CREATE TABLE IF NOT EXISTS card_photos (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  data TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS prizes (
  id SERIAL PRIMARY KEY,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  number INTEGER,
  name TEXT NOT NULL,
  value INTEGER NOT NULL DEFAULT 0,
  is_last_one BOOLEAN NOT NULL DEFAULT false,
  sort INTEGER NOT NULL DEFAULT 0
);
-- Several cards may share one winning number (a prize group: "HIT 2 ใบ"), so the number is no longer unique.
DROP INDEX IF EXISTS prizes_board_number;
CREATE INDEX IF NOT EXISTS prizes_board_number_i ON prizes(board_id, number);
ALTER TABLE prizes ADD COLUMN IF NOT EXISTS photo_id INTEGER;

CREATE TABLE IF NOT EXISTS players (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  contact TEXT,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- (The old one-name-per-shop index players_name_lower is dropped below: names are unique per owner.)

CREATE TABLE IF NOT EXISTS turns (
  id SERIAL PRIMARY KEY,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id),
  sp_count INTEGER NOT NULL,
  list_amount INTEGER NOT NULL,
  charged_amount INTEGER NOT NULL,
  promo_label TEXT,
  note TEXT,
  voided BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

ALTER TABLE turns ADD COLUMN IF NOT EXISTS discount INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS draws (
  id SERIAL PRIMARY KEY,
  board_id INTEGER NOT NULL REFERENCES boards(id) ON DELETE CASCADE,
  turn_id INTEGER NOT NULL REFERENCES turns(id) ON DELETE CASCADE,
  player_id INTEGER NOT NULL REFERENCES players(id),
  kind TEXT NOT NULL DEFAULT 'draw',
  slot_no INTEGER,
  number INTEGER,
  prize_id INTEGER REFERENCES prizes(id),
  resolution TEXT NOT NULL,
  sellback_pct INTEGER,
  payout INTEGER NOT NULL DEFAULT 0,
  goods_value INTEGER NOT NULL DEFAULT 0,
  voided BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
ALTER TABLE draws ADD COLUMN IF NOT EXISTS blank_miss BOOLEAN NOT NULL DEFAULT false;
-- Envelopes can be refilled with the same number in the same spot, so these are no longer unique.
-- (The app still blocks repeats on boards where allow_repeat is turned off.)
DROP INDEX IF EXISTS draws_board_slot;
DROP INDEX IF EXISTS draws_board_number;
CREATE INDEX IF NOT EXISTS draws_board_slot_i ON draws(board_id, slot_no);
CREATE INDEX IF NOT EXISTS draws_board_number_i ON draws(board_id, number);
CREATE INDEX IF NOT EXISTS draws_player ON draws(player_id);

CREATE TABLE IF NOT EXISTS payments (
  id SERIAL PRIMARY KEY,
  player_id INTEGER NOT NULL REFERENCES players(id),
  board_id INTEGER REFERENCES boards(id) ON DELETE SET NULL,
  amount INTEGER NOT NULL,
  method TEXT,
  note TEXT,
  voided BOOLEAN NOT NULL DEFAULT false,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS payments_player ON payments(player_id);

CREATE TABLE IF NOT EXISTS settings (
  key TEXT PRIMARY KEY,
  value TEXT NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id SERIAL PRIMARY KEY,
  at TIMESTAMPTZ NOT NULL DEFAULT now(),
  action TEXT NOT NULL,
  board_id INTEGER,
  player_id INTEGER,
  summary TEXT,
  detail JSONB
);
CREATE INDEX IF NOT EXISTS audit_logs_at ON audit_logs(at DESC);

-- Each staff account keeps its own boards, players (with their payments) and log, like a separate
-- shop; everything made before this belongs to the owner ("admin"). A player name is unique per owner.
ALTER TABLE boards ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE players ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS owner TEXT NOT NULL DEFAULT 'admin';
ALTER TABLE audit_logs ADD COLUMN IF NOT EXISTS actor TEXT;
DROP INDEX IF EXISTS players_name_lower;
CREATE UNIQUE INDEX IF NOT EXISTS players_owner_name_lower ON players(owner, lower(name));
CREATE INDEX IF NOT EXISTS boards_owner ON boards(owner);
CREATE INDEX IF NOT EXISTS audit_logs_owner ON audit_logs(owner, id DESC);

-- Staff accounts made in the app (the owner's "บัญชีผู้ใช้" page). Passwords are stored hashed
-- (PBKDF2), never as text. Accounts in the STAFF_ACCOUNTS setting are copied in on first use.
-- pw_changed_at: sessions signed before it are logged out (password changed or reset).
CREATE TABLE IF NOT EXISTS users (
  name TEXT PRIMARY KEY,
  pass_hash TEXT NOT NULL,
  active BOOLEAN NOT NULL DEFAULT true,
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  pw_changed_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ
);
-- A copy of the password the owner can read back on the "บัญชีผู้ใช้" page (the owner asked for this),
-- encrypted with AES-GCM using SESSION_SECRET. Login still checks pass_hash.
ALTER TABLE users ADD COLUMN IF NOT EXISTS pass_enc TEXT;
`;

// The shops themselves and how people sign in to them (LINE / Google / Facebook). Shared by all
// shops, so it lives in its own "platform" schema and is always named with it (platform.shops):
// each shop's own tables are in "public" (shop 1) or "shop_N", see lib/shop.ts.
export const PLATFORM_SQL = `
CREATE SCHEMA IF NOT EXISTS platform;
CREATE TABLE IF NOT EXISTS platform.shops (
  id SERIAL PRIMARY KEY,
  name TEXT NOT NULL,
  -- free / pro / unlimited, see lib/plans.ts
  plan TEXT NOT NULL DEFAULT 'free',
  -- active / suspended (a suspended shop can't sign in)
  status TEXT NOT NULL DEFAULT 'active',
  note TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
-- Shop 1 is the original shop (its data is in "public"), run by whoever signs in with ADMIN_PASSWORD.
INSERT INTO platform.shops (id, name, plan) VALUES (1, 'ร้านหลัก', 'unlimited') ON CONFLICT (id) DO NOTHING;
SELECT setval(pg_get_serial_sequence('platform.shops', 'id'), GREATEST((SELECT max(id) FROM platform.shops), 1));
-- A LINE / Google / Facebook account and who it signs in as: the shop's owner (staff NULL) or one
-- of its staff accounts. One social account belongs to one shop.
CREATE TABLE IF NOT EXISTS platform.identities (
  provider TEXT NOT NULL,
  subject TEXT NOT NULL,
  shop_id INTEGER NOT NULL REFERENCES platform.shops(id) ON DELETE CASCADE,
  staff TEXT,
  display TEXT,
  email TEXT,
  picture TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  last_login_at TIMESTAMPTZ,
  PRIMARY KEY (provider, subject)
);
CREATE INDEX IF NOT EXISTS identities_shop ON platform.identities(shop_id);
-- One-time links the owner sends a staff member, so they can sign in with LINE / Google / Facebook.
CREATE TABLE IF NOT EXISTS platform.links (
  token TEXT PRIMARY KEY,
  shop_id INTEGER NOT NULL REFERENCES platform.shops(id) ON DELETE CASCADE,
  staff TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ
);
`;
