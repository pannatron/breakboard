import { handle } from "@/lib/api";
import { AppError } from "@/lib/data";
import { extractFromImage } from "@/lib/extract";

export const maxDuration = 60;

export async function POST(req: Request) {
  return handle(async () => {
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) throw new AppError("ไม่พบไฟล์รูป");
    if (file.size > 8 * 1024 * 1024) throw new AppError("รูปใหญ่เกิน 8MB");
    const mime = file.type || "image/jpeg";
    if (!/^image\/(png|jpe?g|webp|gif)$/.test(mime)) throw new AppError("รองรับ PNG, JPG, WEBP");
    try {
      return await extractFromImage(Buffer.from(await file.arrayBuffer()), mime);
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : "อ่านรูปไม่สำเร็จ", 502);
    }
  });
}
