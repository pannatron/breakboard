// Reset a password, close/reopen an account, or change its note (admin only).
import { handle } from "@/lib/api";
import { AppError, audit } from "@/lib/data";
import { q1 } from "@/lib/db";
import { checkName, deleteUser, setActive, setNote, setPassword } from "@/lib/users";
import { userCall } from "@/lib/users-api";
import { createLink, identitiesOf, removeIdentity, removeStaffIdentities } from "@/lib/platform";
import { currentShop } from "@/lib/shop";
import { appUrl } from "@/lib/oauth";

export async function PATCH(req: Request, { params }: { params: Promise<{ name: string }> }) {
  return handle(() =>
    userCall(async () => {
      const name = checkName(decodeURIComponent((await params).name));
      const b = await req.json().catch(() => ({}));
      // A link the staff member opens to attach their LINE / Google / Facebook account.
      if (b?.link) {
        if (!(await q1(`SELECT 1 FROM users WHERE name=$1`, [name]))) throw new AppError("ไม่พบบัญชีนี้", 404);
        const l = await createLink(await currentShop(), name);
        return { ok: true, url: `${appUrl(req)}/join/${l.token}`, days: l.days };
      }
      if (b?.unlink) {
        await removeIdentity(await currentShop(), name, String(b.unlink.provider), String(b.unlink.subject));
        await audit("user.unlink", `ยกเลิกการผูกบัญชี ${b.unlink.provider} ของ ${name}`);
        return { ok: true };
      }
      if (b?.reset) {
        const r = await setPassword(name, b.password ? String(b.password) : undefined);
        await audit("user.password", `ตั้งรหัสผ่านใหม่ให้ ${name}`);
        return { ok: true, ...r };
      }
      if (typeof b?.active === "boolean") {
        await setActive(name, b.active);
        await audit("user.active", `${b.active ? "เปิด" : "ปิด"}บัญชี ${name}`);
      }
      if (typeof b?.note === "string") await setNote(name, b.note);
      return { ok: true };
    }),
  );
}

/** The social accounts attached to this staff account. */
export async function GET(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  return handle(() =>
    userCall(async () => {
      const name = checkName(decodeURIComponent((await params).name));
      return { identities: (await identitiesOf(await currentShop(), name)).map((i) => ({ provider: i.provider, subject: i.subject, display: i.display, email: i.email })) };
    }),
  );
}

export async function DELETE(_req: Request, { params }: { params: Promise<{ name: string }> }) {
  return handle(() =>
    userCall(async () => {
      const name = checkName(decodeURIComponent((await params).name));
      await deleteUser(name);
      await removeStaffIdentities(await currentShop(), name);
      await audit("user.delete", `ลบบัญชีผู้ใช้ ${name} (ข้อมูลกระดาน/ผู้เล่นยังอยู่)`);
      return { ok: true };
    }),
  );
}
