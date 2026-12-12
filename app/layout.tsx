import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";
import { getLook } from "@/lib/settings";
import { BgRotator } from "@/components/bg-rotator";
import { I18n, type Lang } from "@/components/i18n";
import { cookies } from "next/headers";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Breakboard · ระบบหลังบ้านร้านจุ่มการ์ด",
  description: "บันทึกการจุ่ม ประเมินความเสี่ยงกระดาน รายงานร้านและผู้เล่น",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const look = await getLook();
  const lang: Lang = (await cookies()).get("lang")?.value === "en" ? "en" : "th";
  return (
    <html lang={lang}>
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Kanit:wght@600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        {look.images.length ? (
          <BgRotator images={look.images} opacity={look.bgOpacity} interval={look.interval} />
        ) : look.pattern ? (
          <div aria-hidden className="app-bg app-bg-pattern" />
        ) : null}
        <I18n lang={lang} />
        <Nav lang={lang} />
        <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">{children}</main>
      </body>
    </html>
  );
}
