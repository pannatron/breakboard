"use client";
import { useEffect } from "react";
import { EN } from "@/lib/i18n-en";

export type Lang = "th" | "en";
const THAI = /[฀-๿]/;

const MONTHS_SHORT: Record<string, string> = {
  "ม.ค.": "Jan", "ก.พ.": "Feb", "มี.ค.": "Mar", "เม.ย.": "Apr", "พ.ค.": "May", "มิ.ย.": "Jun",
  "ก.ค.": "Jul", "ส.ค.": "Aug", "ก.ย.": "Sep", "ต.ค.": "Oct", "พ.ย.": "Nov", "ธ.ค.": "Dec",
};
const MONTHS_LONG: Record<string, string> = {
  มกราคม: "January", กุมภาพันธ์: "February", มีนาคม: "March", เมษายน: "April", พฤษภาคม: "May", มิถุนายน: "June",
  กรกฎาคม: "July", สิงหาคม: "August", กันยายน: "September", ตุลาคม: "October", พฤศจิกายน: "November", ธันวาคม: "December",
};
const esc = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
// Longest phrases first, so "ค่าจุ่มรวม" wins over "ค่าจุ่ม".
const KEYS = Object.keys(EN).sort((a, b) => b.length - a.length);
// A phrase only matches where it is not glued to other Thai letters, so names such as
// "หมีทดสอบ" are left alone instead of having "มี" swapped out of the middle.
const PHRASES = new RegExp(`(?<![\u0E00-\u0E7F])(?:${KEYS.map(esc).join("|")})(?![\u0E00-\u0E7F])`, "g");
const DATE_SHORT = new RegExp(`(${Object.keys(MONTHS_SHORT).map(esc).join("|")})\\s*(\\d{2,4})?`, "g");
const DATE_LONG = new RegExp(`(${Object.keys(MONTHS_LONG).join("|")})\\s*(\\d{4})?`, "g");
// Buddhist-era years (2569 / 69) to Common Era (2026 / 26).
const ce = (y?: string) => (!y ? "" : y.length === 4 ? ` ${Number(y) - 543}` : ` ${String((Number(y) + 57) % 100).padStart(2, "0")}`);

export function translate(s: string): string {
  if (!s || !THAI.test(s)) return s;
  const exact = EN[s.trim()];
  if (exact) return s.replace(s.trim(), exact);
  return s
    .replace(DATE_LONG, (_, m, y) => MONTHS_LONG[m] + ce(y))
    .replace(DATE_SHORT, (_, m, y) => MONTHS_SHORT[m] + ce(y))
    .replace(PHRASES, (m) => EN[m]);
}

const ATTRS = ["placeholder", "title", "aria-label"];
const SKIP = new Set(["SCRIPT", "STYLE", "TEXTAREA"]);
const kept = (n: Node) => {
  const el = n.nodeType === Node.ELEMENT_NODE ? (n as Element) : n.parentElement;
  return !!el && (SKIP.has(el.tagName) || !!el.closest('[translate="no"]'));
};

function translateTree(root: Node) {
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT | NodeFilter.SHOW_ELEMENT);
  let n: Node | null = root;
  while (n) {
    if (n.nodeType === Node.TEXT_NODE) {
      const v = n.nodeValue || "";
      if (THAI.test(v) && !kept(n)) {
        const t = translate(v);
        if (t !== v) n.nodeValue = t;
      }
    } else if (n instanceof Element && !kept(n)) {
      for (const a of ATTRS) {
        const v = n.getAttribute(a);
        if (v && THAI.test(v)) {
          const t = translate(v);
          if (t !== v) n.setAttribute(a, t);
        }
      }
    }
    n = walker.nextNode();
  }
}

/** When the shop picks English, swaps the Thai text on the page as it renders. Thai needs nothing. */
export function I18n({ lang }: { lang: Lang }) {
  useEffect(() => {
    if (lang !== "en") return;
    let obs: MutationObserver | null = null;
    const start = () => {
    translateTree(document.body);
    obs = new MutationObserver((list) => {
      for (const m of list) {
        if (m.type === "characterData") {
          const v = m.target.nodeValue || "";
          if (THAI.test(v) && !kept(m.target)) {
            const t = translate(v);
            if (t !== v) m.target.nodeValue = t;
          }
        } else if (m.type === "attributes" && m.target instanceof Element) {
          const v = m.target.getAttribute(m.attributeName!);
          if (v && THAI.test(v) && !kept(m.target)) {
            const t = translate(v);
            if (t !== v) m.target.setAttribute(m.attributeName!, t);
          }
        } else m.addedNodes.forEach((x) => translateTree(x));
      }
    });
    obs.observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ATTRS });
    };
    // Start after React has hydrated the page, so it never sees text it didn't render.
    let timer = 0;
    if (document.readyState === "complete") timer = window.setTimeout(start, 300);
    else window.addEventListener("load", () => (timer = window.setTimeout(start, 300)), { once: true });
    // Dialog boxes (confirm before delete, etc.) too.
    const { alert, confirm, prompt } = window;
    window.alert = (m?: unknown) => alert(translate(String(m ?? "")));
    window.confirm = (m?: string) => confirm(translate(m ?? ""));
    window.prompt = (m?: string, d?: string) => prompt(translate(m ?? ""), d);
    document.title = translate(document.title);
    return () => {
      clearTimeout(timer);
      obs?.disconnect();
      Object.assign(window, { alert, confirm, prompt });
    };
  }, [lang]);
  return null;
}

export function setLang(lang: Lang) {
  document.cookie = `lang=${lang}; path=/; max-age=31536000; samesite=lax`;
  location.reload();
}

export function LangSwitch({ lang }: { lang: Lang }) {
  return (
    <div className="flex overflow-hidden rounded-md border border-white/30 text-xs font-semibold" translate="no">
      {(["th", "en"] as const).map((l) => (
        <button
          key={l}
          onClick={() => l !== lang && setLang(l)}
          className={`px-2 py-1 ${l === lang ? "bg-white text-ink" : "text-white hover:bg-white/15"}`}
          aria-pressed={l === lang}
        >
          {l === "th" ? "ไทย" : "EN"}
        </button>
      ))}
    </div>
  );
}
