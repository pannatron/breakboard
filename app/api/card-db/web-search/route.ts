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
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const results = (j.results || []).map((x: any) => ({
    title: String(x.title || ""),
    page: String(x.url || ""),
    source: String(x.source || x.meta_url?.hostname || ""),
    thumb: String(x.thumbnail?.src || ""),
    image: String(x.properties?.url || x.thumbnail?.src || ""),
  })).filter((x: { thumb: string; image: string }) => x.thumb && x.image);
  return Response.json({ enabled: true, results }, { headers: { "cache-control": "private, max-age=3600" } });
}
