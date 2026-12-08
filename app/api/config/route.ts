import { json } from "@/lib/api";
import { authEnabled } from "@/lib/auth";
import { aiProvider } from "@/lib/extract";

export async function GET() {
  return json({
    ai: aiProvider(),
    auth: authEnabled(),
    db: process.env.DATABASE_URL || process.env.POSTGRES_URL ? "postgres" : "pglite",
  });
}
