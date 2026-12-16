// What a staff member's link is for (shop and account name), for the /join page.
import { NextResponse } from "next/server";
import { readLink } from "@/lib/platform";
import { enabledProviders } from "@/lib/oauth";

export async function GET(_req: Request, { params }: { params: Promise<{ token: string }> }) {
  const l = await readLink((await params).token);
  if (!l) return NextResponse.json({ error: "ลิงก์นี้หมดอายุหรือถูกใช้ไปแล้ว ขอลิงก์ใหม่จากเจ้าของร้าน" }, { status: 404 });
  return NextResponse.json({ shop: l.shop_name, staff: l.staff, providers: enabledProviders() });
}
