// Start signing in with LINE / Google / Facebook: ?mode=login|signup|link|join (&token= for join, &next=).
import { NextResponse } from "next/server";
import { callbackUrl, providerOf } from "@/lib/oauth";
import { STATE_COOKIE, newNonce, packState, safeNext, type Mode } from "@/lib/oauth-flow";

export async function GET(req: Request, { params }: { params: Promise<{ provider: string }> }) {
  const p = providerOf((await params).provider);
  const sp = new URL(req.url).searchParams;
  if (!p) return NextResponse.redirect(new URL(`/login?error=${encodeURIComponent("ช่องทางนี้ยังไม่ได้เปิดใช้")}`, req.url));
  const mode = (["login", "signup", "link", "join"].includes(sp.get("mode") || "") ? sp.get("mode") : "login") as Mode;
  const n = newNonce();
  const state = await packState({ p: p.id, mode, token: sp.get("token") || undefined, next: safeNext(sp.get("next")), n, t: Date.now() });
  const res = NextResponse.redirect(p.authUrl(callbackUrl(req, p.id), state));
  res.cookies.set(STATE_COOKIE, n, { httpOnly: true, sameSite: "lax", secure: process.env.NODE_ENV === "production", path: "/", maxAge: 600 });
  return res;
}
