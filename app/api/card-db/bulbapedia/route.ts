// Card scans from Bulbapedia (bulbagarden.net), for cards the card databases don't have: old
// Japanese promos (CD promo, Premium File, Half Decks), XY-P / S-P promos and so on. Every card
// has a page named "Card (Set number)" with a clean scan, and Japanese-only prints of a card are
// on the same page. Admin only (all of /api/card-db/ is). The AI then checks which scan is the
// same printing as the shop's slab.
// GET ?name=Charizard G LV.X&set=Charizard Half Deck&num=002&year=2009
const API = "https://bulbapedia.bulbagarden.net/w/api.php";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
async function wiki(params: Record<string, string>): Promise<any> {
  const url = `${API}?${new URLSearchParams({ format: "json", formatversion: "2", ...params })}`;
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Breakboard/1.0 (shop poster tool; card picture lookup)" },
    signal: AbortSignal.timeout(10000),
    next: { revalidate: 86400 },
  }).catch(() => null);
  if (!r || !r.ok) return null;
  return r.json().catch(() => null);
}

const words = (s: string) =>
  s
    .toLowerCase()
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .split(" ")
    .filter(Boolean);

// Words that don't tell cards apart.
const NOISE = new Set(["pokemon", "card", "cards", "the", "of", "and", "japanese", "promo", "promos", "holo", "set", "tcg", "p", "m"]);
// Pictures on card pages that are not card scans.
const NOT_CARD = /attack\.|rarity|logo|card back|_back|metal|^file:0?\d{3,4}|^file:home|^file:tcg\d|sprite|icon|symbol|energy\.png/i;

export async function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const name = (sp.get("name") || "").trim().slice(0, 60);
  const set = (sp.get("set") || "").trim().slice(0, 80);
  const numRaw = (sp.get("num") || "").trim().slice(0, 20);
  const year = (sp.get("year") || "").trim().slice(0, 4);
  if (!name) return Response.json({ results: [] });

  // "050/XY-P" → "50" and "xy-p"; "002" → "2"
  const num = numRaw.replace(/\/.*$/, "").replace(/^\D*0*/, "");
  const nameWords = words(name).filter((w) => w.length > 2 && !NOISE.has(w));
  const key = nameWords.find((w) => !["team", "japan", "japans"].includes(w)) || nameWords[0] || "";
  const hints = new Set([...words(set), ...words(numRaw.replace(/^.*\//, ""))].filter((w) => !NOISE.has(w) || w === "p"));

  /** How well a page title "Charizard (Premium File 2 promo)" fits the set, number and year. */
  const fit = (title: string) => {
    const inner = (title.match(/\(([^)]*)\)\s*$/) || [, ""])[1] || "";
    const ws = words(inner);
    let s = ws.filter((w) => hints.has(w)).length;
    if (num && ws.includes(num)) s += 2;
    if (year && inner.includes(year)) s += 1;
    return s;
  };

  // 1. Card pages whose title starts with the card name: "Charizard G LV.X (…)", "Charizard (…)".
  const prefixes = [...new Set([name, name.split(" ")[0]])];
  const listed: string[] = [];
  for (const p of prefixes) {
    const j = await wiki({ action: "query", list: "allpages", apprefix: `${p} (`, aplimit: "500" });
    for (const a of j?.query?.allpages || []) listed.push(a.title as string);
  }
  const byFit = [...new Set(listed)]
    .map((t) => ({ t, s: fit(t) }))
    .filter((x) => x.s > 0)
    .sort((a, b) => b.s - a.s)
    .slice(0, 3)
    .map((x) => x.t);

  // 2. Full-text search: finds pages where the print is a reprint section (e.g. the CD promo on "Charizard (Base Set 4)").
  const searched: string[] = [];
  for (const q of [`${name} ${set} ${num}`, `${name} ${set}`, year ? `${name} ${year} Japanese promo` : ""].filter(Boolean)) {
    const j = await wiki({ action: "query", list: "search", srsearch: q.replace(/\s+/g, " ").trim(), srlimit: "5" });
    for (const r of j?.query?.search || []) {
      const t = r.title as string;
      if (key && words(t).includes(key) && !searched.includes(t)) searched.push(t);
    }
    if (searched.length >= 3) break;
  }
  const pages = [...new Set([...byFit, ...searched])].slice(0, 6);
  if (!pages.length) return Response.json({ results: [] });

  // 3. The card scans on those pages.
  const imgs = await wiki({ action: "query", titles: pages.join("|"), prop: "images", imlimit: "max", redirects: "1" });
  const files: { file: string; page: string; rank: number }[] = [];
  const rankOf = (t: string) => {
    const i = pages.findIndex((p) => p === t || imgs?.query?.redirects?.some((r: { from: string; to: string }) => r.from === p && r.to === t));
    return i < 0 ? 99 : i;
  };
  for (const pg of imgs?.query?.pages || []) {
    const own = (pg.images || [])
      .map((i: { title: string }) => i.title as string)
      .filter((f: string) => /\.(jpe?g|png)$/i.test(f) && !NOT_CARD.test(f) && (!key || f.toLowerCase().replace(/[^a-z]/g, "").includes(key)))
      .slice(0, 6);
    for (const f of own) if (!files.some((x) => x.file === f)) files.push({ file: f, page: pg.title, rank: rankOf(pg.title) });
  }
  if (!files.length) return Response.json({ results: [] });
  files.sort((a, b) => a.rank - b.rank);
  const picked = files.slice(0, 14);

  // 4. Their addresses (full size, and a smaller copy for the AI to look at).
  const info = await wiki({ action: "query", titles: picked.map((f) => f.file).join("|"), prop: "imageinfo", iiprop: "url|size", iiurlwidth: "600" });
  const results = picked
    .map((f, i) => {
      const pg = (info?.query?.pages || []).find((p: { title: string }) => p.title === f.file);
      const ii = pg?.imageinfo?.[0];
      if (!ii?.url) return null;
      const ratio = ii.width && ii.height ? ii.width / ii.height : 0.716;
      if (ratio < 0.62 || ratio > 0.8) return null; // not shaped like a card
      // A file named after the set ("CharizardBestCDPromo.jpg") is likely the print asked for.
      const fileWords = words(f.file.replace(/^File:/, "").replace(/([a-z])([A-Z0-9])/g, "$1 $2"));
      const bonus = fileWords.filter((w) => hints.has(w)).length + (num && fileWords.includes(num) ? 1 : 0);
      return {
        title: `${f.page} · ${f.file.replace(/^File:/, "")}`,
        source: "bulbapedia",
        thumb: (ii.thumburl as string) || ii.url,
        image: ii.url as string,
        score: 90 - f.rank * 2 + bonus * 3 - i * 0.1,
      };
    })
    .filter(Boolean)
    .sort((a, b) => b!.score - a!.score);
  return Response.json({ results }, { headers: { "cache-control": "private, max-age=3600" } });
}
