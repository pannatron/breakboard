"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useState } from "react";
import { LangSwitch, type Lang } from "./i18n";

const LINKS = [
  { href: "/", label: "กระดาน" },
  { href: "/players", label: "ผู้เล่น" },
  { href: "/reports", label: "รายงานรายเดือน" },
  { href: "/logs", label: "Log" },
  { href: "/settings", label: "ตั้งค่าร้าน" },
];

export function Nav({ lang = "th" }: { lang?: Lang }) {
  const path = usePathname();
  // Customer links and the login page get the same header, without the shop menu.
  const bare = path.startsWith("/r/") || path.startsWith("/login") || path.startsWith("/signup") || path.startsWith("/join/") || path.startsWith("/privacy") || path.startsWith("/terms");
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/boards") : path.startsWith(href));
  return (
    <header className="no-print sticky top-0 z-30">
      <div className="ball-top">
      <div className="ball-rays" aria-hidden />
      <div className="mx-auto flex max-w-[1400px] items-center gap-6 px-4 py-3.5 md:px-6">
        <Link href={bare ? "#" : "/"} className="flex items-center gap-2 font-[family-name:var(--font-display)] text-lg font-extrabold tracking-wide">
          <span className="grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-red text-sm text-white shadow-[0_0_0_2px_#061a4d]">B</span>
          <span className={`${bare ? "" : "hidden sm:inline"} text-gold [text-shadow:0_2px_0_#061a4d]`}>BREAKBOARD</span>
        </Link>
        {!bare && (
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                active(l.href) ? "bg-white font-semibold text-ink shadow-[0_2px_0_#05070d]" : "font-medium text-white hover:bg-white/15"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        )}
        <div className="ml-auto flex items-center gap-2">
          {!bare && <WhoSwitch />}
          <LangSwitch lang={lang} />
        </div>
        {!bare && (
        <button
          className="whitespace-nowrap rounded-md bg-black/25 px-2 py-1 text-xs text-white hover:bg-black/40"
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            location.href = "/login";
          }}
        >
          ออกจากระบบ
        </button>
        )}
      </div>
      </div>
      <div className="ball-band" />
    </header>
  );
}

/** The owner picks whose boards to look at; a staff account just sees its own name. */
function WhoSwitch() {
  const [c, setC] = useState<{ role: string | null; user: string | null; users?: string[]; view?: string; platform?: boolean; shop?: { id: number; name: string } | null; plan?: { name: string } | null } | null>(null);
  useEffect(() => {
    fetch("/api/config")
      .then((r) => r.json())
      .then(setC)
      .catch(() => {});
  }, []);
  if (!c?.role) return null;
  if (c.role !== "admin")
    return (
      <Link href="/account" title="เปลี่ยนรหัสผ่าน" className="whitespace-nowrap rounded-md bg-black/25 px-2 py-1 text-xs text-white hover:bg-black/40">
        บัญชี: {c.user} 🔑
      </Link>
    );
  const users = (
    <>
      {c.platform && (
        <Link href="/platform" title="ร้านทั้งหมดบนระบบ แพ็กเกจ" className="whitespace-nowrap rounded-md bg-black/25 px-2 py-1 text-xs text-white hover:bg-black/40">
          🛠 จัดการร้าน
        </Link>
      )}
      <Link href="/account" title="ร้านของฉัน แพ็กเกจ บัญชีที่ใช้เข้าสู่ระบบ" className="whitespace-nowrap rounded-md bg-black/25 px-2 py-1 text-xs text-white hover:bg-black/40">
        🏪 {c.shop?.name || "ร้านของฉัน"}
        {c.plan ? ` · ${c.plan.name}` : ""}
      </Link>
      <Link href="/users" title="สร้างบัญชีพนักงาน ตั้งรหัสใหม่" className="whitespace-nowrap rounded-md bg-black/25 px-2 py-1 text-xs text-white hover:bg-black/40">
        👥 บัญชีผู้ใช้
      </Link>
    </>
  );
  if (!c.users || c.users.length < 2) return users;
  return (
    <>
    {users}
    <select
      className="rounded-md border-0 bg-black/25 px-2 py-1 text-xs text-white"
      value={c.view || "all"}
      title="ดูข้อมูลของบัญชีไหน"
      onChange={(e) => {
        document.cookie = `bb_view=${encodeURIComponent(e.target.value)}; path=/; max-age=31536000; samesite=lax`;
        location.reload();
      }}
    >
      <option value="all">ข้อมูล: ทุกบัญชี</option>
      {c.users.map((u) => (
        <option key={u} value={u}>
          ข้อมูล: {u === "admin" ? "เจ้าของร้าน" : u}
        </option>
      ))}
    </select>
    </>
  );
}
