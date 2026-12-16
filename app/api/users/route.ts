// The owner's list of staff accounts (admin only: /api/users is in ADMIN_ONLY).
import { handle } from "@/lib/api";
import { audit } from "@/lib/data";
import { createUser, listUsers } from "@/lib/users";
import { userCall } from "@/lib/users-api";

export async function GET() {
  return handle(() => userCall(listUsers));
}

export async function POST(req: Request) {
  return handle(() =>
    userCall(async () => {
      const b = await req.json().catch(() => ({}));
      const r = await createUser(String(b?.name || ""), b?.password ? String(b.password) : undefined, b?.note ? String(b.note) : undefined);
      await audit("user.create", `สร้างบัญชีผู้ใช้ ${r.name}`);
      // The password goes back once, so the owner can pass it on; it isn't stored as text.
      return { ok: true, ...r };
    }),
  );
}
