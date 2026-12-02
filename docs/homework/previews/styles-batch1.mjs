import { writeFileSync } from "node:fs";
const OUT = process.argv[2];

// ───── 顏色工具 ─────
const hx = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (r) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a, b, t) => toHex(hx(a).map((v, i) => v + (hx(b)[i] - v) * t));
const light = (c, t = 0.45) => mix(c, "#ffffff", t);
const dark = (c, t = 0.3) => mix(c, "#000000", t);

// ───── 元素設計（48×48，所有風格共用同一份形狀，各風格用自己的畫法上色）─────
const soil = ["e", 24, 40, 15, 5, "soil"];
const leafL = (x, y, r) => ["e", x, y, 6.5, 3, "leaf", r];
const stem = (d, role = "stem") => ["l", d, role, 2.6];
const ELEMENTS = {
  種子: [soil, ["e", 24, 37, 4, 2.8, "seed", -20], ["e", 22.8, 36, 1.2, 0.8, "white", -20]],
  發芽: [soil, stem("M24 38 C24 32 24 28 24 25"), leafL(18, 27, -30), leafL(30, 24.5, 30)],
  花苞: [soil, stem("M24 38 V21"), leafL(17.5, 32, -30), leafL(30.5, 29, 30), ["c", 24, 16.5, 5.5, "petal"], ["e", 24, 22, 4.5, 2, "leaf"]],
  開花: [soil, stem("M24 38 V21"), leafL(17.5, 32, -30), leafL(30.5, 29, 30), ...[0, 1, 2, 3, 4].map((i) => ["c", 24 + 6.2 * Math.cos(i * 1.2566 - 1.57), 15 + 6.2 * Math.sin(i * 1.2566 - 1.57), 5, "petal"]), ["c", 24, 15, 3.6, "center"]],
  結果: [soil, stem("M24 38 V20"), leafL(16.5, 31, -30), leafL(31.5, 29, 30), ["c", 24, 20, 9.5, "fruit"], ["e", 20.6, 16.5, 2.6, 1.6, "white", -35], ["e", 24, 10.6, 5, 2.2, "leaf"], ["l", "M24 11 V8", "stem", 2]],
  枯萎: [soil, stem("M24 38 C24 31 29 27 33 29", "woodD"), ["e", 28.5, 34, 5.5, 2.4, "seed", 35], ["c", 34, 30, 4, "woodD"]],
  金幣: [["c", 24, 24, 16.5, "gold"], ["ring", 24, 24, 11.5, "gold2", 2], ["p", "M24 15.5 l2.6 5.6 l6 .7 l-4.5 4.1 l1.3 6 l-5.4-3.1 l-5.4 3.1 l1.3-6 l-4.5-4.1 l6-.7z", "gold2"]],
  出貨箱: [["r", 6, 16, 36, 24, 2, "wood"], ["l", "M7 24 H41", "woodD", 1.8], ["l", "M7 32 H41", "woodD", 1.8], ["r", 4, 11, 40, 7, 2, "woodD"], ["r", 17, 22, 14, 9, 1.5, "paper"], ["l", "M20 26.5 H28", "ink", 1.6]],
  信箱: [["r", 22, 28, 4.5, 14, 1, "woodD"], ["p", "M9 18 Q9 8 24 8 Q39 8 39 18 V29 H9Z", "blue"], ["r", 15, 17, 18, 3.4, 1.6, "ink"], ["r", 37, 9, 2, 14, 0, "woodD"], ["r", 38, 9, 8, 5.5, 1, "red"]],
  獎盃: [["l", "M14 12 Q5 12 8 19.5 Q10 23.5 15.5 23", "gold2", 2.6], ["l", "M34 12 Q43 12 40 19.5 Q38 23.5 32.5 23", "gold2", 2.6], ["p", "M14 7 H34 V18 Q34 29 24 31 Q14 29 14 18Z", "gold"], ["r", 21, 30, 6, 6, 0, "gold2"], ["r", 14, 35, 20, 6, 2, "woodD"], ["l", "M19 12 V19", "white", 2.2]],
  禮物: [["r", 8, 21, 32, 19, 2, "blue"], ["r", 6, 15, 36, 8, 2, "petal"], ["r", 21.8, 15, 4.4, 25, 0, "gold"], ["e", 17.5, 12, 5.5, 3.6, "gold", -22], ["e", 30.5, 12, 5.5, 3.6, "gold", 22], ["c", 24, 13, 2.4, "gold2"]],
  小雞: [["l", "M20 38 V43 M28 38 V43", "red", 2.2], ["c", 24, 28, 12.5, "pet"], ["c", 24, 15.5, 8.5, "pet"], ["p", "M30 15 L37 17.5 L30 20Z", "red"], ["c", 27.5, 13.8, 1.6, "ink"], ["e", 17.5, 29, 5.5, 3.8, "gold2", -20], ["p", "M22 7.5 q1-4 3-1 q1-3 3 0", "red"]],
};
const ORDER = Object.keys(ELEMENTS);

function renderEl(name, st, id) {
  const P = st.pal;
  const out = [];
  for (const p of ELEMENTS[name]) {
    const t = p[0];
    if (t === "l") {
      const [, d, role, w] = p;
      out.push(st.line(d, P[role], w));
      continue;
    }
    let tag, geo, role, extra = "";
    if (t === "e") { const [, cx, cy, rx, ry, r, rot = 0] = p; tag = "ellipse"; geo = `cx="${cx}" cy="${cy}" rx="${rx}" ry="${ry}"` + (rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ""); role = r; }
    else if (t === "c") { const [, cx, cy, r0, r] = p; tag = "circle"; geo = `cx="${cx}" cy="${cy}" r="${r0}"`; role = r; }
    else if (t === "r") { const [, x, y, w, h, rr, r] = p; tag = "rect"; geo = `x="${x}" y="${y}" width="${w}" height="${h}" rx="${rr}"`; role = r; }
    else if (t === "p") { const [, d, r] = p; tag = "path"; geo = `d="${d}"`; role = r; }
    else if (t === "ring") { const [, cx, cy, r0, r, w] = p; out.push(st.ring(cx, cy, r0, P[r], w)); continue; }
    out.push(st.shape(tag, geo, role, P));
  }
  return `<svg viewBox="0 0 48 48" width="100%" height="100%" ${st.filterAttr ? `filter="url(#${st.filterAttr})"` : ""}>${st.pre ?? ""}<g ${st.filterAttr ? `filter="url(#${st.filterAttr})"` : ""}>${out.join("")}</g></svg>`;
}

// ───── 五款風格：畫法 + 色票 ─────
const STYLES = {
  wc: {
    id: "wc", name: "水彩手繪", tag: "繪本・柔和・溫暖", note: "像手繪水彩童書：邊緣有一點手抖、顏色半透明暈開，紙張底色。氣質最溫柔，適合療癒、長輩友善。",
    kw: ["水彩暈染", "手抖墨線", "紙張質感", "粉嫩色"],
    pal: { leaf: "#8fbf9a", stem: "#6f9a78", petal: "#f2a5b8", center: "#f3d38a", soil: "#b9916a", seed: "#d9b26a", fruit: "#e8806e", gold: "#efc96a", gold2: "#d8a94a", wood: "#cfa57c", woodD: "#a98055", paper: "#fbf3e2", red: "#d86a5e", blue: "#8fb8d6", ink: "#5a4636", pet: "#f6dc8a", white: "#ffffff" },
    swatch: ["#fbf3e2", "#8fbf9a", "#f2a5b8", "#f3d38a", "#8fb8d6", "#5a4636"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" fill-opacity=".82" stroke="${P.ink}" stroke-opacity=".7" stroke-width="1.2"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" stroke-opacity=".9"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}" stroke-opacity=".8"/>`,
    filterAttr: "wob",
  },
  clay: {
    id: "clay", name: "黏土立體", tag: "圓潤・Q 彈・立體", note: "像黏土動畫的手捏玩具：全部圓滾滾、有高光和軟陰影，顏色鮮亮。最有「可以捏一捏」的可愛感，年輕族群會喜歡。",
    kw: ["立體高光", "軟陰影", "圓胖造型", "糖果色"],
    pal: { leaf: "#5fcf68", stem: "#43b052", petal: "#ff8fb3", center: "#ffd84a", soil: "#a9744a", seed: "#e8b64a", fruit: "#ff6a5a", gold: "#ffcf33", gold2: "#e6a800", wood: "#e0a05e", woodD: "#b87a3f", paper: "#fff1d0", red: "#ff5a5a", blue: "#6fb6ff", ink: "#7a4a2a", pet: "#ffd84a", white: "#ffffff" },
    swatch: ["#fff1d0", "#5fcf68", "#ff8fb3", "#ffcf33", "#6fb6ff", "#ff6a5a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="url(#cg-${role})"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w + 0.8}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w + 0.6}" stroke-opacity=".7"/>`,
    filterAttr: "clayShadow",
  },
  pc: {
    id: "pc", name: "國風剪紙", tag: "紅金・對稱・喜氣", note: "像中國剪紙與年畫：朱紅、金、墨綠，沒有框線，一層層疊的紙有微微陰影。很有華人節慶感，和「美力之星」的高雅氣質很搭。",
    kw: ["紙雕層疊", "朱紅金箔", "雲紋回紋", "無外框"],
    pal: { leaf: "#2f7d6b", stem: "#1f5a4c", petal: "#d6332f", center: "#e8b23a", soil: "#4a3028", seed: "#e8b23a", fruit: "#d6332f", gold: "#e8b23a", gold2: "#b5841a", wood: "#8a4a30", woodD: "#5a2e1e", paper: "#f4ead3", red: "#c8322c", blue: "#2b4a7a", ink: "#2a1a14", pet: "#e8b23a", white: "#f4ead3" },
    swatch: ["#f4ead3", "#c8322c", "#e8b23a", "#2f7d6b", "#2b4a7a", "#2a1a14"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`,
    filterAttr: "cutShadow",
  },
  br: {
    id: "br", name: "粗框潮流", tag: "粗黑框・撞色・俐落", note: "新粗野主義／潮流插畫：粗黑框、飽和撞色、硬邊陰影，像貼紙。最有個性、最清楚易讀，按鈕一看就知道能按。",
    kw: ["3px 粗黑框", "硬陰影", "高飽和撞色", "貼紙感"],
    pal: { leaf: "#3ddc84", stem: "#1a9a55", petal: "#ff5fa2", center: "#ffe14d", soil: "#b8743f", seed: "#ffb347", fruit: "#ff4d4d", gold: "#ffe14d", gold2: "#ffb300", wood: "#ffb347", woodD: "#e0861e", paper: "#fff7d6", red: "#ff4d4d", blue: "#4d9bff", ink: "#111111", pet: "#ffe14d", white: "#ffffff" },
    swatch: ["#fff7d6", "#3ddc84", "#ff5fa2", "#ffe14d", "#4d9bff", "#111111"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" stroke="#111" stroke-width="2.2" stroke-linejoin="round"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="#111" stroke-width="${w + 2.6}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#111" stroke-width="${w + 0.8}"/>`,
    filterAttr: "hardShadow",
  },
  nl: {
    id: "nl", name: "霓虹夜光", tag: "深色・發光・科幻", note: "像夜裡的霓虹招牌：深藍底、細線條發光，彩色光暈。和其他四款最不一樣（深色），酷、有未來感，晚上看不刺眼。",
    kw: ["深色背景", "發光線條", "霓虹光暈", "網格地平線"],
    pal: { leaf: "#39ff9c", stem: "#22d97f", petal: "#ff4fd8", center: "#ffe94d", soil: "#8a6cff", seed: "#ffe94d", fruit: "#ff5a6e", gold: "#ffe94d", gold2: "#ffb347", wood: "#4dd8ff", woodD: "#2aa6d0", paper: "#4d6bff", red: "#ff5a6e", blue: "#4dd8ff", ink: "#9ab0ff", pet: "#ffe94d", white: "#e8f0ff" },
    swatch: ["#0b1026", "#39ff9c", "#ff4fd8", "#ffe94d", "#4dd8ff", "#8a6cff"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" fill-opacity=".16" stroke="${P[role]}" stroke-width="1.7" stroke-linejoin="round"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${Math.max(1.8, w - 0.6)}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${Math.max(1.4, w - 0.4)}"/>`,
    filterAttr: "glow",
  },
};

// ───── 共用 defs：濾鏡與黏土漸層 ─────
const roles = ["leaf", "stem", "petal", "center", "soil", "seed", "fruit", "gold", "gold2", "wood", "woodD", "paper", "red", "blue", "ink", "pet", "white"];
const defs = `<svg width="0" height="0" style="position:absolute"><defs>
<filter id="wob" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".06" numOctaves="2" seed="4" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="2.2"/></filter>
<filter id="clayShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="2.2" stdDeviation="1.6" flood-color="#5a3a1a" flood-opacity=".38"/></filter>
<filter id="cutShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="1.2" dy="1.8" stdDeviation=".5" flood-color="#3a1208" flood-opacity=".42"/></filter>
<filter id="hardShadow" x="-20%" y="-20%" width="145%" height="145%"><feDropShadow dx="2.4" dy="2.4" stdDeviation="0" flood-color="#111" flood-opacity="1"/></filter>
<filter id="glow" x="-40%" y="-40%" width="180%" height="180%"><feGaussianBlur stdDeviation="1.5" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
${roles.map((r) => { const c = STYLES.clay.pal[r]; return `<radialGradient id="cg-${r}" cx=".34" cy=".28" r=".85"><stop offset="0" stop-color="${light(c, 0.62)}"/><stop offset=".38" stop-color="${c}"/><stop offset="1" stop-color="${dark(c, 0.26)}"/></radialGradient>`; }).join("")}
</defs></svg>`;

// ───── 每款的橫幅風景（手機畫面上方）─────
const BANNER = {
  wc: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#fbf3e2"/><g filter="url(#wob)"><circle cx="300" cy="30" r="17" fill="#f6d58a" fill-opacity=".85"/><ellipse cx="90" cy="30" rx="34" ry="11" fill="#bcd8ee" fill-opacity=".8"/><ellipse cx="120" cy="38" rx="26" ry="9" fill="#bcd8ee" fill-opacity=".7"/><path d="M0 92 Q70 56 150 84 T360 76 V120 H0Z" fill="#a8cdb0" fill-opacity=".85"/><path d="M0 108 Q90 84 180 104 T360 96 V120 H0Z" fill="#86b894" fill-opacity=".85"/><rect x="238" y="62" width="5" height="26" fill="#a98055"/><circle cx="240" cy="56" r="17" fill="#f2a5b8" fill-opacity=".85"/><circle cx="228" cy="62" r="10" fill="#f7c9d4" fill-opacity=".9"/></g></svg>`,
  clay: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#9fdcff"/><stop offset="1" stop-color="#d8f2ff"/></linearGradient></defs><rect width="360" height="120" fill="url(#sk)"/><circle cx="300" cy="28" r="17" fill="url(#cg-gold)"/><ellipse cx="86" cy="30" rx="30" ry="12" fill="#fff"/><ellipse cx="110" cy="36" rx="22" ry="9" fill="#fff"/><ellipse cx="90" cy="130" rx="190" ry="60" fill="url(#cg-leaf)"/><ellipse cx="290" cy="138" rx="170" ry="58" fill="url(#cg-stem)"/><g filter="url(#clayShadow)"><circle cx="236" cy="66" r="18" fill="url(#cg-petal)"/><rect x="233" y="78" width="7" height="22" rx="3" fill="url(#cg-woodD)"/></g></svg>`,
  pc: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#c8322c"/><circle cx="290" cy="46" r="30" fill="#e8b23a"/><g filter="url(#cutShadow)"><path d="M0 84 L50 44 L96 80 L150 36 L210 82 L270 52 L360 90 V120 H0Z" fill="#8f2a24"/><path d="M0 100 L70 66 L130 98 L200 64 L270 100 L330 76 L360 92 V120 H0Z" fill="#2f7d6b"/><path d="M0 114 L60 92 L130 112 L220 90 L300 112 L360 100 V120 H0Z" fill="#1f5a4c"/></g><g fill="none" stroke="#f4ead3" stroke-width="2" opacity=".9"><path d="M30 26 q6-10 14 0 q8-10 14 0 q-6 8-14 4 q-8 4-14-4z"/><path d="M118 16 q6-10 14 0 q8-10 14 0 q-6 8-14 4 q-8 4-14-4z"/></g></svg>`,
  br: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#4d9bff"/><g stroke="#111" stroke-width="3" stroke-linejoin="round"><circle cx="300" cy="32" r="18" fill="#ffe14d"/><path d="M0 80 L60 40 L120 78 L190 34 L250 76 L310 50 L360 70 V120 H0Z" fill="#ff5fa2"/><rect x="-4" y="92" width="368" height="40" fill="#3ddc84"/><rect x="130" y="62" width="48" height="32" fill="#fff7d6"/><path d="M124 62 L154 42 L184 62Z" fill="#ff4d4d"/><rect x="148" y="74" width="14" height="20" fill="#ffb347"/></g></svg>`,
  nl: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><defs><linearGradient id="ng" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#150a3a"/><stop offset="1" stop-color="#3a0f5a"/></linearGradient></defs><rect width="360" height="120" fill="url(#ng)"/><g filter="url(#glow)"><circle cx="270" cy="52" r="26" fill="#ff4fd8" fill-opacity=".25" stroke="#ff4fd8" stroke-width="2"/><path d="M0 76 H360" stroke="#4dd8ff" stroke-width="1.6"/><g stroke="#4dd8ff" stroke-width="1" opacity=".8">${[-120, -60, 0, 60, 120, 180, 240, 300, 360, 420, 480].map((x, i) => `<path d="M${x} 120 L${120 + i * 12} 76"/>`).join("")}<path d="M0 88 H360 M0 102 H360 M0 116 H360"/></g><path d="M30 76 V50 L44 42 V76 M60 76 V34 L76 28 V76 M110 76 V56 L124 50 V76" fill="none" stroke="#39ff9c" stroke-width="1.8"/></g></svg>`,
};

// ───── CSS（每款一組）─────
const CSS = `
*{box-sizing:border-box;margin:0}
body{width:1080px;padding:30px;font-family:"Noto Sans CJK TC","Noto Sans TC",sans-serif}
h1{font-size:40px;letter-spacing:2px}.tag{font-size:17px;margin:4px 0 8px;opacity:.85}.note{font-size:15px;line-height:1.6;max-width:900px}
.kw{display:flex;gap:8px;margin:12px 0 18px;flex-wrap:wrap}.kw span{padding:4px 12px;font-size:13px;font-weight:700}
.cols{display:flex;gap:26px;align-items:flex-start}.left{flex:1;min-width:0}
h2{font-size:16px;margin:14px 0 8px;letter-spacing:1px}
.sw{display:flex;gap:8px}.sw i{width:54px;height:36px;display:block}
.grid{display:grid;grid-template-columns:repeat(6,1fr);gap:10px}
.cell{text-align:center;padding:8px 4px 6px}.cell .ic{width:64px;height:64px;margin:0 auto}.cell b{display:block;font-size:12px;margin-top:3px}
.ui{display:flex;flex-direction:column;gap:12px}.row{display:flex;gap:10px;align-items:center;flex-wrap:wrap}
.panel{padding:12px 14px;font-size:14px}.panel b{display:block;font-size:16px;margin-bottom:2px}
.btn{padding:12px 22px;font-size:16px;font-weight:800;font-family:inherit;cursor:pointer}
.chip{padding:3px 12px;font-size:13px;font-weight:700;display:inline-block}
.bar{height:20px;width:100%}.bar i{display:block;height:100%;width:64%}
.phone{width:372px;flex:none;padding:10px}.screen{overflow:hidden;position:relative}
.ph-banner{height:126px;position:relative}.ph-banner .t{position:absolute;left:14px;top:12px}.ph-banner .t b{font-size:20px;display:block}.ph-banner .t small{font-size:12px}
.coinbadge{position:absolute;right:12px;top:12px;display:flex;align-items:center;gap:4px;padding:3px 10px 3px 4px;font-weight:800;font-size:16px}.coinbadge svg{width:26px;height:26px}
.body{padding:12px;display:flex;flex-direction:column;gap:10px}
.card{padding:10px 12px;display:flex;flex-direction:column;gap:8px}.hd{display:flex;justify-content:space-between;align-items:center}.hd b{font-size:16px}
.score{display:flex;align-items:center;gap:6px;font-weight:800;font-size:22px}.score svg{width:30px;height:30px}.score small{font-size:12px;font-weight:600;opacity:.75}
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.tile{text-align:center;padding:6px 2px 4px;font-size:12px;font-weight:700}.tile .cr{display:flex;justify-content:center;height:38px}.tile .cr svg{width:36px;height:36px}
.nav{display:flex;justify-content:space-around;padding:8px 4px 6px;font-size:11px;font-weight:700}.nav div{text-align:center;padding:2px 8px;opacity:.75}.nav div.on{opacity:1}.nav svg{width:22px;height:22px;display:block;margin:0 auto 1px}
/* ───── 水彩 ───── */
.wc{background:#f2e6cc;color:#5a4636}.wc .kw span{background:#f7c9d4;border-radius:14px;color:#7a3a4a}
.wc .sw i{border-radius:50% 45% 55% 48%;box-shadow:0 0 0 1.5px #5a463655}
.wc .cell,.wc .panel,.wc .card,.wc .tile{background:#fbf3e2;border:1.5px solid #5a463666;border-radius:14px 10px 15px 11px;box-shadow:0 2px 0 #c9b79a}
.wc .btn{background:#f2a5b8;color:#5a2a38;border:1.5px solid #5a4636;border-radius:20px 24px 22px 26px;box-shadow:0 3px 0 #c9798f}.wc .btn.s{background:#bcd8ee;color:#2f4a60;box-shadow:0 3px 0 #86a8c2}.wc .btn.d{background:#f0b8a8;color:#6a2a1a;box-shadow:0 3px 0 #c98a78}
.wc .chip{background:#f3d38a;border-radius:12px;border:1px solid #5a463655}.wc .bar{background:#eadfc6;border-radius:12px;border:1.5px solid #5a463666;overflow:hidden}.wc .bar i{background:linear-gradient(90deg,#f2a5b8,#f7c9d4);border-radius:12px}
.wc .phone{background:#5a4636;border-radius:34px}.wc .screen{background:#f2e6cc;border-radius:26px}.wc .nav{background:#fbf3e2;border-top:1.5px dashed #5a463666}.wc .coinbadge{background:#fbf3e2cc;border-radius:16px;border:1.5px solid #5a463666}.wc .ph-banner .t{background:#fbf3e2dd;padding:3px 10px;border-radius:10px}
/* ───── 黏土 ───── */
.clay{background:#ffe9c9;color:#6a3f1f}.clay .kw span{background:#fff;border-radius:20px;box-shadow:0 3px 0 #e8c9a0}
.clay .sw i{border-radius:50%;box-shadow:inset 0 -6px 0 #0002,0 3px 0 #0002}
.clay .cell,.clay .panel,.clay .card,.clay .tile{background:#fff6e2;border-radius:24px;box-shadow:0 6px 0 #e6c8a0,0 10px 14px #b87a3f33,inset 0 3px 0 #fff}
.clay .btn{background:linear-gradient(#ff9ab9,#ff7aa2);color:#fff;border:0;border-radius:30px;box-shadow:0 6px 0 #d4577f,0 10px 12px #b8456655,inset 0 3px 0 #ffd0de;text-shadow:0 2px 0 #c0476d}.clay .btn.s{background:linear-gradient(#8ccaff,#62adf5);box-shadow:0 6px 0 #3f86cc,0 10px 12px #2a5a9a44,inset 0 3px 0 #cfe8ff;text-shadow:0 2px 0 #3470b0}.clay .btn.d{background:linear-gradient(#ff8a7a,#ff6a5a);box-shadow:0 6px 0 #cc4538,0 10px 12px #8a2a2244,inset 0 3px 0 #ffc4ba}
.clay .chip{background:#ffd84a;border-radius:20px;box-shadow:0 3px 0 #d8a800,inset 0 2px 0 #fff3a0}.clay .bar{background:#ecd4b0;border-radius:20px;box-shadow:inset 0 3px 4px #b87a3f66;overflow:hidden}.clay .bar i{background:linear-gradient(#8aea84,#4fc058);border-radius:20px;box-shadow:inset 0 3px 0 #c8ffc4}
.clay .phone{background:#fff;border-radius:44px;box-shadow:0 10px 0 #e6c8a0,0 18px 24px #b87a3f44}.clay .screen{background:#ffe9c9;border-radius:34px}.clay .nav{background:#fff6e2;border-radius:28px 28px 0 0;box-shadow:0 -4px 8px #b87a3f22}.clay .coinbadge{background:#fff6e2;border-radius:20px;box-shadow:0 4px 0 #e6c8a0}
/* ───── 國風剪紙 ───── */
.pc{background:#f4ead3;color:#2a1a14}.pc h1{color:#c8322c}.pc .kw span{background:#c8322c;color:#f4ead3;clip-path:polygon(6% 0,94% 0,100% 50%,94% 100%,6% 100%,0 50%)}
.pc .sw i{box-shadow:2px 3px 0 #2a1a1455}
.pc .cell,.pc .panel,.pc .card,.pc .tile{background:#fbf5e4;border:2px solid #c8322c;box-shadow:3px 4px 0 #8f2a2455;position:relative;outline:1.5px solid #e8b23a;outline-offset:-6px}
.pc .btn{background:#c8322c;color:#f4ead3;border:2px solid #e8b23a;box-shadow:3px 4px 0 #6a1a16;letter-spacing:3px;clip-path:none;border-radius:2px}.pc .btn.s{background:#2f7d6b;box-shadow:3px 4px 0 #17483c}.pc .btn.d{background:#2a1a14;color:#e8b23a;box-shadow:3px 4px 0 #000}
.pc .chip{background:#e8b23a;color:#5a2e1e;border-radius:2px}.pc .bar{background:#e8dcc0;border:2px solid #c8322c;border-radius:0}.pc .bar i{background:repeating-linear-gradient(90deg,#c8322c 0 10px,#e8b23a 10px 14px)}
.pc .phone{background:#8f2a24;border-radius:22px;box-shadow:4px 6px 0 #2a1a1455}.pc .screen{background:#f4ead3;border-radius:14px}.pc .nav{background:#c8322c;color:#f4ead3}.pc .coinbadge{background:#f4ead3;border:2px solid #e8b23a;border-radius:2px;box-shadow:2px 3px 0 #6a1a16}.pc .ph-banner .t{color:#f4ead3;text-shadow:2px 2px 0 #6a1a16}
/* ───── 粗框潮流 ───── */
.br{background:#ffe14d;color:#111}.br h1{text-transform:none;text-shadow:3px 3px 0 #ff5fa2}.br .kw span{background:#fff;border:3px solid #111;box-shadow:3px 3px 0 #111;border-radius:0}
.br .sw i{border:3px solid #111;box-shadow:3px 3px 0 #111}
.br .cell,.br .panel,.br .card,.br .tile{background:#fff7d6;border:3px solid #111;box-shadow:5px 5px 0 #111;border-radius:6px}
.br .btn{background:#ff5fa2;color:#111;border:3px solid #111;box-shadow:5px 5px 0 #111;border-radius:6px;text-transform:none}.br .btn.s{background:#4d9bff}.br .btn.d{background:#ff4d4d;color:#fff}
.br .chip{background:#3ddc84;border:2.5px solid #111;border-radius:4px;box-shadow:2px 2px 0 #111}.br .bar{background:#fff;border:3px solid #111;border-radius:0;box-shadow:3px 3px 0 #111}.br .bar i{background:repeating-linear-gradient(135deg,#3ddc84 0 12px,#2ab868 12px 24px);border-right:3px solid #111}
.br .phone{background:#111;border-radius:28px;box-shadow:8px 8px 0 #ff5fa2}.br .screen{background:#4d9bff;border-radius:20px}.br .nav{background:#fff7d6;border-top:3px solid #111}.br .coinbadge{background:#fff;border:3px solid #111;box-shadow:3px 3px 0 #111;border-radius:6px}.br .ph-banner .t b{text-shadow:2px 2px 0 #fff}
/* ───── 霓虹夜光 ───── */
.nl{background:#0b1026;color:#d8e4ff}.nl h1{color:#ff4fd8;text-shadow:0 0 14px #ff4fd8aa,0 0 3px #ff4fd8}.nl .kw span{border:1.5px solid #4dd8ff;color:#4dd8ff;box-shadow:0 0 8px #4dd8ff66,inset 0 0 6px #4dd8ff33;border-radius:4px}
.nl .sw i{border:1.5px solid #fff4;box-shadow:0 0 10px currentColor;border-radius:3px}
.nl .cell,.nl .panel,.nl .card,.nl .tile{background:#121a3d;border:1.5px solid #4dd8ff;border-radius:8px;box-shadow:0 0 10px #4dd8ff44,inset 0 0 14px #4dd8ff18}
.nl .btn{background:#ff4fd822;color:#ff9af0;border:1.8px solid #ff4fd8;border-radius:6px;box-shadow:0 0 12px #ff4fd899,inset 0 0 10px #ff4fd844;text-shadow:0 0 8px #ff4fd8;letter-spacing:2px}.nl .btn.s{background:#4dd8ff22;color:#a8ecff;border-color:#4dd8ff;box-shadow:0 0 12px #4dd8ff99,inset 0 0 10px #4dd8ff44;text-shadow:0 0 8px #4dd8ff}.nl .btn.d{background:#ff5a6e22;color:#ffaab4;border-color:#ff5a6e;box-shadow:0 0 12px #ff5a6e99,inset 0 0 10px #ff5a6e44;text-shadow:0 0 8px #ff5a6e}
.nl .chip{border:1.5px solid #39ff9c;color:#39ff9c;border-radius:4px;box-shadow:0 0 8px #39ff9c66;text-shadow:0 0 6px #39ff9c}.nl .bar{background:#0b1026;border:1.5px solid #4dd8ff;border-radius:3px;box-shadow:0 0 8px #4dd8ff55}.nl .bar i{background:linear-gradient(90deg,#39ff9c,#4dd8ff);box-shadow:0 0 12px #39ff9c}
.nl .phone{background:#1a2250;border-radius:30px;box-shadow:0 0 24px #ff4fd855}.nl .screen{background:#0b1026;border-radius:22px}.nl .nav{background:#121a3d;border-top:1.5px solid #4dd8ff;box-shadow:0 -2px 12px #4dd8ff44}.nl .coinbadge{background:#121a3d;border:1.5px solid #ffe94d;border-radius:14px;box-shadow:0 0 10px #ffe94d66}.nl .ph-banner .t b{text-shadow:0 0 10px #ff4fd8}
`;

// ───── 組裝一張設計板 ─────
const navIcons = (st) => ["作業", "批改", "通知", "我的"].map((n, i) => `<div class="${i === 0 ? "on" : ""}"><svg viewBox="0 0 24 24" fill="${st.id === "nl" ? "none" : "currentColor"}" ${st.id === "nl" ? 'stroke="currentColor" stroke-width="1.8"' : ""}>${["<rect x='5' y='3' width='14' height='18' rx='2'/><path d='M8 8h8M8 12h8M8 16h5' stroke='#fff' stroke-width='1.6' fill='none'/>", "<path d='M4 13l5 5L20 6' stroke='currentColor' stroke-width='3' fill='none' stroke-linecap='round'/>", "<path d='M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 19a2 2 0 0 0 4 0z'/>", "<circle cx='12' cy='8' r='4'/><path d='M4 21a8 8 0 0 1 16 0z'/>"][i]}</svg>${n}</div>`).join("");

function board(st) {
  const el = (n) => renderEl(n, st);
  const cells = ORDER.map((n) => `<div class="cell"><div class="ic">${el(n)}</div><b>${n}</b></div>`).join("");
  const tiles = [["第一堂", ["發芽", "花苞", "開花"]], ["第二堂", ["種子", "枯萎"]], ["第三堂", ["結果", "結果", "開花"]]]
    .map(([t, cs]) => `<div class="tile"><div class="cr">${cs.map((c) => `<span style="width:${cs.length > 2 ? 24 : 34}px;height:34px;display:block">${el(c)}</span>`).join("")}</div>${t}</div>`).join("");
  return `<!doctype html><meta charset="utf-8"><style>${CSS}</style><body class="${st.id}">${defs}
<h1>${st.name}</h1><div class="tag">${st.tag}</div><div class="note">${st.note}</div>
<div class="kw">${st.kw.map((k) => `<span>${k}</span>`).join("")}</div>
<div class="cols"><div class="left">
<h2>色票</h2><div class="sw">${st.swatch.map((c) => `<i style="background:${c};color:${c}"></i>`).join("")}</div>
<h2>道具與元素（作物成長 6 階段＋常用道具）</h2><div class="grid">${cells}</div>
<h2>介面零件</h2><div class="ui">
<div class="panel"><b>第三堂・社群與示範</b>截止 2027/1/9 23:59・剩 40 天・已交 3／5 項</div>
<div class="row"><button class="btn">送出作業</button><button class="btn s">收回修改</button><button class="btn d">退回重交</button><span class="chip">已評分</span><span class="chip">待批改 3</span></div>
<div class="bar"><i></i></div></div>
</div>
<div class="phone"><div class="screen">
<div class="ph-banner">${BANNER[st.id]}<div class="t"><b>我的作業農場</b><small>種下作業，收成成長</small></div><div class="coinbadge"><span style="width:26px;height:26px;display:block">${el("金幣")}</span>72</div></div>
<div class="body"><div class="card"><div class="hd"><b>美力之星 第二屆</b><span class="chip">進行中</span></div>
<div class="score"><span style="width:30px;height:30px;display:block">${el("金幣")}</span>72<small>我的總分／最近截止 12/12</small></div><div class="bar"><i style="width:72%"></i></div></div>
<div class="tiles">${tiles}</div>
<div class="row" style="justify-content:center"><button class="btn" style="padding:10px 18px;font-size:15px">送出作業</button><span style="width:44px;height:44px;display:block">${el("出貨箱")}</span><span style="width:44px;height:44px;display:block">${el("小雞")}</span></div></div>
<div class="nav">${navIcons(st)}</div></div></div></div></body>`;
}
for (const st of Object.values(STYLES)) {
  // 預先把 filter 掛到整個素材
  writeFileSync(`${OUT}/${st.id}.html`, board(st));
}
console.log("ok");
