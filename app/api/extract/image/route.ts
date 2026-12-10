import { handle } from "@/lib/api";
import { AppError } from "@/lib/data";
import { extractFromImages } from "@/lib/extract";

export const maxDuration = 60;

export async function POST(req: Request) {
  return handle(async () => {
    const form = await req.formData();
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (!files.length) throw new AppError("ไม่พบไฟล์รูป");
    if (files.length > 4) throw new AppError("ส่งได้ไม่เกิน 4 รูปต่อครั้ง");
    const images = [];
    for (const file of files) {
      if (file.size > 8 * 1024 * 1024) throw new AppError(`รูป ${file.name} ใหญ่เกิน 8MB`);
      const mime = file.type || "image/jpeg";
      if (!/^image\/(png|jpe?g|webp|gif)$/.test(mime)) throw new AppError("รองรับ PNG, JPG, WEBP");
      images.push({ bytes: Buffer.from(await file.arrayBuffer()), mimeType: mime });
    }
    try {
      return await extractFromImages(images);
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : "อ่านรูปไม่สำเร็จ", 502);
    }
  });
}
