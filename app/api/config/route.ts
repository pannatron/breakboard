import { cookies } from "next/headers";
import { json } from "@/lib/api";
import { SESSION_COOKIE, authEnabled, isPlatformAdmin, readSession, type SessionInfo } from "@/lib/auth";
import { userNames } from "@/lib/users";
import { VIEW_COOKIE } from "@/lib/scope";
import { aiProvider } from "@/lib/extract";
import { PLANS } from "@/lib/plans";
import { shopInfo } from "@/lib/platform";

export async function GET() {
  let who: SessionInfo | null = null;
  if (authEnabled()) who = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  else {
    const s = await shopInfo(1).catch(() => null);
    who = { role: "admin", name: "admin", shop: 1, plan: s?.plan.id ?? "unlimited", shopName: s?.name ?? "ร้านหลัก" };
  }
  const plan = who ? PLANS[who.plan] : null;
  return json({
    ai: aiProvider(),
    auth: authEnabled(),
    db: process.env.DATABASE_URL || process.env.POSTGRES_URL ? "postgres" : "pglite",
    role: who?.role ?? null,
    user: who?.name ?? null,
    shop: who ? { id: who.shop, name: who.shopName } : null,
    plan: plan ? { id: plan.id, name: plan.name, boards: Number.isFinite(plan.boards) ? plan.boards : null, staff: Number.isFinite(plan.staff) ? plan.staff : null, ai: plan.ai } : null,
    platform: isPlatformAdmin(who),
    // The owner can look at one staff account's boards at a time, or everyone's.
    users: who?.role === "admin" ? ["admin", ...(await userNames().catch(() => []))] : undefined,
    view: who?.role === "admin" ? (await cookies()).get(VIEW_COOKIE)?.value || "all" : who?.name ?? null,
  });
}
