// Shops, their plans, and the social accounts (LINE / Google / Facebook) that sign in to them.
// Everything here is in the "platform" schema, shared by all shops.
import { q, q1 } from "./db";
import { withShop, validShop } from "./shop";
import { planOf, type Plan } from "./plans";

export type ShopInfo = { id: number; name: string; plan: Plan; status: "active" | "suspended" };

const g = globalThis as unknown as { __bbShopCache?: Map<number, { v: ShopInfo | null; at: number }> };
const CACHE_MS = 15_000;

export function forgetShop(id?: number) {
  if (!g.__bbShopCache) return;
  if (id) g.__bbShopCache.delete(id);
  else g.__bbShopCache.clear();
}

/** The shop's name, plan and status (looked up at most every 15 seconds: proxy.ts asks on every page). */
export async function shopInfo(id: number): Promise<ShopInfo | null> {
  g.__bbShopCache ||= new Map();
  const c = g.__bbShopCache.get(id);
  if (c && Date.now() - c.at < CACHE_MS) return c.v;
  const r = await withShop(1, () => q1<{ id: number; name: string; plan: string; status: string }>(`SELECT id, name, plan, status FROM platform.shops WHERE id=$1`, [id]));
  const v: ShopInfo | null = r ? { id: r.id, name: r.name, plan: planOf(r.plan), status: r.status === "suspended" ? "suspended" : "active" } : null;
  g.__bbShopCache.set(id, { v, at: Date.now() });
  return v;
}

export class PlatformError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

/** A new shop (on Free) with its own empty tables. */
export async function createShop(rawName: string) {
  const name = String(rawName || "").trim().slice(0, 60);
  if (name.length < 2) throw new PlatformError("ตั้งชื่อร้านอย่างน้อย 2 ตัวอักษร");
  const r = await withShop(1, () => q1<{ id: number }>(`INSERT INTO platform.shops (name) VALUES ($1) RETURNING id`, [name]));
  const id = r!.id;
  await withShop(id, () => q(`SELECT 1`)); // creates the shop's schema and tables
  return { id, name };
}

export type Identity = { provider: string; subject: string; shop_id: number; staff: string | null; display: string | null; email: string | null; picture: string | null; created_at: string; last_login_at: string | null };

export async function findIdentity(provider: string, subject: string) {
  return withShop(1, () => q1<Identity>(`SELECT * FROM platform.identities WHERE provider=$1 AND subject=$2`, [provider, subject]));
}

export type Profile = { provider: string; subject: string; display: string | null; email: string | null; picture: string | null };

/** Attach a social account to a shop's owner (staff null) or one of its staff accounts. */
export async function addIdentity(p: Profile, shop: number, staff: string | null) {
  const has = await findIdentity(p.provider, p.subject);
  if (has && (has.shop_id !== shop || has.staff !== staff))
    throw new PlatformError(has.shop_id !== shop ? "บัญชีนี้ผูกกับร้านอื่นอยู่แล้ว (1 บัญชีใช้ได้กับ 1 ร้าน)" : "บัญชีนี้ผูกกับผู้ใช้อื่นในร้านนี้อยู่แล้ว");
  await withShop(1, () =>
    q(
      `INSERT INTO platform.identities (provider, subject, shop_id, staff, display, email, picture, last_login_at) VALUES ($1,$2,$3,$4,$5,$6,$7,now())
       ON CONFLICT (provider, subject) DO UPDATE SET display=EXCLUDED.display, email=EXCLUDED.email, picture=EXCLUDED.picture, last_login_at=now()`,
      [p.provider, p.subject, validShop(shop), staff, p.display, p.email, p.picture]
    )
  );
}

export async function touchIdentity(p: Profile) {
  await withShop(1, () => q(`UPDATE platform.identities SET display=$3, email=$4, picture=$5, last_login_at=now() WHERE provider=$1 AND subject=$2`, [p.provider, p.subject, p.display, p.email, p.picture]));
}

/** The social accounts of one user: a shop's owner (staff null) or a staff account. */
export async function identitiesOf(shop: number, staff: string | null) {
  return withShop(1, () =>
    q<Identity>(`SELECT * FROM platform.identities WHERE shop_id=$1 AND staff IS NOT DISTINCT FROM $2 ORDER BY created_at`, [shop, staff])
  );
}

export async function removeIdentity(shop: number, staff: string | null, provider: string, subject: string) {
  await withShop(1, () => q(`DELETE FROM platform.identities WHERE shop_id=$1 AND staff IS NOT DISTINCT FROM $2 AND provider=$3 AND subject=$4`, [shop, staff, provider, subject]));
}

/** When a staff account is deleted, its social accounts can't sign in any more. */
export async function removeStaffIdentities(shop: number, staff: string) {
  await withShop(1, () => q(`DELETE FROM platform.identities WHERE shop_id=$1 AND staff=$2`, [shop, staff]));
}

/* ---------- Links for staff to attach their social account ---------- */

const LINK_DAYS = 7;

export async function createLink(shop: number, staff: string) {
  const token = [...crypto.getRandomValues(new Uint8Array(18))].map((x) => x.toString(16).padStart(2, "0")).join("");
  await withShop(1, () =>
    q(`INSERT INTO platform.links (token, shop_id, staff, expires_at) VALUES ($1,$2,$3, now() + interval '${LINK_DAYS} days')`, [token, shop, staff])
  );
  return { token, days: LINK_DAYS };
}

export async function readLink(token: string) {
  if (!/^[0-9a-f]{36}$/.test(String(token || ""))) return null;
  return withShop(1, () =>
    q1<{ token: string; shop_id: number; staff: string; shop_name: string }>(
      `SELECT l.token, l.shop_id, l.staff, s.name AS shop_name FROM platform.links l JOIN platform.shops s ON s.id=l.shop_id
       WHERE l.token=$1 AND l.used_at IS NULL AND l.expires_at > now()`,
      [token]
    )
  );
}

export async function useLink(token: string) {
  await withShop(1, () => q(`UPDATE platform.links SET used_at=now() WHERE token=$1`, [token]));
}

/* ---------- The platform owner's page ---------- */

export async function listShops() {
  const shops = await withShop(1, () =>
    q<{ id: number; name: string; plan: string; status: string; note: string | null; created_at: string; owners: string | null; staff_links: number }>(
      `SELECT s.id, s.name, s.plan, s.status, s.note, s.created_at,
         (SELECT string_agg(coalesce(i.display, i.email, i.provider) || ' (' || i.provider || ')', ', ') FROM platform.identities i WHERE i.shop_id=s.id AND i.staff IS NULL) AS owners,
         (SELECT count(*)::int FROM platform.identities i WHERE i.shop_id=s.id AND i.staff IS NOT NULL) AS staff_links
       FROM platform.shops s ORDER BY s.id`
    )
  );
  // Each shop's own numbers, from its own tables.
  return Promise.all(
    shops.map(async (s) => {
      const n = await withShop(s.id, () =>
        q1<{ boards: number; open: number; players: number; staff: number; last: string | null }>(
          `SELECT (SELECT count(*)::int FROM boards) AS boards, (SELECT count(*)::int FROM boards WHERE status<>'closed') AS open,
             (SELECT count(*)::int FROM players) AS players, (SELECT count(*)::int FROM users) AS staff,
             (SELECT max(at) FROM audit_logs) AS last`
        )
      ).catch(() => null);
      return { ...s, ...(n || { boards: 0, open: 0, players: 0, staff: 0, last: null }) };
    })
  );
}

export async function updateShop(id: number, patch: { plan?: string; status?: string; note?: string; name?: string }) {
  if (patch.plan !== undefined && !["free", "pro", "unlimited"].includes(patch.plan)) throw new PlatformError("แพ็กเกจไม่ถูกต้อง");
  if (patch.status !== undefined && !["active", "suspended"].includes(patch.status)) throw new PlatformError("สถานะไม่ถูกต้อง");
  if (id === 1 && patch.status === "suspended") throw new PlatformError("ปิดร้านหลักไม่ได้");
  const sets: string[] = [];
  const vals: unknown[] = [];
  for (const k of ["plan", "status", "note", "name"] as const) {
    if (patch[k] === undefined) continue;
    vals.push(k === "name" ? String(patch[k]).trim().slice(0, 60) : k === "note" ? String(patch[k]).trim().slice(0, 300) || null : patch[k]);
    sets.push(`${k}=$${vals.length}`);
  }
  if (!sets.length) return;
  vals.push(id);
  await withShop(1, () => q(`UPDATE platform.shops SET ${sets.join(", ")} WHERE id=$${vals.length}`, vals));
  forgetShop(id);
}
