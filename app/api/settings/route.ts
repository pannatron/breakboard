import { AppError } from "@/lib/data";
import { handle } from "@/lib/api";
import { getLook, setSetting } from "@/lib/settings";
import { audit } from "@/lib/data";

export async function GET() {
  return handle(async () => getLook());
}

// { image?: dataURL | null, opacity?: number, pattern?: boolean }
export async function PUT(req: Request) {
  return handle(async () => {
    const b = await req.json();
    if (b.image !== undefined) {
      if (b.image === null) {
        await setSetting("bg_image", null);
        await setSetting("bg_version", null);
        await audit("settings.bg", "ลบรูปพื้นหลังร้าน");
      } else {
        if (typeof b.image !== "string" || !/^data:image\/(jpeg|png|webp);base64,/.test(b.image)) throw new AppError("ไฟล์รูปไม่ถูกต้อง");
        if (b.image.length > 3_000_000) throw new AppError("รูปใหญ่เกินไป ลองรูปที่เล็กกว่านี้");
        await setSetting("bg_image", b.image);
        await setSetting("bg_version", String(Date.now()));
        await audit("settings.bg", "เปลี่ยนรูปพื้นหลังร้าน");
      }
    }
    if (b.opacity != null) await setSetting("bg_opacity", String(Math.min(60, Math.max(3, Math.round(Number(b.opacity))))));
    if (b.pattern != null) await setSetting("bg_pattern", b.pattern ? "on" : "off");
    return getLook();
  });
}
