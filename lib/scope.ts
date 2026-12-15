// Whose data a request may see. Each staff account (STAFF_ACCOUNTS) has its own boards, players,
// payments, reports and log, like a separate shop; the owner (admin) sees everyone's, optionally
// narrowed with the "bb_view" cookie (all / admin / a staff name).
import { cookies, headers } from "next/headers";
import { USER_HEADER } from "./user-header";

export type Scope = {
  /** Logged-in user: "admin" or a staff name. */
  me: string;
  admin: boolean;
  /** Owner to list (null = everyone, admin only). */
  view: string | null;
};

export const VIEW_COOKIE = "bb_view";

export async function scope(): Promise<Scope> {
  let me = "admin";
  try {
    // proxy.ts always sets this for logged-in requests and strips any copy sent by the browser.
    // Without it the request is a public page (signed report link) or local dev without a password.
    me = (await headers()).get(USER_HEADER) || "admin";
  } catch {
    // Outside a request (scripts): full access.
  }
  const admin = me === "admin";
  let view: string | null = me;
  if (admin) {
    try {
      const v = (await cookies()).get(VIEW_COOKIE)?.value;
      view = v && v !== "all" ? v : null;
    } catch {
      view = null;
    }
  }
  return { me, admin, view };
}
