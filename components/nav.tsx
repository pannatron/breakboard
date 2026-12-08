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
    <header className="no-print sticky top-0 z-30 border-b border-line bg-ink/90 backdrop-blur">
      <div className="mx-auto flex max-w-[1400px] items-center gap-6 px-4 py-3 md:px-6">
        <Link href="/" className="flex items-center gap-2 font-bold tracking-wide">
          <span className="grid h-7 w-7 place-items-center rounded-md bg-gold text-sm text-ink">B</span>
          <span>BREAKBOARD</span>
        </Link>
        <nav className="flex gap-1 overflow-x-auto text-sm">
          {LINKS.map((l) => (
            <Link
              key={l.href}
              href={l.href}
              className={`whitespace-nowrap rounded-lg px-3 py-1.5 transition ${
                active(l.href) ? "bg-panel2 text-gold" : "text-muted hover:text-white"
              }`}
            >
              {l.label}
            </Link>
          ))}
        </nav>
        <button
          className="ml-auto text-xs text-muted hover:text-white"
          onClick={async () => {
            await fetch("/api/logout", { method: "POST" });
            location.href = "/login";
          }}
        >
          ออกจากระบบ
        </button>
      </div>
    </header>
  );
}
