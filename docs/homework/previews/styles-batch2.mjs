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


const STYLES = {
  cr: {
    id: "cr", name: "蠟筆塗鴉", tag: "童趣・手塗・活潑", note: "像小朋友用蠟筆畫在作業簿上：顏色塗得有點不均勻、有白色小縫隙、線條歪歪的，背景是橫線筆記本。最親切、最不嚴肅，學員會覺得「交作業像畫畫」。",
    kw: ["蠟筆紋理", "歪歪粗線", "筆記本橫線", "原色系"],
    pal: { leaf: "#3fae4a", stem: "#2a8a38", petal: "#ff6f91", center: "#ffd23f", soil: "#9c6a3c", seed: "#e0a43a", fruit: "#f0453a", gold: "#ffc928", gold2: "#e69a00", wood: "#d9964a", woodD: "#a8662a", paper: "#fff9e0", red: "#f0453a", blue: "#3d8bf2", ink: "#4a3a5a", pet: "#ffd23f", white: "#ffffff" },
    swatch: ["#fff9e0", "#3fae4a", "#ff6f91", "#ffd23f", "#3d8bf2", "#4a3a5a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" stroke="${dark(P[role], 0.38)}" stroke-width="2.1" stroke-linejoin="round"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w + 0.4}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`,
    filterAttr: "crayon",
  },
  fd: {
    id: "fd", name: "摺紙幾何", tag: "俐落・冷靜・現代", note: "像一張張摺出來的色紙：每個形狀沿對角線有一明一暗兩個面，邊緣乾淨沒有框線。簡潔、現代、很有設計感，資訊多的畫面也不會亂。",
    kw: ["對角摺痕", "雙色面", "無外框", "青珊瑚色"],
    pal: { leaf: "#2fb59a", stem: "#1f8f7a", petal: "#ff7b6b", center: "#ffc94d", soil: "#8a6a5a", seed: "#e8b04a", fruit: "#ff5e57", gold: "#ffc94d", gold2: "#e0a020", wood: "#c98a5a", woodD: "#9a6040", paper: "#f6f1e6", red: "#ff5e57", blue: "#4a86d8", ink: "#3a4a5a", pet: "#ffc94d", white: "#ffffff" },
    swatch: ["#f6f1e6", "#2fb59a", "#ff7b6b", "#ffc94d", "#4a86d8", "#3a4a5a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="url(#fg-${role})"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="square"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`,
    filterAttr: "foldShadow",
  },
  uk: {
    id: "uk", name: "和風浮世繪", tag: "靛藍・留白・雅緻", note: "像日本木版畫：靛藍、朱紅、赭黃加上米色紙，細墨線輪廓，背景有青海波浪紋。沉靜有書卷氣，很適合「學習、成長」的主題。",
    kw: ["木版墨線", "青海波紋", "靛藍朱紅", "朱印章"],
    pal: { leaf: "#5f8a62", stem: "#486e4c", petal: "#e0553f", center: "#e8b84a", soil: "#6a4a3a", seed: "#d9a84a", fruit: "#d8442f", gold: "#e0b040", gold2: "#b88a20", wood: "#a8703f", woodD: "#6a4228", paper: "#f1e6cc", red: "#d8442f", blue: "#1f3a5f", ink: "#1f2a3a", pet: "#e8b84a", white: "#f1e6cc" },
    swatch: ["#f1e6cc", "#1f3a5f", "#d8442f", "#e8b84a", "#5f8a62", "#1f2a3a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" stroke="#1f2a3a" stroke-width="1.3" stroke-linejoin="round"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="#1f2a3a" stroke-width="${w + 1.6}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#1f2a3a" stroke-width="${w * 0.6}"/>`,
    filterAttr: "print",
  },
  rs: {
    id: "rs", name: "孔版印刷", tag: "復古・撞色・印刷感", note: "像獨立刊物的孔版（Risograph）印刷：只用螢光粉、藍、黃、青綠幾種油墨，疊色會變深，邊緣有一點套印偏位，底紙有網點。很文青、有手作雜誌感。",
    kw: ["套印偏位", "油墨疊色", "網點紙", "螢光粉藍"],
    pal: { leaf: "#00b89c", stem: "#00967f", petal: "#ff4f9a", center: "#ffd23a", soil: "#ff8a3d", seed: "#ffd23a", fruit: "#ff4f9a", gold: "#ffd23a", gold2: "#ff8a3d", wood: "#ff8a3d", woodD: "#3d5afe", paper: "#f7f1e0", red: "#ff4f9a", blue: "#3d5afe", ink: "#2a2a8a", pet: "#ffd23a", white: "#f7f1e0" },
    swatch: ["#f7f1e0", "#ff4f9a", "#3d5afe", "#ffd23a", "#00b89c", "#ff8a3d"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" style="mix-blend-mode:multiply"/><g transform="translate(.9 .7)"><${tag} ${geo} fill="none" stroke="#3d5afe" stroke-opacity=".8" stroke-width=".9" style="mix-blend-mode:multiply"/></g>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w}" stroke-linecap="round" style="mix-blend-mode:multiply"/><g transform="translate(.9 .7)"><path d="${d}" fill="none" stroke="#3d5afe" stroke-opacity=".7" stroke-width=".9" stroke-linecap="round"/></g>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#3d5afe" stroke-opacity=".8" stroke-width="${w * 0.7}"/>`,
  },
  ft: {
    id: "ft", name: "毛氈刺繡", tag: "布藝・柔軟・手作", note: "像手縫的毛氈布包：每個形狀是一塊毛氈，邊上有縫線小針腳，有微微的毛絨質感和柔軟陰影，背景是布紋。最有溫度、最像「手作禮物」。",
    kw: ["毛氈質感", "縫線針腳", "布紋背景", "柔和粉彩"],
    pal: { leaf: "#6fae6a", stem: "#4f8f52", petal: "#f28ab2", center: "#ffd36a", soil: "#8a5a4a", seed: "#e0b060", fruit: "#e8604f", gold: "#f5c04a", gold2: "#d49a2a", wood: "#c98f6a", woodD: "#9a6048", paper: "#fdf0e0", red: "#e8604f", blue: "#6a9ee0", ink: "#5a3a4a", pet: "#ffd36a", white: "#ffffff" },
    swatch: ["#fdf0e0", "#6fae6a", "#f28ab2", "#ffd36a", "#6a9ee0", "#8a5a4a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}"/><${tag} ${geo} fill="none" stroke="#ffffff" stroke-opacity=".8" stroke-width=".9" stroke-dasharray="2 1.6"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w + 0.6}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="#fff" stroke-opacity=".6" stroke-width=".8" stroke-dasharray="1.8 1.8" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="#fff" stroke-opacity=".85" stroke-width="1" stroke-dasharray="2 1.6"/>`,
    filterAttr: "felt",
  },
};

const roles = ["leaf", "stem", "petal", "center", "soil", "seed", "fruit", "gold", "gold2", "wood", "woodD", "paper", "red", "blue", "ink", "pet", "white"];
const defs = `<svg width="0" height="0" style="position:absolute"><defs>
<filter id="crayon" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" result="d"/><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="2" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -2.2 0 0 2.15" result="m"/><feComposite in="d" in2="m" operator="in"/></filter>
<filter id="foldShadow" x="-20%" y="-20%" width="140%" height="150%"><feDropShadow dx="0" dy="1.6" stdDeviation="1" flood-color="#2a3a4a" flood-opacity=".3"/></filter>
<filter id="print" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".5" numOctaves="2" seed="5" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale=".9"/></filter>
<filter id="felt" x="-15%" y="-15%" width="130%" height="145%"><feDropShadow dx="0" dy="1.5" stdDeviation="1.1" flood-color="#4a2a3a" flood-opacity=".38" result="s"/><feTurbulence type="fractalNoise" baseFrequency="1.8" numOctaves="2" seed="3" result="n"/><feColorMatrix in="n" type="matrix" values="0 0 0 0 .35  0 0 0 0 .3  0 0 0 0 .3  0 0 0 .55 -.08" result="nn"/><feComposite in="nn" in2="SourceAlpha" operator="in" result="gr"/><feMerge><feMergeNode in="s"/><feMergeNode in="gr"/></feMerge></filter>
${roles.map((r) => { const c = STYLES.fd.pal[r]; return `<linearGradient id="fg-${r}" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${light(c, 0.28)}"/><stop offset=".5" stop-color="${light(c, 0.28)}"/><stop offset=".5" stop-color="${dark(c, 0.14)}"/><stop offset="1" stop-color="${dark(c, 0.14)}"/></linearGradient>`; }).join("")}
<pattern id="dots" width="6" height="6" patternUnits="userSpaceOnUse"><circle cx="3" cy="3" r="1.3" fill="#ff4f9a"/></pattern>
</defs></svg>`;

const BANNER = {
  cr: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#fff9e0"/><g filter="url(#crayon)"><rect width="360" height="84" fill="#9fd0ff"/><circle cx="296" cy="30" r="18" fill="#ffd23f" stroke="#e69a00" stroke-width="3"/><path d="M296 4v-6M296 56v6M270 30h-6M322 30h6M278 12l-4-4M314 48l4 4M278 48l-4 4M314 12l4-4" stroke="#e69a00" stroke-width="3" stroke-linecap="round"/><path d="M0 84 Q60 56 130 80 T260 74 T360 82 V120 H0Z" fill="#3fae4a" stroke="#2a8a38" stroke-width="3"/><rect x="226" y="62" width="7" height="28" fill="#a8662a"/><circle cx="230" cy="54" r="18" fill="#ff6f91" stroke="#b8345a" stroke-width="3"/><path d="M40 28 q10-14 22 0 q12-12 24 2 q-6 8-46 0z" fill="#fff" stroke="#9fb8d8" stroke-width="2.4"/></g></svg>`,
  fd: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#d6ecf0"/><g filter="url(#foldShadow)"><path d="M0 100 L70 38 L70 100Z" fill="#3fc6aa"/><path d="M70 38 L130 100 H70Z" fill="#1f8f7a"/><path d="M90 100 L170 24 L170 100Z" fill="#ff8a7a"/><path d="M170 24 L250 100 H170Z" fill="#d9584a"/><path d="M220 100 L290 50 L290 100Z" fill="#ffd66d"/><path d="M290 50 L360 100 H290Z" fill="#d9a020"/><circle cx="300" cy="26" r="15" fill="#ffc94d"/><path d="M300 11 A15 15 0 0 1 300 41Z" fill="#e0a020"/><path d="M0 100 H360 V120 H0Z" fill="#4a86d8"/></g></svg>`,
  uk: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#f1e6cc"/><circle cx="260" cy="40" r="22" fill="#d8442f"/><path d="M0 40 H360" stroke="#d9c9a0" stroke-width="10" opacity=".6"/><path d="M60 82 L120 34 L150 52 L190 20 L250 82Z" fill="#1f3a5f" stroke="#1f2a3a" stroke-width="1.5" stroke-linejoin="round"/><path d="M178 29 L190 20 L202 30 L196 36 L190 32 L184 38Z" fill="#f1e6cc"/><g fill="#f1e6cc" stroke="#1f3a5f" stroke-width="1.6">${[0,1,2,3,4,5,6,7,8,9].map((i)=>[0,1,2].map((j)=>`<circle cx="${i*40+(j%2?20:0)}" cy="${88+j*10}" r="20" ${j===0?'fill="#2d5a8a"':j===1?'fill="#1f3a5f"':'fill="#2d5a8a"'}/>`).join("")).join("")}</g><g fill="none" stroke="#f1e6cc" stroke-width="1.2" opacity=".85">${[0,1,2,3,4,5,6,7,8,9].map((i)=>`<path d="M${i*40-10} 92 a10 10 0 0 1 20 0M${i*40-5} 92 a5 5 0 0 1 10 0"/>`).join("")}</g></svg>`,
  rs: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#f7f1e0"/><rect width="360" height="120" fill="url(#dots)" opacity=".18"/><g style="mix-blend-mode:multiply"><circle cx="270" cy="46" r="30" fill="#ff4f9a"/><path d="M0 70 Q80 30 170 66 T360 60 V120 H0Z" fill="#ffd23a"/><path d="M0 96 Q100 66 200 92 T360 86 V120 H0Z" fill="#3d5afe" opacity=".85"/><circle cx="60" cy="34" r="14" fill="#00b89c"/></g></svg>`,
  ft: `<svg viewBox="0 0 360 120" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><rect width="360" height="120" fill="#bfe0f5"/><g filter="url(#felt)"><ellipse cx="80" cy="30" rx="34" ry="13" fill="#fff"/><ellipse cx="110" cy="36" rx="24" ry="10" fill="#fff"/><circle cx="300" cy="30" r="17" fill="#ffd36a"/><path d="M-10 100 Q70 56 150 84 T370 78 V130 H-10Z" fill="#8fcf88"/><path d="M-10 118 Q100 90 200 110 T370 104 V130 H-10Z" fill="#6fae6a"/><rect x="226" y="62" width="7" height="30" rx="3" fill="#9a6048"/><circle cx="230" cy="54" r="17" fill="#f28ab2"/></g><g fill="none" stroke="#fff" stroke-opacity=".75" stroke-width="1.2" stroke-dasharray="3 2.4"><path d="M-10 100 Q70 56 150 84 T370 78"/><ellipse cx="80" cy="30" rx="30" ry="9.5"/><circle cx="300" cy="30" r="13"/></g></svg>`,
};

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
.tiles{display:grid;grid-template-columns:repeat(3,1fr);gap:8px}.tile{text-align:center;padding:6px 2px 4px;font-size:12px;font-weight:700}.tile .crp{display:flex;justify-content:center;height:38px}.tile .crp svg{width:36px;height:36px}
.nav{display:flex;justify-content:space-around;padding:8px 4px 6px;font-size:11px;font-weight:700}.nav div{text-align:center;padding:2px 8px;opacity:.75}.nav div.on{opacity:1}.nav svg{width:22px;height:22px;display:block;margin:0 auto 1px}

/* ───── 蠟筆 ───── */
.cr{background:#fff9e0 repeating-linear-gradient(transparent 0 30px,#bfe0ff 30px 31px);color:#4a3a5a}.cr h1{color:#f0453a;text-shadow:3px 3px 0 #ffd23f}.cr .kw span{background:#ffd23f;border:2.5px solid #4a3a5a;border-radius:255px 15px 225px 15px/15px 225px 15px 255px;transform:rotate(-1.5deg)}
.cr .sw i{border:3px solid #4a3a5a;border-radius:255px 15px 225px 15px/15px 225px 15px 255px}
.cr .cell,.cr .panel,.cr .card,.cr .tile{background:#fffdf0;border:3px solid #4a3a5a;border-radius:255px 15px 225px 15px/15px 225px 15px 255px;box-shadow:4px 4px 0 #4a3a5a33}
.cr .btn{background:#ff6f91;color:#fff;border:3.5px solid #b8345a;border-radius:255px 15px 225px 15px/15px 225px 15px 255px;box-shadow:4px 4px 0 #b8345a55;text-shadow:2px 2px 0 #b8345a}.cr .btn.s{background:#3d8bf2;border-color:#1f5aa8;box-shadow:4px 4px 0 #1f5aa855;text-shadow:2px 2px 0 #1f5aa8}.cr .btn.d{background:#f0453a;border-color:#a8261c;box-shadow:4px 4px 0 #a8261c55;text-shadow:2px 2px 0 #a8261c}
.cr .chip{background:#3fae4a;color:#fff;border:2.5px solid #2a8a38;border-radius:255px 15px 225px 15px/15px 225px 15px 255px}.cr .bar{background:#fff;border:3px solid #4a3a5a;border-radius:15px 255px 15px 225px/225px 15px 255px 15px;overflow:hidden}.cr .bar i{background:repeating-linear-gradient(135deg,#3fae4a 0 7px,#6fd070 7px 12px)}
.cr .phone{background:#4a3a5a;border-radius:30px 12px 28px 14px}.cr .screen{background:#fff9e0 repeating-linear-gradient(transparent 0 26px,#bfe0ff 26px 27px);border-radius:20px 8px 22px 10px}.cr .nav{background:#ffd23f;border-top:3px solid #4a3a5a}.cr .coinbadge{background:#fff;border:3px solid #4a3a5a;border-radius:255px 15px 225px 15px/15px 225px 15px 255px}.cr .ph-banner .t b{color:#4a3a5a}
/* ───── 摺紙 ───── */
.fd{background:#f6f1e6;color:#3a4a5a}.fd h1{color:#1f8f7a}.fd .kw span{background:linear-gradient(135deg,#ffa090 50%,#ff7b6b 50%);color:#fff;clip-path:polygon(0 0,100% 0,100% 100%,10px 100%,0 calc(100% - 10px))}
.fd .sw i{clip-path:polygon(0 0,100% 0,100% 100%,12px 100%,0 calc(100% - 12px));background-image:linear-gradient(135deg,#fff4 50%,#0002 50%)!important}
.fd .cell,.fd .panel,.fd .card,.fd .tile{background:linear-gradient(135deg,#fff 50%,#ecf0f3 50%);clip-path:polygon(0 0,calc(100% - 14px) 0,100% 14px,100% 100%,0 100%);box-shadow:0 0 0 1px #d8dde2}
.fd .btn{background:linear-gradient(135deg,#ff9a8a 50%,#ff6a5a 50%);color:#fff;border:0;clip-path:polygon(0 0,calc(100% - 12px) 0,100% 12px,100% 100%,12px 100%,0 calc(100% - 12px))}.fd .btn.s{background:linear-gradient(135deg,#6a9ee8 50%,#3a76c8 50%)}.fd .btn.d{background:linear-gradient(135deg,#4a5a6a 50%,#2a3a4a 50%)}
.fd .chip{background:linear-gradient(135deg,#ffd978 50%,#f0b030 50%);color:#5a4010;clip-path:polygon(0 0,100% 0,calc(100% - 8px) 100%,0 100%)}.fd .bar{background:#e3e8ec;clip-path:polygon(0 0,100% 0,calc(100% - 10px) 100%,0 100%)}.fd .bar i{background:linear-gradient(135deg,#3fc6aa 50%,#1f8f7a 50%)}
.fd .phone{background:#3a4a5a;border-radius:26px}.fd .screen{background:#f6f1e6;border-radius:18px}.fd .nav{background:linear-gradient(135deg,#fff 50%,#ecf0f3 50%);border-top:1px solid #d8dde2}.fd .coinbadge{background:linear-gradient(135deg,#fff 50%,#ecf0f3 50%);clip-path:polygon(0 0,100% 0,100% calc(100% - 8px),calc(100% - 8px) 100%,0 100%)}
/* ───── 和風 ───── */
.uk{background:#e8dcc0;color:#1f2a3a}.uk h1{color:#1f3a5f;letter-spacing:6px}.uk h1::after{content:"印";display:inline-block;margin-left:12px;font-size:18px;background:#d8442f;color:#f1e6cc;padding:4px 6px;vertical-align:middle;letter-spacing:0}.uk .kw span{background:#1f3a5f;color:#f1e6cc;border-radius:0;letter-spacing:2px}
.uk .sw i{border:1.5px solid #1f2a3a}
.uk .cell,.uk .panel,.uk .card,.uk .tile{background:#f7eed8;border:1.5px solid #1f2a3a;outline:1px solid #1f2a3a;outline-offset:3px;border-radius:0;margin:3px}
.uk .btn{background:#d8442f;color:#f1e6cc;border:1.5px solid #1f2a3a;outline:1px solid #d8442f;outline-offset:2px;border-radius:0;letter-spacing:4px;margin:3px}.uk .btn.s{background:#1f3a5f;outline-color:#1f3a5f}.uk .btn.d{background:#f1e6cc;color:#d8442f;outline-color:#1f2a3a}
.uk .chip{background:#e8b84a;border:1.2px solid #1f2a3a;border-radius:0}.uk .bar{background:#f7eed8;border:1.5px solid #1f2a3a;border-radius:0}.uk .bar i{background:repeating-linear-gradient(90deg,#1f3a5f 0 6px,#2d5a8a 6px 12px)}
.uk .phone{background:#1f2a3a;border-radius:6px}.uk .screen{background:#e8dcc0;border-radius:2px}.uk .nav{background:#1f3a5f;color:#f1e6cc}.uk .coinbadge{background:#f7eed8;border:1.5px solid #1f2a3a;border-radius:0}.uk .ph-banner .t{color:#1f2a3a}.uk .ph-banner .t b{background:#f1e6cc;padding:0 6px}.uk .ph-banner .t small{background:#f1e6cc;padding:0 6px;display:inline-block}
/* ───── 孔版 ───── */
.rs{background:#f7f1e0 radial-gradient(#ff4f9a22 1.2px,transparent 1.4px) 0 0/8px 8px;color:#2a2a8a}.rs h1{color:#ff4f9a;text-shadow:3px 2px 0 #3d5afe99;mix-blend-mode:multiply}.rs .kw span{background:#ffd23a;color:#2a2a8a;border:2px solid #3d5afe;border-radius:0;box-shadow:3px 3px 0 #ff4f9a}
.rs .sw i{box-shadow:3px 2px 0 #3d5afe66}
.rs .cell,.rs .panel,.rs .card,.rs .tile{background:#fffdf3;border:2px solid #3d5afe;box-shadow:5px 5px 0 #ff4f9a;border-radius:0}
.rs .btn{background:#ff4f9a;color:#f7f1e0;border:2px solid #3d5afe;box-shadow:4px 3px 0 #3d5afe;border-radius:0;mix-blend-mode:multiply;text-shadow:1px 1px 0 #3d5afe}.rs .btn.s{background:#3d5afe;border-color:#ff4f9a;box-shadow:4px 3px 0 #ff4f9a;text-shadow:1px 1px 0 #ff4f9a}.rs .btn.d{background:#ffd23a;color:#2a2a8a;border-color:#ff4f9a;box-shadow:4px 3px 0 #3d5afe;text-shadow:none}
.rs .chip{background:#00b89c;color:#f7f1e0;border:2px solid #3d5afe;border-radius:0}.rs .bar{background:#fffdf3;border:2px solid #3d5afe;border-radius:0;box-shadow:3px 3px 0 #ff4f9a}.rs .bar i{background:radial-gradient(#ff4f9a 1.8px,transparent 2px) 0 0/6px 6px,#ffb3d2}
.rs .phone{background:#3d5afe;border-radius:10px;box-shadow:8px 8px 0 #ff4f9a}.rs .screen{background:#f7f1e0 radial-gradient(#ff4f9a22 1.2px,transparent 1.4px) 0 0/8px 8px;border-radius:4px}.rs .nav{background:#fffdf3;border-top:2px solid #3d5afe}.rs .coinbadge{background:#fffdf3;border:2px solid #3d5afe;box-shadow:3px 3px 0 #ff4f9a;border-radius:0}.rs .ph-banner .t{color:#2a2a8a}
/* ───── 毛氈 ───── */
.ft{background:#ead8c2 repeating-linear-gradient(0deg,#0000 0 3px,#c9a88822 3px 4px),repeating-linear-gradient(90deg,#0000 0 3px,#c9a88822 3px 4px);color:#5a3a4a}.ft h1{color:#e8604f;text-shadow:2px 2px 0 #fff}.ft .kw span{background:#f28ab2;color:#fff;border-radius:18px;outline:1.5px dashed #ffffffcc;outline-offset:-4px}
.ft .sw i{border-radius:50%;outline:1.5px dashed #ffffffcc;outline-offset:-4px}
.ft .cell,.ft .panel,.ft .card,.ft .tile{background:#fdf0e0;border-radius:20px;outline:2px dashed #e0a88a;outline-offset:-7px;box-shadow:0 5px 10px #8a5a4a44}
.ft .btn{background:#f28ab2;color:#fff;border:0;border-radius:26px;outline:2px dashed #ffffffcc;outline-offset:-6px;box-shadow:0 5px 8px #b8456655}.ft .btn.s{background:#6a9ee0;box-shadow:0 5px 8px #3a6aa055}.ft .btn.d{background:#e8604f;box-shadow:0 5px 8px #a8301f55}
.ft .chip{background:#ffd36a;color:#6a4a10;border-radius:14px;outline:1.5px dashed #ffffffcc;outline-offset:-3px}.ft .bar{background:#e6cfb8;border-radius:14px;box-shadow:inset 0 2px 4px #8a5a4a55;overflow:hidden}.ft .bar i{background:#6fae6a;border-radius:14px;outline:1.5px dashed #ffffffcc;outline-offset:-4px}
.ft .phone{background:#c98f6a;border-radius:38px;outline:2.5px dashed #ffffffaa;outline-offset:-8px;box-shadow:0 8px 14px #8a5a4a55}.ft .screen{background:#ead8c2;border-radius:28px}.ft .nav{background:#fdf0e0;border-radius:24px 24px 0 0}.ft .coinbadge{background:#fdf0e0;border-radius:18px;outline:1.5px dashed #e0a88a;outline-offset:-3px}.ft .ph-banner .t b{color:#fff;text-shadow:1px 1px 3px #8a5a4a}.ft .ph-banner .t small{color:#fff;text-shadow:1px 1px 3px #8a5a4a}
`;

// ───── 組裝一張設計板 ─────
const navIcons = (st) => ["作業", "批改", "通知", "我的"].map((n, i) => `<div class="${i === 0 ? "on" : ""}"><svg viewBox="0 0 24 24" fill="${st.id === "nl" ? "none" : "currentColor"}" ${st.id === "nl" ? 'stroke="currentColor" stroke-width="1.8"' : ""}>${["<rect x='5' y='3' width='14' height='18' rx='2'/><path d='M8 8h8M8 12h8M8 16h5' stroke='#fff' stroke-width='1.6' fill='none'/>", "<path d='M4 13l5 5L20 6' stroke='currentColor' stroke-width='3' fill='none' stroke-linecap='round'/>", "<path d='M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 19a2 2 0 0 0 4 0z'/>", "<circle cx='12' cy='8' r='4'/><path d='M4 21a8 8 0 0 1 16 0z'/>"][i]}</svg>${n}</div>`).join("");

function board(st) {
  const el = (n) => renderEl(n, st);
  const cells = ORDER.map((n) => `<div class="cell"><div class="ic">${el(n)}</div><b>${n}</b></div>`).join("");
  const tiles = [["第一堂", ["發芽", "花苞", "開花"]], ["第二堂", ["種子", "枯萎"]], ["第三堂", ["結果", "結果", "開花"]]]
    .map(([t, cs]) => `<div class="tile"><div class="crp">${cs.map((c) => `<span style="width:${cs.length > 2 ? 24 : 34}px;height:34px;display:block">${el(c)}</span>`).join("")}</div>${t}</div>`).join("");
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
