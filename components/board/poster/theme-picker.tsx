import { useId, useState } from "react";
import { THEMES, type Theme } from "./themes";

const categories = [
  ["all", "ทั้งหมด"], ["general", "General"], ["pokemon", "Pokémon"],
  ["onepiece", "One Piece"], ["yugioh", "Yu-Gi-Oh!"], ["lorcana", "Lorcana"],
] as const;

function group(theme: Theme) {
  return theme.id === "christmas" ? "general" : theme.kit ?? "pokemon";
}

const tabs = categories.map(([id, label]) => ({
  id, label, themes: THEMES.filter(t => id === "all" || group(t) === id),
}));

export function ThemePicker({ selected, onSelect }: { selected: Theme; onSelect: (theme: Theme) => void }) {
  const uid = useId();
  const [active, setActive] = useState(0);
  return (
    <>
      <div className="flex items-center justify-between gap-2">
        <span className="label">หมวดธีม</span>
        <span className="text-xs text-muted">กำลังใช้ · {selected.name}</span>
      </div>
      <div role="tablist" aria-label="หมวดธีม" className="grid grid-cols-3 gap-1 rounded-xl bg-ink p-1">
        {tabs.map(({ id, label, themes }, i) => (
          <button key={id} type="button" role="tab" id={uid + id}
            aria-selected={i === active} aria-controls={uid + "panel"} tabIndex={i === active ? 0 : -1}
            className="flex min-h-11 flex-wrap items-center justify-center gap-1 rounded-lg px-1 text-xs font-semibold text-muted hover:bg-panel2 focus-visible:outline-2 focus-visible:outline-gold aria-selected:bg-gold aria-selected:text-ink"
            onClick={() => setActive(i)}
            onKeyDown={e => {
              const step = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -3, ArrowDown: 3 }[e.key];
              if (!step && e.key !== "Home" && e.key !== "End") return;
              e.preventDefault();
              const next = e.key === "Home" ? 0 : e.key === "End" ? tabs.length - 1 : (i + step! + tabs.length) % tabs.length;
              setActive(next);
              document.getElementById(uid + tabs[next].id)?.focus();
            }}>
            <span>{label}</span>
            <span className="rounded bg-black/10 px-1 text-[10px] tabular-nums">{themes.length}</span>
          </button>
        ))}
      </div>
      <div role="tabpanel" id={uid + "panel"} aria-labelledby={uid + tabs[active].id} className="grid grid-cols-2 gap-2">
        {tabs[active].themes.map(t => (
          <button key={t.id} type="button" aria-pressed={selected.id === t.id} onClick={() => onSelect(t)}
            className="flex min-w-0 items-center gap-2 rounded-lg border border-line bg-panel2 p-2 text-left text-sm transition hover:border-muted aria-pressed:border-gold aria-pressed:bg-gold/10 aria-pressed:text-gold">
            {t.artwork ? (
              <img loading="lazy" decoding="async" src={`/poster-themes/thumbs/${t.id}.webp`} alt="" className="h-8 w-10 shrink-0 rounded object-cover object-left-top" />
            ) : (
              <span className="h-6 w-6 shrink-0 rounded-full border-2 border-black" style={{ background: `linear-gradient(180deg, ${t.swatch[0]} 0 48%, #111 48% 56%, ${t.swatch[1]} 56%)` }} />
            )}
            <span className="min-w-0 wrap-anywhere">{t.name}</span>
          </button>
        ))}
      </div>
    </>
  );
}
