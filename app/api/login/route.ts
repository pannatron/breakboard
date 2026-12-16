import { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionToken, type Session } from "@/lib/auth";
import { checkLogin } from "@/lib/users";

export async function POST(req: Request) {
  const { username, password } = await req.json().catch(() => ({}));
  const user = String(username || "").trim().toLowerCase();
  const pass = String(password || "");
  const admin = process.env.ADMIN_PASSWORD;
  let who: Session | null = null;
  // Owner: user name left empty (or "admin") with ADMIN_PASSWORD. Staff: an account from the "บัญชีผู้ใช้" page.
  if ((!user || user === "admin") && admin && pass === admin) who = { role: "admin", name: "admin" };
  else if (user && user !== "admin" && pass) {
    const name = await checkLogin(user, pass).catch((e) => {
      console.error("login", e);
      return null;
    });
    if (name) who = { role: "staff", name };
  }
  if (!who) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }
  const res = NextResponse.json({ ok: true, role: who.role });
  res.cookies.set(SESSION_COOKIE, await sessionToken(who), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
