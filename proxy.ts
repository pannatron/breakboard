import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_ONLY, SESSION_COOKIE, readSession } from "./lib/auth";
import { USER_HEADER } from "./lib/user-header";

const PUBLIC = [/^\/login/, /^\/api\/login/, /^\/api\/bg$/, /^\/r\//, /^\/favicon/];

// Pass the request on, telling the server who is logged in (never trusting a header the browser sent).
function pass(req: NextRequest, user: string | null) {
  const h = new Headers(req.headers);
  h.delete(USER_HEADER);
  if (user) h.set(USER_HEADER, user);
  return NextResponse.next({ request: { headers: h } });
}

export async function proxy(req: NextRequest) {
  if (!process.env.ADMIN_PASSWORD) return pass(req, "admin"); // local dev without password
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return pass(req, null);
  const who = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (who) {
    // Staff: the poster tools are locked for now.
    const posterNew = pathname === "/boards/new" && req.nextUrl.searchParams.get("poster") === "1";
    if (who.role === "staff" && (posterNew || ADMIN_ONLY.some((r) => r.test(pathname)))) {
      const msg = /^\/(api\/)?users/.test(pathname) ? "หน้านี้สำหรับเจ้าของร้านเท่านั้น" : "บัญชีนี้ยังใช้ระบบทำโปสเตอร์ไม่ได้";
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: msg }, { status: 403 });
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return pass(req, who.name);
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
