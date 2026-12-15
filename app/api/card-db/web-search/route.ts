// Image search on the web (Brave Search API) for cards the card databases don't have,
// the same way a person would: Japanese name + card number. The shop picks the right picture by eye.
// Needs BRAVE_SEARCH_API_KEY on the server; without it the page opens a normal web search instead.
export async function GET(req: Request) {
  const key = process.env.BRAVE_SEARCH_API_KEY;
  if (!key) return Response.json({ enabled: false, results: [] });
  const q = (new URL(req.url).searchParams.get("q") || "").trim().slice(0, 120);
  if (!q) return Response.json({ enabled: true, results: [] });
  const url = `https://api.search.brave.com/res/v1/images/search?q=${encodeURIComponent(q)}&count=40&safesearch=strict&search_lang=jp&country=JP`;
  const r = await fetch(url, {
    headers: { accept: "application/json", "x-subscription-token": key },
    signal: AbortSignal.timeout(12000),
  }).catch(() => null);
  if (!r || !r.ok) return Response.json({ enabled: true, error: `ค้นรูปในเว็บไม่สำเร็จ (${r?.status ?? "เชื่อมต่อไม่ได้"})`, results: [] }, { status: 502 });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const j: any = await r.json().catch(() => ({}));
  const num = cardNumberIn(q);
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const results = (j.results || []).map((x: any, i: number) => {
    const source = String(x.source || x.meta_url?.hostname || "").toLowerCase().replace(/^www\./, "");
    const title = String(x.title || "");
    // The picture's size when Brave knows it; the preview keeps the same shape.
    const w = Number(x.properties?.width || 0);
    const h = Number(x.properties?.height || 0);
    const tw = Number(x.thumbnail?.width || 0);
    const th = Number(x.thumbnail?.height || 0);
    const rw = w && h ? w : tw;
    const rh = w && h ? h : th;
    const fit = rw && rh ? (rw / rh > 0.685 && rw / rh < 0.75 ? "full" : "bg") : "";
    const small = h > 0 && h < 450;
    let score = -i * 0.05; // Brave's own order breaks ties
    score += siteScore(source, title);
    if (num && squash(title).includes(num)) score += 2;
    if (fit === "full") score += 2;
    if (fit === "bg") score -= 2;
    if (small) score -= 3;
    // Sold-out listings often show a "SOLD OUT" picture instead of the card.
    if (/sold\s*out|売り切れ|品切れ|在庫なし|在庫切れ|完売/i.test(title)) score -= 6;
    return {
      title,
      page: String(x.url || ""),
      source,
      thumb: String(x.thumbnail?.src || ""),
      image: String(x.properties?.url || x.thumbnail?.src || ""),
      w,
      h,
      fit,
      small,
      score: Math.round(score * 100) / 100,
    };
  })
    .filter((x: { thumb: string; image: string }) => x.thumb && x.image)
    .sort((a: { score: number }, b: { score: number }) => b.score - a.score);
  return Response.json({ enabled: true, results }, { headers: { "cache-control": "private, max-age=3600" } });
}

// Shops that post clean scans of the card alone.
const SCANS = [
  "pokemon-card.com", "cardrush-pokemon.jp", "dorasuta.jp", "toretoku.jp", "suruga-ya.jp", "magi.camp",
  "hareruya2.com", "cardshop-serra.com", "torecolo.jp", "netoff.co.jp", "pokeca.net", "big-toreka.jp",
  "ryuunoshippo.com", "store.tcg-japan.com", "cardhobby.com.cn", "pokemon-card-fullahead.com", "snkrdunk.com",
  "pkmncards.com", "tcgcollector.com", "pokumon.com", "limitlesstcg.com", "pokeboon.com", "cardshop-shinsoku.jp",
];
// Auction and flea-market listings: usually phone photos of the card on a table.
const PHOTOS = ["auctions.yahoo.co.jp", "paypayfleamarket.yahoo.co.jp", "jp.mercari.com", "mercari.com", "fril.jp", "ebay.com"];
// Sites that copy other people's listings under made-up pages: titles often don't match the picture.
const COPIES = ["entertainer.news", "howellpolice.org", "valleylivingcare.com", "551bett.com.br", "caravanbuyeroldham.co.uk"];

function siteScore(host: string, title: string) {
  const is = (list: string[]) => list.some((d) => host === d || host.endsWith("." + d));
  if (is(SCANS)) return 3;
  if (is(PHOTOS)) return -1;
  if (is(COPIES)) return -4;
  // A Japanese card title on a site that has nothing to do with Japan or cards: most likely a copy.
  if (/[\u3040-\u30ff]/.test(title) && /\.(org|news|edu|gov|com\.br|co\.uk|ru|in|xyz|top|info)$/.test(host)) return -3;
  return 0;
}

/** The card number in the search ("146/XY-P", "024/020", "#002" → "146/xy-p", "024/020", "002"). */
function cardNumberIn(q: string) {
  const m = q.match(/\b\d{1,3}\s*\/\s*[A-Za-z0-9-]+/) || q.match(/#?\b(\d{3})\b/);
  return m ? squash(m[0]).replace(/^#/, "") : "";
}
function squash(s: string) {
  return s.toLowerCase().replace(/[\s　]/g, "").replace(/[／⁄]/g, "/");
}
