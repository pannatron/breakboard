import { NextResponse } from "next/server";
import { type Session } from "@/lib/auth";
import { checkLogin } from "@/lib/users";
import { shopInfo } from "@/lib/platform";
import { withShop } from "@/lib/shop";
import { setSession } from "@/lib/session-cookie";

export async function POST(req: Request) {
  const { username, password, shop: rawShop } = await req.json().catch(() => ({}));
  const user = String(username || "").trim().toLowerCase();
  const pass = String(password || "");
  const admin = process.env.ADMIN_PASSWORD;
  // Staff of another shop type its number ("รหัสร้าน"); left empty = the original shop.
  const code = String(rawShop ?? "").trim().replace(/^#/, "");
  const shop = code ? (/^\d{1,9}$/.test(code) ? Number(code) : 0) : 1;
  const info = shop ? await shopInfo(shop).catch(() => null) : null;
  let who: Session | null = null;
  if (info?.status === "suspended") return NextResponse.json({ error: "ร้านนี้ถูกระงับการใช้งาน ติดต่อผู้ดูแลระบบ" }, { status: 403 });
  if (info) {
    // Owner of the original shop: user name left empty (or "admin") with ADMIN_PASSWORD.
    // Staff: an account from the shop's "บัญชีผู้ใช้" page. Owners of other shops sign in with LINE / Google / Facebook.
    if (shop === 1 && (!user || user === "admin") && admin && pass === admin) who = { role: "admin", name: "admin", shop: 1 };
    else if (user && user !== "admin" && pass) {
      const name = await withShop(shop, () => checkLogin(user, pass)).catch((e) => {
        console.error("login", e);
        return null;
      });
      if (name) who = { role: "staff", name, shop };
    }
  }
  if (!who) {
    await new Promise((r) => setTimeout(r, 600));
    return NextResponse.json({ error: code ? "รหัสร้าน ชื่อผู้ใช้ หรือรหัสผ่านไม่ถูกต้อง" : "ชื่อผู้ใช้หรือรหัสผ่านไม่ถูกต้อง" }, { status: 401 });
  }
  return setSession(NextResponse.json({ ok: true, role: who.role }), who);
}
