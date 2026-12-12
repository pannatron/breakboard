import { AppError, audit } from "@/lib/data";
import { handle } from "@/lib/api";
import { addBgImage, getLook, removeBgImage, setSetting } from "@/lib/settings";

export async function GET() {
  return handle(async () => getLook());
}

// { add?: dataURL, remove?: id, opacity?: number, interval?: number, pattern?: boolean }
export async function PUT(req: Request) {
  return handle(async () => {
    const b = await req.json();
    if (b.add !== undefined) {
      if (typeof b.add !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(b.add)) throw new AppError("ไฟล์รูปไม่ถูกต้อง");
      if (b.add.length > 3_000_000) throw new AppError("รูปใหญ่เกินไป ลองรูปที่เล็กกว่านี้");
      if ((await getLook()).images.length >= 20) throw new AppError("ใส่รูปพื้นหลังได้สูงสุด 20 รูป");
      await addBgImage(b.add);
      await audit("settings.bg", "เพิ่มรูปพื้นหลังร้าน");
    }
    if (b.remove) {
      await removeBgImage(String(b.remove));
      await audit("settings.bg", "ลบรูปพื้นหลังร้าน");
    }
    if (b.opacity != null) await setSetting("bg_opacity", String(Math.min(60, Math.max(3, Math.round(Number(b.opacity))))));
    if (b.interval != null) await setSetting("bg_interval", String(Math.min(120, Math.max(4, Math.round(Number(b.interval))))));
    if (b.pattern != null) await setSetting("bg_pattern", b.pattern ? "on" : "off");
    return getLook();
  });
}
