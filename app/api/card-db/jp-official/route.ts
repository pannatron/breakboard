// Search the official Japanese card database (pokemon-card.com) by Japanese keyword.
// It covers Japanese cards from about 2007 on, including promos the free database lacks.
// The site does not allow cross-site requests, so the browser asks us and we ask the site.
const BASE = "https://www.pokemon-card.com";
const MAX_PAGES = 6; // 39 cards a page, newest first

type Raw = { cardID: string; cardThumbFile: string; cardNameViewText: string };
type Page = { result: number; maxPage?: number; cardList?: Raw[] };

async function page(keyword: string, n: number): Promise<Page | null> {
  const url = `${BASE}/card-search/resultAPI.php?keyword=${encodeURIComponent(keyword)}&regulation_sidebar_form=all&sm_and_keyword=true&page=${n}`;
  const r = await fetch(url, {
    headers: { accept: "application/json", "user-agent": "Mozilla/5.0 (Breakboard card search)" },
    signal: AbortSignal.timeout(12000),
    next: { revalidate: 86400 },
  }).catch(() => null);
  if (!r || !r.ok) return null;
  return (await r.json().catch(() => null)) as Page | null;
}

export async function GET(req: Request) {
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 40);
  if (!q) return Response.json([]);
  const first = await page(q, 1);
  if (!first) return Response.json({ error: "ค้นเว็บการ์ดทางการไม่สำเร็จ" }, { status: 502 });
  const pages = Math.min(first.maxPage || 1, MAX_PAGES);
  const rest = await Promise.all(Array.from({ length: pages - 1 }, (_, i) => page(q, i + 2)));
  const cards = [first, ...rest]
    .flatMap((p) => p?.cardList || [])
    .filter((c) => c.cardThumbFile && !c.cardThumbFile.includes("noimage"))
    .map((c) => ({
      id: c.cardID,
      // Names can carry markup for symbols (<span class="pcg-megamark">): keep the text only.
      name: c.cardNameViewText.replace(/<[^>]*>/g, "").trim(),
      // "/assets/images/card_images/large/BW5-Brz/027879_P_MYUUEX.jpg" → set folder "BW5-Brz"
      set: c.cardThumbFile.split("/").slice(-2, -1)[0] || "",
      image: BASE + c.cardThumbFile,
    }));
  return Response.json(cards, { headers: { "cache-control": "private, max-age=3600" } });
}
