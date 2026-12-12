import { q, q1 } from "./db";

export type Look = { bgVersion: string | null; bgOpacity: number; pattern: boolean };

export async function getSetting(key: string) {
  const r = await q1<{ value: string }>(`SELECT value FROM settings WHERE key=$1`, [key]);
  return r?.value ?? null;
}

export async function setSetting(key: string, value: string | null) {
  if (value == null) await q(`DELETE FROM settings WHERE key=$1`, [key]);
  else
    await q(
      `INSERT INTO settings(key, value, updated_at) VALUES ($1,$2,now())
       ON CONFLICT (key) DO UPDATE SET value=EXCLUDED.value, updated_at=now()`,
      [key, value]
    );
}

/** How the shop wants the app to look: its own faint background photo, or the drawn pattern. */
export async function getLook(): Promise<Look> {
  try {
    const rows = await q<{ key: string; value: string }>(
      `SELECT key, value FROM settings WHERE key IN ('bg_version','bg_opacity','bg_pattern')`
    );
    const m = new Map(rows.map((r) => [r.key, r.value]));
    return {
      bgVersion: m.get("bg_version") ?? null,
      bgOpacity: Math.min(60, Math.max(3, Number(m.get("bg_opacity") ?? 14))),
      pattern: m.get("bg_pattern") !== "off",
    };
  } catch {
    return { bgVersion: null, bgOpacity: 14, pattern: true };
  }
}
