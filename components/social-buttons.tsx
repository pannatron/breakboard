"use client";
// "เข้าด้วย LINE / Google / Facebook" buttons. Each goes to /api/auth/<provider>?mode=...
type P = { id: string; name: string };

const LOOK: Record<string, { bg: string; fg: string; mark: string }> = {
  line: { bg: "#06C755", fg: "#fff", mark: "LINE" },
  google: { bg: "#ffffff", fg: "#1f1f1f", mark: "G" },
  facebook: { bg: "#1877F2", fg: "#fff", mark: "f" },
  dev: { bg: "#444", fg: "#fff", mark: "🧪" },
};

export function SocialButtons({ providers, mode, token, next, verb = "เข้าด้วย" }: { providers: P[]; mode: "login" | "signup" | "link" | "join"; token?: string; next?: string; verb?: string }) {
  if (!providers.length) return null;
  return (
    <div className="space-y-2">
      {providers.map((p) => {
        const l = LOOK[p.id] || LOOK.dev;
        const qs = new URLSearchParams({ mode, ...(token ? { token } : {}), ...(next ? { next } : {}) });
        return (
          <a
            key={p.id}
            href={`/api/auth/${p.id}?${qs}`}
            className="flex w-full items-center justify-center gap-2 rounded-lg px-4 py-2.5 font-semibold shadow transition hover:brightness-110"
            style={{ background: l.bg, color: l.fg }}
          >
            <span className="grid min-w-6 place-items-center rounded px-1 text-sm font-black" style={{ border: `2px solid ${l.fg}` }}>
              {l.mark}
            </span>
            {verb} {p.name}
          </a>
        );
      })}
    </div>
  );
}
