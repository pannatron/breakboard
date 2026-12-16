// Setting the sign-in cookie (password login, LINE / Google / Facebook, a new shop).
import type { NextResponse } from "next/server";
import { SESSION_COOKIE, sessionToken, type Session } from "./auth";

export async function setSession(res: NextResponse, who: Session) {
  res.cookies.set(SESSION_COOKIE, await sessionToken(who), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return res;
}
