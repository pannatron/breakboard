import { handle } from "@/lib/api";
import { AppError } from "@/lib/data";
import { draftFromRows, rowsFromFile } from "@/lib/extract";

export async function POST(req: Request) {
  return handle(async () => {
    const form = await req.formData();
    const file = form.get("file");
    const text = form.get("text");
    if (typeof text === "string" && text.trim()) {
      const Papa = (await import("papaparse")).default;
      const delim = text.includes("\t") ? "\t" : ",";
      return draftFromRows(Papa.parse<string[]>(text.trim(), { delimiter: delim }).data);
    }
    if (!(file instanceof File)) throw new AppError("ไม่พบไฟล์ตาราง");
    try {
      return draftFromRows(await rowsFromFile(Buffer.from(await file.arrayBuffer()), file.name));
    } catch (e) {
      throw new AppError(e instanceof Error ? e.message : "อ่านตารางไม่สำเร็จ");
    }
  });
}
