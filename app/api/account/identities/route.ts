// The LINE / Google / Facebook accounts attached to the signed-in user (owner or staff).
import { cookies } from "next/headers";
import { handle } from "@/lib/api";
import { AppError, audit } from "@/lib/data";
import { SESSION_COOKIE, readSession } from "@/lib/auth";
import { identitiesOf, removeIdentity } from "@/lib/platform";
import { enabledProviders } from "@/lib/oauth";

async function who() {
  const w = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
  if (!w) throw new AppError("กรุณาเข้าสู่ระบบ", 401);
  return w;
}

export async function GET() {
  return handle(async () => {
    const w = await who();
    const list = await identitiesOf(w.shop, w.role === "admin" ? null : w.name);
    return {
      providers: enabledProviders(),
      identities: list.map((i) => ({ provider: i.provider, subject: i.subject, display: i.display, email: i.email, picture: i.picture })),
    };
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    const w = await who();
    const b = await req.json().catch(() => ({}));
    const staff = w.role === "admin" ? null : w.name;
    const list = await identitiesOf(w.shop, staff);
    // Owners of shops other than the original one have no password: keep at least one way in.
    if (w.role === "admin" && w.shop !== 1 && list.length <= 1) throw new AppError("ต้องเหลืออย่างน้อย 1 บัญชีไว้เข้าสู่ระบบ");
    await removeIdentity(w.shop, staff, String(b?.provider || ""), String(b?.subject || ""));
    await audit("user.unlink", `ยกเลิกการผูกบัญชี ${b?.provider}`);
    return { ok: true };
  });
}
