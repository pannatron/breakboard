"use client";
// The LINE / Google / Facebook accounts the signed-in user can sign in with: attach more, or remove one.
import { useEffect, useState } from "react";
import { api, ErrorBox } from "@/components/ui";
import { SocialButtons } from "@/components/social-buttons";

type Ident = { provider: string; subject: string; display: string | null; email: string | null; picture: string | null };
const NAMES: Record<string, string> = { line: "LINE", google: "Google", facebook: "Facebook", dev: "ทดสอบ" };

export function LinkedAccounts({ linked, error: initialError }: { linked?: string | null; error?: string | null }) {
  const [d, setD] = useState<{ providers: { id: string; name: string }[]; identities: Ident[] } | null>(null);
  const [error, setError] = useState<string | null>(initialError ?? null);
  const load = () => api<{ providers: { id: string; name: string }[]; identities: Ident[] }>("/api/account/identities").then(setD).catch((e) => setError(e.message));
  useEffect(() => {
    load();
  }, []);
  if (!d) return null;
  const has = new Set(d.identities.map((i) => i.provider));
  const more = d.providers.filter((p) => !has.has(p.id));
  return (
    <div className="card space-y-3 p-5">
      <h2 className="font-semibold">บัญชีที่ใช้เข้าสู่ระบบ</h2>
      {linked && <p className="text-sm text-good">ผูกบัญชี {NAMES[linked] || linked} แล้ว ครั้งหน้ากดเข้าด้วย {NAMES[linked] || linked} ได้เลย</p>}
      {d.identities.length === 0 && <p className="text-sm text-muted">ยังไม่ได้ผูก LINE / Google / Facebook</p>}
      {d.identities.map((i) => (
        <div key={i.provider + i.subject} className="flex items-center gap-3 rounded-lg border border-line bg-panel2 p-2.5">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          {i.picture ? <img src={i.picture} alt="" className="h-8 w-8 rounded-full" /> : <span className="grid h-8 w-8 place-items-center rounded-full bg-black/30 text-xs">{(NAMES[i.provider] || "?")[0]}</span>}
          <div className="min-w-0 flex-1 text-sm">
            <div className="truncate font-semibold">{i.display || i.email || "-"}</div>
            <div className="text-xs text-muted">{NAMES[i.provider] || i.provider}</div>
          </div>
          <button
            type="button"
            className="text-xs text-muted hover:text-hit"
            onClick={async () => {
              if (!confirm(`เลิกผูก ${NAMES[i.provider] || i.provider}? จะเข้าสู่ระบบด้วยบัญชีนี้ไม่ได้อีก`)) return;
              try {
                await api("/api/account/identities", { method: "DELETE", json: { provider: i.provider, subject: i.subject } });
                load();
              } catch (e) {
                setError((e as Error).message);
              }
            }}
          >
            เลิกผูก
          </button>
        </div>
      ))}
      {more.length > 0 && <SocialButtons providers={more} mode="link" verb="ผูกกับ" />}
      <ErrorBox error={error} />
    </div>
  );
}
