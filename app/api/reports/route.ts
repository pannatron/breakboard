import { handle } from "@/lib/api";
import { currentMonth } from "@/lib/calc";
import { monthlyReport } from "@/lib/data";

const csvCell = (v: unknown) => {
  const s = v == null ? "" : String(v);
  return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
};

export async function GET(req: Request) {
  return handle(async () => {
    const sp = new URL(req.url).searchParams;
    const month = sp.get("month") || currentMonth();
    const report = await monthlyReport(month);
    if (sp.get("format") !== "csv") return report;
    const rows: unknown[][] = [
      ["เวลา", "กระดาน", "ผู้เล่น", "SP", "ราคาเต็ม", "เก็บจริง", "โปร", "หมายเหตุ"],
      ...report.turns.map((t) => [
        new Date(t.created_at).toLocaleString("th-TH", { timeZone: "Asia/Bangkok" }),
        t.board_name,
        t.player_name,
        t.sp_count,
        t.list_amount,
        t.charged_amount,
        t.promo_label || "",
        t.note || "",
      ]),
      [],
      ["ผู้เล่น", "SP", "จ่าย", "รับเงินคืน", "มูลค่าการ์ดที่ได้", "สุทธิ", "โดนรางวัล"],
      ...report.players.map((p) => [p.player_name, p.sp, p.spent, p.cashBack, p.goods, p.net, p.hits]),
    ];
    const csv = "﻿" + rows.map((r) => r.map(csvCell).join(",")).join("\n");
    return new Response(csv, {
      headers: {
        "content-type": "text/csv; charset=utf-8",
        "content-disposition": `attachment; filename="breakboard-${month}.csv"`,
      },
    });
  });
}
