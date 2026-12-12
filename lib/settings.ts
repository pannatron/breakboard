import { q, q1 } from "./db";

export type Look = { images: string[]; bgOpacity: number; interval: number; pattern: boolean };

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

/** Ids of the shop's background photos, in order (each stored as setting "bg_img:<id>"). */
export async function bgList(): Promise<string[]> {
  const raw = await getSetting("bg_list");
  if (raw) return JSON.parse(raw);
  // An image saved by the single-photo version is still shown.
  return (await getSetting("bg_image")) ? ["legacy"] : [];
}

export async function addBgImage(dataUrl: string) {
  const id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
  await setSetting(`bg_img:${id}`, dataUrl);
  await setSetting("bg_list", JSON.stringify([...(await bgList()), id]));
  return id;
}

export async function removeBgImage(id: string) {
  await setSetting(id === "legacy" ? "bg_image" : `bg_img:${id}`, null);
  await setSetting("bg_list", JSON.stringify((await bgList()).filter((x) => x !== id)));
}

export async function bgImageData(id: string) {
  return getSetting(id === "legacy" ? "bg_image" : `bg_img:${id}`);
}

/** How the shop wants the app to look: its own faint background photos (rotating), or the drawn pattern. */
export async function getLook(): Promise<Look> {
  try {
    const rows = await q<{ key: string; value: string }>(
      `SELECT key, value FROM settings WHERE key IN ('bg_opacity','bg_pattern','bg_interval')`
    );
    const m = new Map(rows.map((r) => [r.key, r.value]));
    return {
      images: await bgList(),
      bgOpacity: Math.min(60, Math.max(3, Number(m.get("bg_opacity") ?? 14))),
      interval: Math.min(120, Math.max(4, Number(m.get("bg_interval") ?? 10))),
      pattern: m.get("bg_pattern") !== "off",
    };
  } catch {
    return { images: [], bgOpacity: 14, interval: 10, pattern: true };
  }
}
