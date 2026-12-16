// The signed-in staff member changes their own password. The owner's password is ADMIN_PASSWORD
// on the server, so it is changed there.
import { cookies } from "next/headers";
import { handle } from "@/lib/api";
import { AppError, audit } from "@/lib/data";
import { SESSION_COOKIE, readSession, sessionToken } from "@/lib/auth";
import { changeOwnPassword } from "@/lib/users";
import { userCall } from "@/lib/users-api";

export async function POST(req: Request) {
  return handle(() =>
    userCall(async () => {
      const who = await readSession((await cookies()).get(SESSION_COOKIE)?.value);
      if (!who) throw new AppError("กรุณาเข้าสู่ระบบ", 401);
      if (who.role === "admin") throw new AppError(who.shop === 1 ? "รหัสของเจ้าของร้านตั้งที่ ADMIN_PASSWORD บนเซิร์ฟเวอร์ (Render)" : "เจ้าของร้านเข้าระบบด้วย LINE / Google / Facebook ไม่มีรหัสผ่าน");
      const b = await req.json().catch(() => ({}));
      await changeOwnPassword(who.name, String(b?.current || ""), String(b?.next || ""));
      await audit("user.password", `${who.name} เปลี่ยนรหัสผ่านของตัวเอง`);
      // Other devices are logged out; this one gets a fresh session.
      (await cookies()).set(SESSION_COOKIE, await sessionToken(who), {
        httpOnly: true,
        sameSite: "lax",
        secure: process.env.NODE_ENV === "production",
        path: "/",
        maxAge: 60 * 60 * 24 * 30,
      });
      return { ok: true };
    }),
  );
}
