// Sign in with LINE, Google or Facebook (OAuth 2 authorization code flow, no extra library).
// Each provider is on when its keys are set on the server:
//   LINE:     LINE_CHANNEL_ID, LINE_CHANNEL_SECRET   (LINE Developers → LINE Login channel)
//   Google:   GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET (Google Cloud → OAuth client, Web application)
//   Facebook: FACEBOOK_APP_ID, FACEBOOK_APP_SECRET   (Meta for Developers → Facebook Login)
// Callback URL to register with each: <APP_URL>/api/auth/<line|google|facebook>/callback
import type { Profile } from "./platform";

export type ProviderId = "line" | "google" | "facebook" | "dev";

type Provider = {
  id: ProviderId;
  name: string;
  enabled: () => boolean;
  authUrl: (redirect: string, state: string) => string;
  profile: (code: string, redirect: string) => Promise<Profile>;
};

const FB = "v21.0";

async function postForm(url: string, body: Record<string, string>) {
  const r = await fetch(url, { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(body) });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`token ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return j as Record<string, string>;
}

async function getJson(url: string, token: string) {
  const r = await fetch(url, { headers: { authorization: `Bearer ${token}` } });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`profile ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
  return j as Record<string, unknown>;
}

const str = (v: unknown) => (typeof v === "string" && v ? v : null);

export const PROVIDERS: Record<ProviderId, Provider> = {
  line: {
    id: "line",
    name: "LINE",
    enabled: () => !!(process.env.LINE_CHANNEL_ID && process.env.LINE_CHANNEL_SECRET),
    authUrl: (redirect, state) =>
      `https://access.line.me/oauth2/v2.1/authorize?${new URLSearchParams({ response_type: "code", client_id: process.env.LINE_CHANNEL_ID!, redirect_uri: redirect, state, scope: "profile openid" })}`,
    profile: async (code, redirect) => {
      const t = await postForm("https://api.line.me/oauth2/v2.1/token", {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirect,
        client_id: process.env.LINE_CHANNEL_ID!,
        client_secret: process.env.LINE_CHANNEL_SECRET!,
      });
      const p = await getJson("https://api.line.me/v2/profile", t.access_token);
      return { provider: "line", subject: String(p.userId), display: str(p.displayName), email: null, picture: str(p.pictureUrl) };
    },
  },
  google: {
    id: "google",
    name: "Google",
    enabled: () => !!(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    authUrl: (redirect, state) =>
      `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({ response_type: "code", client_id: process.env.GOOGLE_CLIENT_ID!, redirect_uri: redirect, state, scope: "openid email profile", prompt: "select_account" })}`,
    profile: async (code, redirect) => {
      const t = await postForm("https://oauth2.googleapis.com/token", {
        grant_type: "authorization_code",
        code,
        redirect_uri: redirect,
        client_id: process.env.GOOGLE_CLIENT_ID!,
        client_secret: process.env.GOOGLE_CLIENT_SECRET!,
      });
      const p = await getJson("https://openidconnect.googleapis.com/v1/userinfo", t.access_token);
      return { provider: "google", subject: String(p.sub), display: str(p.name), email: str(p.email), picture: str(p.picture) };
    },
  },
  facebook: {
    id: "facebook",
    name: "Facebook",
    enabled: () => !!(process.env.FACEBOOK_APP_ID && process.env.FACEBOOK_APP_SECRET),
    authUrl: (redirect, state) =>
      `https://www.facebook.com/${FB}/dialog/oauth?${new URLSearchParams({ response_type: "code", client_id: process.env.FACEBOOK_APP_ID!, redirect_uri: redirect, state, scope: "public_profile" })}`,
    profile: async (code, redirect) => {
      const t = await fetch(
        `https://graph.facebook.com/${FB}/oauth/access_token?${new URLSearchParams({ client_id: process.env.FACEBOOK_APP_ID!, client_secret: process.env.FACEBOOK_APP_SECRET!, redirect_uri: redirect, code })}`
      ).then(async (r) => {
        const j = await r.json().catch(() => ({}));
        if (!r.ok) throw new Error(`token ${r.status}: ${JSON.stringify(j).slice(0, 200)}`);
        return j as Record<string, string>;
      });
      const p = await getJson(`https://graph.facebook.com/${FB}/me?fields=id,name,picture.type(large)`, t.access_token);
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      const pic = (p.picture as any)?.data?.url;
      return { provider: "facebook", subject: String(p.id), display: str(p.name), email: null, picture: str(pic) };
    },
  },
  // Local testing only (BB_DEV_OAUTH=1, never in production): "signs in" as whoever you type.
  dev: {
    id: "dev",
    name: "ทดสอบ (dev)",
    enabled: () => process.env.NODE_ENV !== "production" && process.env.BB_DEV_OAUTH === "1",
    authUrl: (redirect, state) => `${redirect}?${new URLSearchParams({ state, code: `dev-${Date.now().toString(36)}` })}`,
    profile: async (code) => ({ provider: "dev", subject: code, display: `ทดสอบ ${code.slice(-4)}`, email: null, picture: null }),
  },
};

export const providerOf = (id: string): Provider | null => (id in PROVIDERS && PROVIDERS[id as ProviderId].enabled() ? PROVIDERS[id as ProviderId] : null);

/** The providers that are set up, for the login and sign-up pages. */
export const enabledProviders = () => Object.values(PROVIDERS).filter((p) => p.enabled()).map((p) => ({ id: p.id, name: p.name }));

/** This site's public address: APP_URL, or what the request came in on (Render passes x-forwarded-*). */
export function appUrl(req: Request) {
  if (process.env.APP_URL) return process.env.APP_URL.replace(/\/+$/, "");
  const host = req.headers.get("x-forwarded-host") || req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") || new URL(req.url).protocol.replace(":", "");
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export const callbackUrl = (req: Request, p: ProviderId) => `${appUrl(req)}/api/auth/${p}/callback`;
