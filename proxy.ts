import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_ONLY, SESSION_COOKIE, isPlatformAdmin, readSession, type SessionInfo } from "./lib/auth";
import { SHOP_HEADER, USER_HEADER } from "./lib/user-header";
import { AI_PATHS, PLANS } from "./lib/plans";

// Open without signing in: the login and sign-up pages, LINE / Google / Facebook sign-in, a staff
// member's link to attach their account, a player's report link, and the background photos.
const PUBLIC = [/^\/login/, /^\/api\/login/, /^\/signup/, /^\/api\/signup/, /^\/api\/auth\//, /^\/join\//, /^\/api\/join\//, /^\/api\/bg$/, /^\/r\//, /^\/privacy/, /^\/terms/, /^\/favicon/];
const PLATFORM = [/^\/platform/, /^\/api\/platform/];

// Pass the request on, telling the server who is logged in and their shop (never trusting headers the browser sent).
function pass(req: NextRequest, who: { name: string; shop: number } | null) {
  const h = new Headers(req.headers);
  h.delete(USER_HEADER);
  h.delete(SHOP_HEADER);
  if (who) {
    h.set(USER_HEADER, who.name);
    h.set(SHOP_HEADER, String(who.shop));
  }
  return NextResponse.next({ request: { headers: h } });
}

function deny(req: NextRequest, msg: string) {
  if (req.nextUrl.pathname.startsWith("/api/")) return NextResponse.json({ error: msg }, { status: 403 });
  const url = req.nextUrl.clone();
  url.pathname = "/";
  url.search = "";
  return NextResponse.redirect(url);
}

export async function proxy(req: NextRequest) {
  if (!process.env.ADMIN_PASSWORD) return pass(req, { name: "admin", shop: 1 }); // local dev without password
  const { pathname } = req.nextUrl;
  const token = req.cookies.get(SESSION_COOKIE)?.value;
  if (PUBLIC.some((r) => r.test(pathname))) {
    // Still tell the server whose shop it is when someone is signed in (e.g. their own background photos).
    const who = token ? await readSession(token).catch(() => null) : null;
    return pass(req, who);
  }
  const who: SessionInfo | null = await readSession(token);
  if (who) {
    if (PLATFORM.some((r) => r.test(pathname)) && !isPlatformAdmin(who)) return deny(req, "หน้านี้สำหรับผู้ดูแลระบบเท่านั้น");
    // Staff: the poster tools are locked for now.
    const posterNew = pathname === "/boards/new" && req.nextUrl.searchParams.get("poster") === "1";
    if (who.role === "staff" && (posterNew || ADMIN_ONLY.some((r) => r.test(pathname))))
      return deny(req, /^\/(api\/)?users/.test(pathname) ? "หน้านี้สำหรับเจ้าของร้านเท่านั้น" : "บัญชีนี้ยังใช้ระบบทำโปสเตอร์ไม่ได้");
    // Gemini features cost money: only on plans that include them.
    if (!PLANS[who.plan].ai && (posterNew || AI_PATHS.some((r) => r.test(pathname))))
      return deny(req, `ฟีเจอร์ AI ใช้ได้ในแพ็กเกจ Pro ขึ้นไป (ร้านนี้ใช้ ${PLANS[who.plan].name})`);
    return pass(req, who);
  }
  if (pathname.startsWith("/api/")) return NextResponse.json({ error: "กรุณาเข้าสู่ระบบ" }, { status: 401 });
  const url = req.nextUrl.clone();
  url.pathname = "/login";
  url.searchParams.set("next", pathname);
  return NextResponse.redirect(url);
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|.*\\.(?:png|jpg|svg|ico|webp)$).*)"],
};
