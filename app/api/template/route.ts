import { TEMPLATE_CSV } from "@/lib/extract";

export async function GET() {
  return new Response("﻿" + TEMPLATE_CSV, {
    headers: {
      "content-type": "text/csv; charset=utf-8",
      "content-disposition": 'attachment; filename="breakboard-template.csv"',
    },
  });
}
