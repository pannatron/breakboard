// Open a new shop after signing in with LINE / Google / Facebook (see /api/auth/.../callback).
import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { PENDING_COOKIE, readPending } from "@/lib/oauth-flow";
import { enabledProviders } from "@/lib/oauth";
import { addIdentity, createShop, findIdentity, PlatformError } from "@/lib/platform";
import { setSession } from "@/lib/session-cookie";
import { PLANS } from "@/lib/plans";

export async function GET() {
  const p = await readPending((await cookies()).get(PENDING_COOKIE)?.value);
  return NextResponse.json({
    providers: enabledProviders(),
    pending: p ? { provider: p.provider, display: p.display, email: p.email, picture: p.picture } : null,
    free: { boards: PLANS.free.boards, staff: PLANS.free.staff, ai: PLANS.free.ai },
  });
}

export async function POST(req: Request) {
  const jar = await cookies();
  const p = await readPending(jar.get(PENDING_COOKIE)?.value);
  if (!p) return NextResponse.json({ error: "หมดเวลา กรุณาเข้าสู่ระบบด้วย LINE / Google / Facebook อีกครั้ง" }, { status: 401 });
  if (await findIdentity(p.provider, p.subject)) return NextResponse.json({ error: "บัญชีนี้มีร้านอยู่แล้ว กลับไปหน้าเข้าสู่ระบบ" }, { status: 409 });
  const { name } = await req.json().catch(() => ({}));
  try {
    const shop = await createShop(String(name || ""));
    await addIdentity(p, shop.id, null);
    const res = NextResponse.json({ ok: true, shop });
    res.cookies.delete(PENDING_COOKIE);
    return setSession(res, { role: "admin", name: "admin", shop: shop.id });
  } catch (e) {
    if (e instanceof PlatformError) return NextResponse.json({ error: e.message }, { status: e.status });
    throw e;
  }
}
