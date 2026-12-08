import { NextResponse } from "next/server";
import { AppError } from "./data";

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status });
}

export async function handle(fn: () => Promise<unknown>) {
  try {
    const out = await fn();
    return out instanceof Response ? out : json(out ?? { ok: true });
  } catch (e) {
    if (e instanceof AppError) return json({ error: e.message }, e.status);
    console.error(e);
    const msg = e instanceof Error ? e.message : "เกิดข้อผิดพลาด";
    return json({ error: msg }, 500);
  }
}

export const idParam = async (params: Promise<{ id: string }>) => {
  const { id } = await params;
  const n = Number(id);
  if (!Number.isInteger(n) || n <= 0) throw new AppError("รหัสไม่ถูกต้อง", 400);
  return n;
};
