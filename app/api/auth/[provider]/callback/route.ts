// Back from LINE / Google / Facebook: sign in, attach the account, or go on to open a new shop.
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { SESSION_COOKIE, readSession, type Session } from "@/lib/auth";
import { appUrl, callbackUrl, providerOf } from "@/lib/oauth";
import { PENDING_COOKIE, STATE_COOKIE, packPending, readState } from "@/lib/oauth-flow";
import { addIdentity, findIdentity, readLink, shopInfo, touchIdentity, useLink, PlatformError } from "@/lib/platform";
import { setSession } from "@/lib/session-cookie";
import { withShop } from "@/lib/shop";
import { q1 } from "@/lib/db";

const secure = process.env.NODE_ENV === "production";

function back(req: Request, path: string, error?: string) {
  const url = `${appUrl(req)}${path}${error ? `${path.includes("?") ? "&" : "?"}error=${encodeURIComponent(error)}` : ""}`;
  const res = NextResponse.redirect(url);
  res.cookies.delete(STATE_COOKIE);
  return res;
}

async function staffActive(shop: number, staff: string) {
  const u = await withShop(shop, () => q1<{ active: boolean }>(`SELECT active FROM users WHERE name=$1`, [staff]));
  return !!u?.active;
}

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const p = providerOf((await params).provider);
  const sp = new URL(req.url).searchParams;
  const jar = await cookies();
  const state = await readState(sp.get("state"), jar.get(STATE_COOKIE)?.value);
  if (!p || !state || state.p !== p.id) return back(req, "/login", "การเข้าสู่ระบบหมดเวลา ลองใหม่อีกครั้ง");
  const from = state.mode === "link" ? "/account" : state.mode === "join" ? `/join/${state.token || ""}` : state.mode === "signup" ? "/signup" : "/login";
  if (sp.get("error") || !sp.get("code")) return back(req, from, "ยกเลิกการเข้าสู่ระบบ");

  let profile;
  try {
    profile = await p.profile(sp.get("code")!, callbackUrl(req, p.id));
  } catch (e) {
    console.error("oauth", p.id, e);
    return back(req, from, `เข้าสู่ระบบด้วย ${p.name} ไม่สำเร็จ ลองใหม่อีกครั้ง`);
  }

  try {
    // Attach to whoever is signed in now (the "บัญชีของฉัน" page).
    if (state.mode === "link") {
      const who = await readSession(jar.get(SESSION_COOKIE)?.value);
      if (!who) return back(req, "/login", "กรุณาเข้าสู่ระบบก่อน");
      await addIdentity(profile, who.shop, who.role === "admin" ? null : who.name);
      return back(req, `/account?linked=${p.id}`);
    }

    // A staff member's link from the owner.
    if (state.mode === "join") {
      const link = await readLink(state.token || "");
      if (!link) return back(req, "/login", "ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่จากเจ้าของร้าน");
      if ((await shopInfo(link.shop_id))?.status !== "active") return back(req, "/login", "ร้านนี้ถูกระงับการใช้งาน");
      if (!(await staffActive(link.shop_id, link.staff))) return back(req, "/login", "บัญชีนี้ถูกปิดอยู่");
      await addIdentity(profile, link.shop_id, link.staff);
      await useLink(link.token);
      return setSession(back(req, "/"), { role: "staff", name: link.staff, shop: link.shop_id });
    }

    // Sign in: a known account goes straight to its shop.
    const ident = await findIdentity(profile.provider, profile.subject);
    if (ident) {
      const shop = await shopInfo(ident.shop_id);
      if (!shop || shop.status !== "active") return back(req, "/login", "ร้านนี้ถูกระงับการใช้งาน ติดต่อผู้ดูแลระบบ");
      if (ident.staff && !(await staffActive(ident.shop_id, ident.staff))) return back(req, "/login", "บัญชีนี้ถูกปิดอยู่ ติดต่อเจ้าของร้าน");
      await touchIdentity(profile);
      const who: Session = ident.staff ? { role: "staff", name: ident.staff, shop: ident.shop_id } : { role: "admin", name: "admin", shop: ident.shop_id };
      return setSession(back(req, state.next || "/"), who);
    }

    // New here: name the shop next.
    const res = back(req, `/signup/shop${state.mode === "login" ? "?new=1" : ""}`);
    res.cookies.set(PENDING_COOKIE, await packPending(profile), { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: 20 * 60 });
    return res;
  } catch (e) {
    if (e instanceof PlatformError) return back(req, from, e.message);
    console.error("oauth callback", e);
    return back(req, from, "เกิดข้อผิดพลาด ลองใหม่อีกครั้ง");
  }
}
