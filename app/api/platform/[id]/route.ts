// Change a shop's plan, status (active / suspended), name or note.
import { handle } from "@/lib/api";
import { updateShop } from "@/lib/platform";
import { userCall } from "@/lib/users-api";
import { withShop } from "@/lib/shop";
import { audit } from "@/lib/data";

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(() =>
    userCall(async () => {
      const id = Number((await params).id);
      const b = await req.json().catch(() => ({}));
      await updateShop(id, { plan: b?.plan, status: b?.status, note: b?.note, name: b?.name });
      await withShop(1, () => audit("platform.shop", `แก้ไขร้าน #${id}: ${JSON.stringify(b).slice(0, 120)}`));
      return { ok: true };
    }),
  );
}
