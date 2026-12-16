// The short-lived signed cookies used while signing in with LINE / Google / Facebook.
import { sign, verify } from "./auth";
import type { Profile } from "./platform";

export const STATE_COOKIE = "bb_oauth";
export const PENDING_COOKIE = "bb_pending";
const STATE_MS = 10 * 60 * 1000;
const PENDING_MS = 20 * 60 * 1000;

/** login: sign in (or start a shop if new) · signup: same, from the sign-up page · link: attach to the signed-in user · join: a staff link */
export type Mode = "login" | "signup" | "link" | "join";
export type State = { p: string; mode: Mode; token?: string; next?: string; n: string; t: number };

export const newNonce = () => [...crypto.getRandomValues(new Uint8Array(12))].map((x) => x.toString(16).padStart(2, "0")).join("");

export const packState = (s: State) => sign(JSON.stringify(s));

export async function readState(raw: string | null, nonce: string | undefined): Promise<State | null> {
  const v = await verify(raw);
  if (!v) return null;
  try {
    const s = JSON.parse(v) as State;
    if (!nonce || s.n !== nonce || Date.now() - s.t > STATE_MS) return null;
    return s;
  } catch {
    return null;
  }
}

/** Someone signed in with a social account that has no shop yet: kept until they name their shop. */
export const packPending = (p: Profile) => sign(JSON.stringify({ ...p, t: Date.now() }));

export async function readPending(raw: string | undefined): Promise<Profile | null> {
  const v = await verify(raw);
  if (!v) return null;
  try {
    const p = JSON.parse(v) as Profile & { t: number };
    if (Date.now() - p.t > PENDING_MS) return null;
    return { provider: p.provider, subject: p.subject, display: p.display, email: p.email, picture: p.picture };
  } catch {
    return null;
  }
}

/** Only paths on this site. */
export const safeNext = (n: unknown) => (typeof n === "string" && /^\/(?!\/)[^\s\\]*$/.test(n) ? n : "/");
