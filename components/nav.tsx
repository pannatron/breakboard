"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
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
  const bare = path.startsWith("/r/") || path.startsWith("/login");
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
        <div className="ml-auto">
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
