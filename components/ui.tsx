"use client";
import { useEffect, useRef, useState, type ReactNode } from "react";
import type { RiskLevel } from "@/lib/calc";

let roleCache: Promise<"admin" | "staff" | null> | null = null;
/** Who is signed in: "admin" (owner) or "staff". Staff can't use the poster tools yet. */
export function useRole() {
  const [role, setRole] = useState<"admin" | "staff" | null>(null);
  useEffect(() => {
    roleCache ||= api<{ role: "admin" | "staff" | null }>("/api/config").then((c) => c.role).catch(() => null);
    roleCache.then(setRole);
  }, []);
  return { role, isAdmin: role === "admin" };
}

export async function api<T = unknown>(url: string, init?: RequestInit & { json?: unknown }): Promise<T> {
  const { json, ...rest } = init || {};
  const res = await fetch(url, {
    ...rest,
    headers: json !== undefined ? { "content-type": "application/json", ...(rest.headers || {}) } : rest.headers,
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  if (res.status === 401) {
    location.href = `/login?next=${encodeURIComponent(location.pathname)}`;
    throw new Error("กรุณาเข้าสู่ระบบ");
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error((data as { error?: string }).error || `เกิดข้อผิดพลาด (${res.status})`);
  return data as T;
}

/** Counts the first number in a text like "363,600 ฿" up to its value when it appears or changes. */
export function CountUp({ text }: { text: string }) {
  const m = text.match(/-?[\d,]+/);
  const target = m ? Number(m[0].replace(/,/g, "")) : NaN;
  const [shown, setShown] = useState(target);
  const from = useRef(0);
  useEffect(() => {
    if (!Number.isFinite(target)) return;
    if (typeof window !== "undefined" && window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return setShown(target);
    const start = performance.now(), a = from.current, dur = 650;
    let raf = 0;
    const tick = (t: number) => {
      const k = Math.min(1, (t - start) / dur);
      setShown(Math.round(a + (target - a) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) raf = requestAnimationFrame(tick);
      else from.current = target;
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [target]);
  if (!m || !Number.isFinite(target)) return <>{text}</>;
  return <>{text.replace(m[0], shown.toLocaleString("en-US"))}</>;
}

export function Stat({ label, value, sub, tone }: { label: string; value: ReactNode; sub?: ReactNode; tone?: "good" | "bad" | "gold" }) {
  const color = tone === "good" ? "text-good" : tone === "bad" ? "text-hit" : tone === "gold" ? "text-gold" : "text-white";
  return (
    <div className="card px-4 py-3">
      <div className="text-xs text-muted">{label}</div>
      <div className={`num mt-1 font-[family-name:var(--font-display)] text-2xl font-bold ${color}`}>
        {typeof value === "string" ? <CountUp text={value} /> : value}
      </div>
      {sub != null && <div className="num mt-0.5 text-xs text-muted">{sub}</div>}
    </div>
  );
}

const RISK = {
  low: { label: "ความเสี่ยงต่ำ", cls: "bg-good/15 text-good border-good/40" },
  medium: { label: "ความเสี่ยงปานกลาง", cls: "bg-warn/15 text-warn border-warn/40" },
  high: { label: "ความเสี่ยงสูง", cls: "bg-hit/15 text-hit border-hit/40" },
};
export function RiskBadge({ risk }: { risk: RiskLevel }) {
  const r = RISK[risk];
  return <span className={`inline-flex rounded-full border px-2.5 py-0.5 text-xs font-medium ${r.cls}`}>{r.label}</span>;
}

const HEAT = {
  hot: { label: "กระดานร้อน · น่าเล่น", cls: "text-hit" },
  normal: { label: "ปกติ", cls: "text-gold" },
  cold: { label: "กระดานเย็น · ขายยาก", cls: "text-sky-400" },
};
export function HeatTag({ heat }: { heat: string }) {
  const h = HEAT[heat as keyof typeof HEAT] || HEAT.normal;
  return <span className={`text-xs font-medium ${h.cls}`}>{h.label}</span>;
}

export function Badge({ children, tone = "muted" }: { children: ReactNode; tone?: "muted" | "gold" | "hit" | "good" }) {
  const cls = {
    muted: "bg-panel2 text-muted border-line",
    gold: "bg-gold/15 text-gold border-gold/40",
    hit: "bg-hit/15 text-hit border-hit/40",
    good: "bg-good/15 text-good border-good/40",
  }[tone];
  return <span className={`inline-flex items-center rounded-full border px-2 py-0.5 text-xs font-medium ${cls}`}>{children}</span>;
}

export function ErrorBox({ error }: { error: string | null }) {
  if (!error) return null;
  return <div className="rounded-lg border border-hit/40 bg-hit/10 px-3 py-2 text-sm text-hit">{error}</div>;
}

export function Empty({ children }: { children: ReactNode }) {
  return <div className="card px-6 py-12 text-center text-sm text-muted">{children}</div>;
}

export const thaiDate = (s: string | null | undefined, withTime = true) =>
  s
    ? new Date(s).toLocaleString("th-TH", {
        timeZone: "Asia/Bangkok",
        day: "numeric",
        month: "short",
        year: "2-digit",
        ...(withTime ? { hour: "2-digit", minute: "2-digit" } : {}),
      })
    : "-";

export function MonthPicker({ value, onChange, allowAll }: { value: string; onChange: (v: string) => void; allowAll?: boolean }) {
  const months: string[] = [];
  const d = new Date(Date.now() + 7 * 3600 * 1000);
  for (let i = 0; i < 18; i++) {
    const x = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() - i, 1));
    months.push(`${x.getUTCFullYear()}-${String(x.getUTCMonth() + 1).padStart(2, "0")}`);
  }
  const label = (m: string) =>
    new Date(`${m}-15T00:00:00Z`).toLocaleDateString("th-TH", { month: "long", year: "numeric", timeZone: "UTC" });
  return (
    <select className="field w-auto" value={value} onChange={(e) => onChange(e.target.value)}>
      {allowAll && <option value="all">ทั้งหมด</option>}
      {months.map((m) => (
        <option key={m} value={m}>
          {label(m)}
        </option>
      ))}
    </select>
  );
}

/** Who owes whom, at a glance: solid colour blocks so they stand out on the dark theme. */
export function BalanceBadge({ owed, size = "md" }: { owed: number; size?: "sm" | "md" | "lg" }) {
  const amt = Math.abs(Math.round(owed)).toLocaleString("th-TH");
  const pad = size === "lg" ? "px-4 py-2" : size === "sm" ? "px-2.5 py-1" : "px-3 py-1.5";
  const num = size === "lg" ? "text-2xl" : size === "sm" ? "text-base" : "text-lg";
  const box = `inline-flex flex-col items-end rounded-lg ${pad} leading-tight shadow-sm`;
  if (owed > 0)
    return (
      <span className={`${box} bg-gold text-ink`}>
        <span className="text-xs font-bold">ลูกค้าค้างจ่าย</span>
        <span className={`num font-extrabold ${num}`}>{amt} ฿</span>
      </span>
    );
  if (owed < 0)
    return (
      <span className={`${box} bg-good text-ink`}>
        <span className="text-xs font-bold">ร้านต้องจ่ายคืน</span>
        <span className={`num font-extrabold ${num}`}>{amt} ฿</span>
      </span>
    );
  return <span className={`${box} border border-line bg-panel2 text-sm font-semibold text-white`}>เคลียร์แล้ว ✓</span>;
}


/**
 * Ask for a corrected player name and save it. When the corrected name is another existing
 * customer (the typo created a second one), offer to merge the two. Returns null if cancelled.
 */
export async function renamePlayerFlow(id: number, current: string): Promise<{ id: number; name: string; merged: boolean } | null> {
  const next = prompt("แก้ชื่อลูกค้าทุกกระดานของร้านนี้เป็น", current);
  if (next === null || !next.trim() || next.trim() === current) return null;
  if (!confirm(`ยืนยันเปลี่ยนชื่อ “${current}” เป็น “${next.trim()}” ทุกกระดานของร้านนี้ รวมถึงรายการเก่าทั้งหมดหรือไม่?`)) return null;
  try {
    const r = await api<{ id: number; name: string; merged: boolean; conflict?: { id: number; name: string } }>(`/api/players/${id}`, {
      method: "PATCH",
      json: { confirmAllBoards: true, name: next.trim() },
    });
    if (!r.conflict) return r;
    if (!confirm(`มีลูกค้าชื่อ "${r.conflict.name}" อยู่แล้ว\nรวม "${current}" เข้าเป็นคนเดียวกับ "${r.conflict.name}" ไหม?\n(ยอดจุ่ม เลขที่ได้ และการชำระของ "${current}" จะย้ายไปรวมกัน และคิดโปรจากจำนวนซองรวมใหม่)`)) return null;
    return await api(`/api/players/${id}`, { method: "PATCH", json: { confirmAllBoards: true, name: next.trim(), merge: true } });
  } catch (e) {
    alert((e as Error).message);
    return null;
  }
}
