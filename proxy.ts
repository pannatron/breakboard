import { NextResponse, type NextRequest } from "next/server";
import { ADMIN_ONLY, SESSION_COOKIE, readSession } from "./lib/auth";

const PUBLIC = [/^\/login/, /^\/api\/login/, /^\/api\/bg$/, /^\/r\//, /^\/favicon/];

export async function proxy(req: NextRequest) {
  if (!process.env.ADMIN_PASSWORD) return NextResponse.next(); // local dev without password
  const { pathname } = req.nextUrl;
  if (PUBLIC.some((r) => r.test(pathname))) return NextResponse.next();
  const who = await readSession(req.cookies.get(SESSION_COOKIE)?.value);
  if (who) {
    // Staff: the poster tools are locked for now.
    const posterNew = pathname === "/boards/new" && req.nextUrl.searchParams.get("poster") === "1";
    if (who.role === "staff" && (posterNew || ADMIN_ONLY.some((r) => r.test(pathname)))) {
      if (pathname.startsWith("/api/")) return NextResponse.json({ error: "บัญชีนี้ยังใช้ระบบทำโปสเตอร์ไม่ได้" }, { status: 403 });
      const url = req.nextUrl.clone();
      url.pathname = "/";
      url.search = "";
      return NextResponse.redirect(url);
    }
    return NextResponse.next();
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
