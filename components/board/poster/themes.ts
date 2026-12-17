// Poster palettes and optional illustrated backgrounds.
type Voyage = "blue-sea" | "treasure-map" | "sunset" | "ghost-ship";
type Duel = "pharaoh" | "blue-eyes" | "spell-circle" | "red-eyes";
type Story = "christmas" | "lorcana" | "elsa" | "mickey" | "toy-story";
type General = "lunar" | "songkran" | "halloween" | "krathong" | "galaxy" | "mars" | "abyss" | "reef";
export type ThemeId = General | Voyage | Duel | Story | "greatball" | "ultraball" | "pokeball" | "masterball" | "fire" | "moon" | "onepiece" | "yugioh";

export type Theme = {
  id: ThemeId;
  artwork?: string;
  kit?: "onepiece" | "yugioh" | "lorcana" | "general";
  trim?: Duel | Story | General;
  frame?: string;
  heading?: string;
  headingColor?: string;
  defaultTitle?: string;
  stickers?: string[];
  name: string;
  /** Two colours for the picker swatch. */
  swatch: [string, string];
  stage: string;
  /** Soft glow across the bottom of the poster. */
  glow: string;
  rays: string;
  /** Box-shadow rings. */
  slab: string;
  hero: string;
  /** The ball in the middle: top-half gradient, shapes on the top half (SVG, 100x100 box) and its outer ring. */
  ballTop: string;
  ballShapes: string;
  ballRing: string;
  priceLabel: string;
  /** Dark badges (HITS pill, Buyback seal and banner). */
  badge: string;
  badgeBorder: string;
  badgeGlow: string;
  /** Corner icon and floating particles. */
  icon: "bolt" | "flame" | "star" | "moon";
  particles: "none" | "embers" | "sparkles";
};

const pokeRed = `<path d="M14 18 Q20 8 30 4 L36 22 Q26 24 20 30 Z" fill="#e3262f"/><path d="M86 18 Q80 8 70 4 L64 22 Q74 24 80 30 Z" fill="#e3262f"/>`;

function illustratedTheme(id: "onepiece" | "yugioh" | "lorcana", name: string): Theme {
  const sea = id === "onepiece";
  const ink = sea ? "#502305" : "#220b43";
  const accent = sea ? "#c53714" : "#9351ef";
  const gold = "#ffcf65";
  const badge = sea
    ? "linear-gradient(165deg,#bc6528,#612506 60%,#361606)"
    : "linear-gradient(165deg,#7331ad,#290e50 60%,#100822)";
  const ring = `0 0 0 3px ${gold},0 0 0 7px ${ink},0 0 0 10px ${accent}`;
  return {
    id, name, kit: id, defaultTitle: name,
    heading: sea ? "Pirata One" : "Bree Serif",
    artwork: `/poster-themes/${id}.webp`,
    stickers: (id === "lorcana" ? "starlight snowflake ears ball book quill star castle frost palace crown snowman camera bow tophat popcorn cowboy rocket blocks sheriff" : sea
      ? "luffy zoro nami chopper sanji sunny hat skull wheel compass treasure wave"
      : "yugi kaiba magician kuriboh joey dragon puzzle eye medallion ankh sarcophagus flame"
    ).split(" "),
    swatch: [sea ? "#009cf5" : "#6020ad", gold],
    stage: sea ? "#0467b2" : "#180a3c",
    rays: gold, glow: "none", particles: "none", icon: "star",
    slab: `${ring},0 14px 24px #0009`,
    hero: `${ring},0 0 0 14px ${gold},0 0 52px #ffb527`,
    ballTop: sea ? "linear-gradient(#108cdc,#00336b)" : badge,
    ballShapes: sea
      ? '<path d="M50 0V12 M0 0L22 32 M100 0L78 32 M0 42L16 43 M100 42L84 43" stroke="#ffce76" stroke-width="3"/>'
      : '<path d="M8 9L50 45L92 9Z M22 9L50 34L78 9Z" fill="none" stroke="#ffd37c" opacity=".35"/>',
    ballRing: `0 0 0 6px ${gold},0 0 0 16px ${ink},0 0 0 20px ${gold},0 18px 36px #0009`,
    priceLabel: "#fff", badge, badgeBorder: gold,
    badgeGlow: `0 0 0 5px ${ink},0 12px 22px #0009`,
  };
}

function variant(id: Voyage | Duel | Story, name: string, heading: string, stage: string, accent: string, gold: string): Theme {
  const duel = id === "pharaoh" || id === "blue-eyes" || id === "spell-circle" || id === "red-eyes";
  const story = id === "christmas" || id === "lorcana" || id === "elsa" || id === "mickey" || id === "toy-story";
  const base = story ? illustratedTheme("lorcana", "Disney Lorcana") : duel ? illustratedTheme("yugioh", "Yu-Gi-Oh!") : illustratedTheme("onepiece", "One Piece");
  const ring = `0 0 0 3px ${gold},0 0 0 7px #29190e,0 0 0 10px ${accent}`;
  return {
    ...base, id, name, heading, headingColor: gold, stage,
    trim: duel || story ? id : undefined,
    frame: duel || story ? `linear-gradient(120deg,${accent},${gold},${stage})` : undefined,
    artwork: `/poster-themes/${id}.webp`, swatch: [stage, gold],
    slab: `${ring},0 10px 22px #0009`,
    hero: `${ring},0 0 0 14px ${gold},0 0 45px ${accent}`,
  };
}

function general(id: General, name: string, defaultTitle: string, heading: string, stage: string, accent: string, gold: string): Theme {
  const ring = `0 0 0 3px ${gold},0 0 0 7px ${stage},0 0 0 10px ${accent}`;
  return {
    ...illustratedTheme("lorcana", defaultTitle),
    id, name, kit: "general", trim: id, heading, headingColor: gold, stage,
    stickers: "lantern envelope bowl garland pumpkin ghost lotus sky-lantern planet astronaut rocket rover jellyfish angler turtle clownfish".split(" "),
    artwork: `/poster-themes/${id}.webp`, swatch: [stage, gold],
    frame: `linear-gradient(120deg,${accent},${gold},${stage})`,
    slab: `${ring},0 10px 22px #0009`,
    hero: `${ring},0 0 0 14px ${gold},0 0 45px ${accent}`,
  };
}

export const THEMES: Theme[] = [
  {
    id: "greatball",
    name: "เกรทบอล",
    swatch: ["#1f4fc4", "#e3262f"],
    stage: "radial-gradient(ellipse at 50% 40%,#3d7cf0 0%,#1f4fc4 28%,#123289 58%,#081a4f 100%)",
    glow: "linear-gradient(0deg,rgba(227,38,47,.24),transparent)",
    rays: "#ffffff",
    slab: "0 0 0 3px #e3262f,0 0 0 6px #fff,0 0 0 8px #0d2463,0 0 28px rgba(120,180,255,.5),0 14px 26px rgba(0,0,0,.5)",
    hero: "0 0 0 4px #ffcb05,0 0 0 8px #e3262f,0 0 0 11px #fff,0 0 70px rgba(255,220,60,.95),0 0 140px rgba(255,200,40,.55),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#4a86f5 0%,#2459d6 55%,#173fa8 100%)",
    ballShapes: pokeRed,
    ballRing: "0 0 0 5px #fff,0 0 0 9px #e3262f,0 0 50px rgba(120,180,255,.7),0 16px 30px rgba(0,0,0,.5)",
    priceLabel: "#ffffff",
    badge: "radial-gradient(circle at 40% 32%,#4a86f5,#1f4fc4 60%,#0d2463)",
    badgeBorder: "#ffffff",
    badgeGlow: "0 0 0 5px #e3262f,0 0 40px rgba(80,150,255,.6),0 12px 26px rgba(0,0,0,.5)",
    icon: "bolt",
    particles: "none",
  },
  {
    id: "ultraball",
    name: "อัลตร้าบอล",
    swatch: ["#1a1a1a", "#ffcb05"],
    stage: "radial-gradient(ellipse at 50% 42%,#4a4a4a 0%,#2a2a2a 30%,#161616 60%,#050505 100%)",
    glow: "linear-gradient(0deg,rgba(255,203,5,.18),transparent)",
    rays: "#ffe680",
    slab: "0 0 0 3px #ffcb05,0 0 0 6px #1a1a1a,0 0 28px rgba(255,220,60,.45),0 14px 26px rgba(0,0,0,.5)",
    hero: "0 0 0 4px #ffcb05,0 0 0 8px #b5141f,0 0 0 11px #ffcb05,0 0 70px rgba(255,220,60,.95),0 0 140px rgba(255,200,40,.55),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#3a3a3a 0%,#222 55%,#111 100%)",
    ballShapes: `<path d="M6 47 L6 22 Q10 10 20 4 L27 2 L27 47 Z" fill="#ffcb05"/><path d="M94 47 L94 22 Q90 10 80 4 L73 2 L73 47 Z" fill="#ffcb05"/>`,
    ballRing: "0 0 0 5px #ffcb05,0 0 50px rgba(255,220,60,.6),0 16px 30px rgba(0,0,0,.5)",
    priceLabel: "#ffe9a0",
    badge: "radial-gradient(circle at 40% 32%,#4a4a4a,#1a1a1a 60%,#000)",
    badgeBorder: "#ffcb05",
    badgeGlow: "0 0 0 4px #1b1b1b,0 0 0 9px rgba(255,203,5,.5),0 0 40px rgba(255,60,70,.6),0 12px 26px rgba(0,0,0,.55)",
    icon: "bolt",
    particles: "none",
  },
  {
    id: "pokeball",
    name: "โปเกบอล",
    swatch: ["#0d3b8c", "#e3262f"],
    stage: "radial-gradient(ellipse at 50% 40%,#2f6fd8 0%,#1a4fae 30%,#0e2f72 62%,#06173d 100%)",
    glow: "linear-gradient(0deg,rgba(255,203,5,.2),transparent)",
    rays: "#ffffff",
    slab: "0 0 0 3px #ffcb05,0 0 0 6px #10275e,0 0 28px rgba(255,220,60,.4),0 14px 26px rgba(0,0,0,.5)",
    hero: "0 0 0 4px #ffcb05,0 0 0 8px #e3262f,0 0 0 11px #ffcb05,0 0 70px rgba(255,220,60,.95),0 0 140px rgba(255,200,40,.55),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#ff5a4a 0%,#e3262f 55%,#a8121a 100%)",
    ballShapes: `<ellipse cx="34" cy="16" rx="16" ry="7" fill="#fff" opacity=".25" transform="rotate(-20 34 16)"/>`,
    ballRing: "0 0 0 5px #ffcb05,0 0 0 9px #10275e,0 0 50px rgba(255,220,60,.6),0 16px 30px rgba(0,0,0,.5)",
    priceLabel: "#ffffff",
    badge: "radial-gradient(circle at 40% 32%,#ff6a5a,#e3262f 60%,#8a0c14)",
    badgeBorder: "#ffcb05",
    badgeGlow: "0 0 0 4px #10275e,0 0 40px rgba(255,203,5,.5),0 12px 26px rgba(0,0,0,.5)",
    icon: "bolt",
    particles: "none",
  },
  {
    id: "masterball",
    name: "มาสเตอร์บอล",
    swatch: ["#5b1fa8", "#ff5fb4"],
    stage: "radial-gradient(ellipse at 50% 40%,#7b3fd0 0%,#4f1d99 30%,#2a0d5c 62%,#120428 100%)",
    glow: "linear-gradient(0deg,rgba(255,95,180,.24),transparent)",
    rays: "#ffd6f0",
    slab: "0 0 0 3px #ff5fb4,0 0 0 6px #fff,0 0 0 8px #2a0d5c,0 0 28px rgba(255,140,220,.45),0 14px 26px rgba(0,0,0,.5)",
    hero: "0 0 0 4px #ffcb05,0 0 0 8px #ff5fb4,0 0 0 11px #fff,0 0 70px rgba(255,200,240,.9),0 0 140px rgba(255,120,210,.5),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#9b5cf0 0%,#6a2bc4 55%,#4a1792 100%)",
    ballShapes: `<ellipse cx="3" cy="33" rx="7" ry="8" fill="#ff5fb4"/><ellipse cx="97" cy="33" rx="7" ry="8" fill="#ff5fb4"/><text x="50" y="11.5" text-anchor="middle" font-family="Montserrat,sans-serif" font-weight="900" font-size="7.5" fill="#fff" opacity=".9">M</text>`,
    ballRing: "0 0 0 5px #fff,0 0 0 9px #ff5fb4,0 0 50px rgba(255,140,220,.7),0 16px 30px rgba(0,0,0,.5)",
    priceLabel: "#ffe3f5",
    badge: "radial-gradient(circle at 40% 32%,#9b5cf0,#5b1fa8 60%,#2a0d5c)",
    badgeBorder: "#ffffff",
    badgeGlow: "0 0 0 5px #ff5fb4,0 0 40px rgba(255,120,210,.6),0 12px 26px rgba(0,0,0,.5)",
    icon: "star",
    particles: "sparkles",
  },
  {
    id: "fire",
    name: "ไฟ (ลิซาร์ดอน)",
    swatch: ["#3a0a06", "#ff7a1a"],
    stage: "radial-gradient(ellipse at 50% 40%,#6a1208 0%,#3a0a06 30%,#1a0504 60%,#070101 100%)",
    glow: "linear-gradient(0deg,rgba(255,90,20,.45),rgba(200,30,10,.15) 45%,transparent)",
    rays: "#ff8a3a",
    slab: "0 0 0 3px #ffb81c,0 0 0 6px #1a0505,0 0 30px rgba(255,110,30,.55),0 14px 26px rgba(0,0,0,.6)",
    hero: "0 0 0 4px #ffd34d,0 0 0 8px #c4161c,0 0 0 11px #ffd34d,0 0 70px rgba(255,140,30,.95),0 0 150px rgba(255,80,20,.6),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#ff5a3c 0%,#e3262f 50%,#a8121a 100%)",
    ballShapes: `<ellipse cx="34" cy="16" rx="16" ry="7" fill="#fff" opacity=".22" transform="rotate(-20 34 16)"/>`,
    ballRing: "0 0 0 5px #ffd34d,0 0 0 9px #1a0505,0 0 60px rgba(255,110,30,.8),0 16px 30px rgba(0,0,0,.6)",
    priceLabel: "#ffffff",
    badge: "radial-gradient(circle at 40% 32%,#4a4a4a,#1a1a1a 60%,#000)",
    badgeBorder: "#ffcb05",
    badgeGlow: "0 0 0 4px #1b1b1b,0 0 0 9px rgba(255,140,30,.5),0 0 44px rgba(255,90,20,.8),0 12px 26px rgba(0,0,0,.55)",
    icon: "flame",
    particles: "embers",
  },
  {
    id: "moon",
    name: "มูนบอล (กลางคืน)",
    swatch: ["#0b1430", "#ffd34d"],
    stage: "radial-gradient(ellipse at 50% 38%,#1f2f66 0%,#111c42 32%,#080f26 64%,#02040c 100%)",
    glow: "linear-gradient(0deg,rgba(120,150,255,.2),transparent)",
    rays: "#9fb6ff",
    slab: "0 0 0 3px #ffd34d,0 0 0 6px #0b1430,0 0 28px rgba(150,180,255,.45),0 14px 26px rgba(0,0,0,.55)",
    hero: "0 0 0 4px #ffd34d,0 0 0 8px #2a3f8f,0 0 0 11px #ffd34d,0 0 70px rgba(255,220,120,.85),0 0 140px rgba(140,170,255,.5),0 18px 34px rgba(0,0,0,.55)",
    ballTop: "linear-gradient(180deg,#3a4fa0 0%,#22336e 55%,#141f48 100%)",
    ballShapes: `<path d="M50 2.5 A5 5 0 1 0 55 9.5 A4 4 0 1 1 50 2.5 Z" fill="#ffd34d"/><circle cx="83" cy="16" r=".9" fill="#fff"/><circle cx="90" cy="27" r=".7" fill="#fff"/><circle cx="76" cy="9" r=".6" fill="#fff"/><circle cx="9" cy="40" r=".6" fill="#fff"/>`,
    ballRing: "0 0 0 5px #ffd34d,0 0 0 9px #0b1430,0 0 50px rgba(150,180,255,.6),0 16px 30px rgba(0,0,0,.6)",
    priceLabel: "#dfe6ff",
    badge: "radial-gradient(circle at 40% 32%,#3a4fa0,#1a2759 60%,#080f26)",
    badgeBorder: "#ffd34d",
    badgeGlow: "0 0 0 4px #080f26,0 0 40px rgba(150,180,255,.6),0 12px 26px rgba(0,0,0,.55)",
    icon: "moon",
    particles: "sparkles",
  },
  { ...variant("christmas", "คริสต์มาส", "Bree Serif", "#071d53", "#a61329", "#ffdd76"), defaultTitle: "POKéMON" },
  illustratedTheme("onepiece", "One Piece"),
  variant("blue-sea", "ทะเลสีคราม", "Pirata One", "#066097", "#0b5579", "#ffdc76"),
  variant("treasure-map", "แผนที่ขุมทรัพย์", "Rye", "#bc884e", "#8a431f", "#ffe8ab"),
  variant("sunset", "อ่าวอาทิตย์ตก", "Bree Serif", "#b13c44", "#a52a25", "#ffcb6e"),
  variant("ghost-ship", "เรือผีกลางพายุ", "Pirata One", "#072839", "#007a91", "#a5f9ff"),
  illustratedTheme("yugioh", "Yu-Gi-Oh!"),
  variant("pharaoh", "ปริศนาฟาโรห์", "Cinzel Decorative", "#391404", "#9a460f", "#ffe39a"),
  variant("blue-eyes", "บลูอายส์", "Orbitron", "#081c57", "#086ed7", "#b7efff"),
  variant("spell-circle", "วงเวทมนตร์", "Cinzel Decorative", "#2b0649", "#9728c6", "#f6caff"),
  variant("red-eyes", "เรดอายส์", "Cinzel", "#360914", "#c42b22", "#ffb995"),
  variant("lorcana", "Disney Lorcana", "Cinzel Decorative", "#071337", "#5a349c", "#ffcf69"),
  variant("elsa", "Elsa", "Cinzel", "#073d5a", "#1484ab", "#b8ffff"),
  variant("mickey", "Mickey", "Bree Serif", "#450a1a", "#bb1021", "#ffd45e"),
  variant("toy-story", "Toy Story", "Bree Serif", "#082868", "#1458ce", "#ffe05a"),
  general("lunar", "ตรุษจีน", "Lunar New Year", "Cinzel Decorative", "#530614", "#a5071a", "#ffdd78"),
  general("songkran", "สงกรานต์", "สงกรานต์", "Bree Serif", "#003c60", "#00778f", "#c4ffff"),
  general("halloween", "ฮาโลวีน", "Halloween", "Pirata One", "#241037", "#612095", "#ffb352"),
  general("krathong", "ลอยกระทง", "ลอยกระทง", "Cinzel", "#111e55", "#562c88", "#ffdf8c"),
  general("galaxy", "กาแล็กซี", "Galaxy", "Orbitron", "#100d37", "#69259f", "#e6bfff"),
  general("mars", "ดาวอังคาร", "Mission Mars", "Orbitron", "#461724", "#ae3515", "#ffd9a0"),
  general("abyss", "ทะเลลึก", "Deep Sea", "Cinzel", "#021f47", "#14559f", "#8affff"),
  general("reef", "แนวปะการัง", "Coral Reef", "Bree Serif", "#043f48", "#007168", "#ffdf85"),
];

export const themeById = (id?: string) => THEMES.find((t) => t.id === id) || THEMES[0];

export type SizeId = "horizontal" | "post" | "story" | "a2";
export const SIZES: { id: SizeId; name: string; w: number; h: number; ratio: number }[] = [
  { id: "horizontal", name: "แนวนอน 16:9", w: 1920, h: 1080, ratio: 2 },
  { id: "post", name: "โพสต์ FB 4:5", w: 1080, h: 1350, ratio: 2 },
  { id: "story", name: "สตอรี่ 9:16", w: 1080, h: 1920, ratio: 2 },
  { id: "a2", name: "A2 สำหรับพิมพ์", w: 1448, h: 2048, ratio: 3 },
];

/** What the shop sets up for a board's poster. Saved on the board (boards.poster). */
export type PosterSettings = {
  theme: ThemeId;
  edition?: string;
  layout?: "circle" | "showcase";
  decorations?: Record<string, number[]>;
  title: string;
  subtitle: string;
  shop: string;
  allPsa10: boolean;
  /** How many prizes get the big top-row spot (0-5). */
  featured: number;
  showPrices: boolean;
  showLastPrice: boolean;
  showSave: boolean;
  showBuyback: boolean;
  /** Prize ids in poster order (prizes not listed follow in board order). */
  order: number[];
  /** PSA 10 population per prize id. */
  pop: Record<string, string>;
};

export const DEFAULT_SETTINGS: PosterSettings = {
  theme: "greatball",
  title: "POKéMON",
  subtitle: "GRADED CARD MYSTERY PACK",
  shop: "",
  allPsa10: true,
  featured: 5,
  showPrices: true,
  showLastPrice: true,
  showSave: true,
  showBuyback: true,
  order: [],
  pop: {},
};

export function stickerPair(s: PosterSettings) {
  const saved = s.decorations?.[s.theme];
  if (Array.isArray(saved)) return saved;
  return s.theme === "onepiece" || s.theme === "yugioh" ? [3, 10] : [-1, -1];
}

export function stickerUrl(theme: Theme, index: number) {
  const name = theme.stickers?.[index];
  return name ? `/poster-themes/${theme.kit}/${name}.webp` : undefined;
}


export function posterLayout(s: PosterSettings) {
  return s.layout ?? (s.theme === "christmas" ? "showcase" : "circle");
}
