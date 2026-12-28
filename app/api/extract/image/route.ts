import { handle } from "@/lib/api";
import { AppError } from "@/lib/data";
import { extractFromImages } from "@/lib/extract";

export const maxDuration = 60;

export async function POST(req: Request) {
  return handle(async () => {
    const form = await req.formData();
    const files = form.getAll("file").filter((f): f is File => f instanceof File);
    if (!files.length) throw new AppError("ไม่พบไฟล์");
    if (files.length > 4) throw new AppError("ส่งได้ไม่เกิน 4 ไฟล์ต่อครั้ง");
    const images = [];
    for (const file of files) {
      if (file.size > 8 * 1024 * 1024) throw new AppError(`ไฟล์ ${file.name} ใหญ่เกิน 8MB`);
      const bytes = Buffer.from(await file.arrayBuffer());
      // Some browsers send a PDF with no type: go by its first bytes.
      const pdf = bytes.subarray(0, 1024).includes("%PDF-");
      const mime = pdf ? "application/pdf" : file.type || "image/jpeg";
      if (!pdf && !/^image\/(png|jpe?g|webp|gif)$/.test(mime)) throw new AppError("รองรับ PDF, PNG, JPG, WEBP");
      images.push({ bytes, mimeType: mime });
    }
    try {
      return await extractFromImages(images);
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : "อ่านไฟล์ไม่สำเร็จ", 502);
    }
  });
}
