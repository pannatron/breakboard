"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";

const LINKS = [
  { href: "/", label: "กระดาน" },
  { href: "/players", label: "ผู้เล่น" },
  { href: "/reports", label: "รายงานรายเดือน" },
  { href: "/logs", label: "Log" },
];

export function Nav() {
  const path = usePathname();
  if (path.startsWith("/r/") || path.startsWith("/login")) return null;
  const active = (href: string) => (href === "/" ? path === "/" || path.startsWith("/boards") : path.startsWith(href));
  return (
    <header className="no-print sticky top-0 z-30 bg-[#0a2a78]/95 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-6 px-4 py-3 md:px-6">
        <Link href="/" className="flex items-center gap-2 font-[family-name:var(--font-display)] text-lg font-extrabold tracking-wide">
          <span className="grid h-8 w-8 place-items-center rounded-full border-[3px] border-white bg-red text-sm text-white shadow-[0_0_0_2px_#061a4d]">B</span>
          <span className="hidden text-gold [text-shadow:0_2px_0_#061a4d] sm:inline">BREAKBOARD</span>
        </Link>
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                active(l.href) ? "bg-white font-semibold text-ink" : "text-muted hover:bg-white/10 hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <button
          className="ml-auto whitespace-nowrap text-xs text-muted hover:text-white"
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            location.href = "/login";
          }}
        >
          ออกจากระบบ
        </button>
      </div>
      <div className="h-[3px] bg-white" />
      <div className="h-[5px] bg-[linear-gradient(90deg,var(--color-red)_0_22%,transparent_22%_78%,var(--color-red)_78%)]" />
    </header>
  );
}
