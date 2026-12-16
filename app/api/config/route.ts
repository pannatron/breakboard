import { cookies } from "next/headers";
import { json } from "@/lib/api";
import { SESSION_COOKIE, authEnabled, readSession } from "@/lib/auth";
import { userNames } from "@/lib/users";
import { VIEW_COOKIE } from "@/lib/scope";
import { aiProvider } from "@/lib/extract";

export async function GET() {
  const who = authEnabled() ? await readSession((await cookies()).get(SESSION_COOKIE)?.value) : { role: "admin", name: "admin" };
  return json({
    ai: aiProvider(),
    auth: authEnabled(),
    db: process.env.DATABASE_URL || process.env.POSTGRES_URL ? "postgres" : "pglite",
    role: who?.role ?? null,
    user: who?.name ?? null,
    // The owner can look at one staff account's boards at a time, or everyone's.
    users: who?.role === "admin" ? ["admin", ...(await userNames().catch(() => []))] : undefined,
    view: who?.role === "admin" ? (await cookies()).get(VIEW_COOKIE)?.value || "all" : who?.name ?? null,
  });
}
