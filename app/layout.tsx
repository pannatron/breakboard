import type { Metadata } from "next";
import "./globals.css";
import { Nav } from "@/components/nav";
import { getLook } from "@/lib/settings";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Breakboard · ระบบหลังบ้านร้านจุ่มการ์ด",
  description: "บันทึกการจุ่ม ประเมินความเสี่ยงกระดาน รายงานร้านและผู้เล่น",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const look = await getLook();
  return (
    <html lang="th">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="stylesheet"
          href="https://fonts.googleapis.com/css2?family=IBM+Plex+Sans+Thai:wght@400;500;600;700&family=Kanit:wght@600;700;800&display=swap"
        />
      </head>
      <body className="min-h-screen font-sans antialiased">
        {look.bgVersion ? (
          <div
            aria-hidden
            className="app-bg app-bg-photo"
            style={{ backgroundImage: `url(/api/bg?v=${look.bgVersion})`, opacity: look.bgOpacity / 100 }}
          />
        ) : look.pattern ? (
          <div aria-hidden className="app-bg app-bg-pattern" />
        ) : null}
        <Nav />
        <main className="mx-auto max-w-[1400px] px-4 py-6 md:px-6">{children}</main>
      </body>
    </html>
  );
}
