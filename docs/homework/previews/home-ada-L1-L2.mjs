import { writeFileSync } from 'node:fs';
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


const CR = {
    id: "cr", name: "蠟筆塗鴉", tag: "童趣・手塗・活潑", note: "像小朋友用蠟筆畫在作業簿上：顏色塗得有點不均勻、有白色小縫隙、線條歪歪的，背景是橫線筆記本。最親切、最不嚴肅，學員會覺得「交作業像畫畫」。",
    kw: ["蠟筆紋理", "歪歪粗線", "筆記本橫線", "原色系"],
    pal: { leaf: "#3fae4a", stem: "#2a8a38", petal: "#ff6f91", center: "#ffd23f", soil: "#9c6a3c", seed: "#e0a43a", fruit: "#f0453a", gold: "#ffc928", gold2: "#e69a00", wood: "#d9964a", woodD: "#a8662a", paper: "#fff9e0", red: "#f0453a", blue: "#3d8bf2", ink: "#4a3a5a", pet: "#ffd23f", white: "#ffffff" },
    swatch: ["#fff9e0", "#3fae4a", "#ff6f91", "#ffd23f", "#3d8bf2", "#4a3a5a"],
    shape: (tag, geo, role, P) => `<${tag} ${geo} fill="${P[role]}" stroke="${dark(P[role], 0.38)}" stroke-width="2.1" stroke-linejoin="round"/>`,
    line: (d, c, w) => `<path d="${d}" fill="none" stroke="${c}" stroke-width="${w + 0.4}" stroke-linecap="round"/>`,
    ring: (cx, cy, r, c, w) => `<circle cx="${cx}" cy="${cy}" r="${r}" fill="none" stroke="${c}" stroke-width="${w}"/>`,
    filterAttr: "crayon",
  };
const INK = "#4a3a5a";
const defs = `<svg width="0" height="0" style="position:absolute"><defs>
<filter id="crayon" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".07" numOctaves="2" seed="7" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="3.2" result="d"/><feTurbulence type="fractalNoise" baseFrequency="1.2" numOctaves="1" seed="2" result="g"/><feColorMatrix in="g" type="matrix" values="0 0 0 0 0  0 0 0 0 0  0 0 0 0 0  0 -2.2 0 0 2.15" result="m"/><feComposite in="d" in2="m" operator="in"/></filter>
<filter id="wob" x="-10%" y="-10%" width="120%" height="120%"><feTurbulence type="fractalNoise" baseFrequency=".035" numOctaves="2" seed="3" result="n"/><feDisplacementMap in="SourceGraphic" in2="n" scale="4"/></filter>
</defs></svg>`;
const el = (n, s) => `<div style="width:${s}px;height:${s}px;display:block">${renderEl(n, CR)}</div>`;
const star = (c, s = 14) => `<svg viewBox="0 0 24 24" width="${s}" height="${s}"><path d="M12 1.5l2.7 7.3 7.6.4-6 4.7 2.1 7.4L12 17.3 5.6 21.3l2.1-7.4-6-4.7 7.6-.4z" fill="${c}" stroke="${INK}" stroke-width="1.7" stroke-linejoin="round"/></svg>`;
const stars = (n, s = 14) => [0, 1, 2].map((i) => star(i < n ? "#ffc928" : "#e8e2d0", s)).join("");
const LESSONS = [
  { t: "第一堂", crops: ["種子", "種子", "種子", "花苞"], st: 1, now: true },
  { t: "第二堂", crops: ["結果", "種子"], st: 1 },
  { t: "第三堂", crops: ["種子", "種子", "結果", "種子", "種子"], st: 1 },
  { t: "第四堂", crops: ["花苞"], st: 3 },
  { t: "第五堂", crops: ["種子", "種子", "種子", "種子"], st: 0 },
  { t: "第六堂", crops: ["結果"], st: 3, done: true },
];
const cropRow = (cs, s = 30) => `<div style="display:flex;flex-wrap:wrap;justify-content:center;width:${s * 3}px">${cs.slice(0, 6).map((c) => `<span style="width:${s}px;height:${s}px;display:block">${renderEl(c, CR)}</span>`).join("")}</div>`;

// ───── 共用：HUD、底部選單、底部任務卡 ─────
const hud = (extra = "") => `<div class="hud">
  <div class="av"><div class="avc">${el("小雞", 40)}</div><div class="lv"><b>Lv7</b><i><u style="width:60%"></u></i></div></div>
  <div class="pill"><span style="width:22px;height:22px;display:block">${renderEl("金幣", CR)}</span>66</div>
  <div class="pill sm">美力之星 第二屆</div>
  ${extra}
</div>`;
const nav = `<div class="nav"><div class="on"><svg viewBox="0 0 24 24" width="24" height="24"><rect x="5" y="3" width="14" height="18" rx="2" fill="currentColor"/><path d="M8 8h8M8 12h8M8 16h5" stroke="#ffd23f" stroke-width="1.6" fill="none"/></svg>作業</div><div><svg viewBox="0 0 24 24" width="24" height="24"><path d="M12 3a6 6 0 0 0-6 6v4l-2 3h16l-2-3V9a6 6 0 0 0-6-6zM10 19a2 2 0 0 0 4 0z" fill="currentColor"/></svg>通知<em>2</em></div><div><svg viewBox="0 0 24 24" width="24" height="24"><circle cx="12" cy="8" r="4" fill="currentColor"/><path d="M4 21a8 8 0 0 1 16 0z" fill="currentColor"/></svg>我的</div></div>`;
const task = (name, state, pts) => `<div class="tk"><span style="width:28px;height:28px;display:block">${renderEl(state, CR)}</span><b>${name}</b><i>${pts}</i></div>`;
const sheet = (top, collapsed = false) => `<div class="sheet"><div class="grab"></div><div class="sh">第一堂・剩 12 天 <span>本堂 <b>0</b> 分</span></div>
${collapsed ? "" : task("肌膚諮詢單", "發芽", "草稿") + task("保養", "種子", "未繳") + task("修眉", "種子", "未繳")}
<button class="cta">開始作業</button></div>`;

const CSS = `*{box-sizing:border-box;margin:0}body{width:390px;height:844px;font-family:"Noto Sans CJK TC","Noto Sans TC",sans-serif;color:${INK};overflow:hidden}
.screen{position:relative;width:390px;height:844px;overflow:hidden;background:#cfe9ff}
.bg{position:absolute;left:0;top:0;width:390px;height:844px}
.hud{position:absolute;left:10px;right:10px;top:12px;display:flex;gap:8px;align-items:center;z-index:5}
.av{display:flex;align-items:center;gap:6px;background:#fffdf0;border:3px solid ${INK};border-radius:30px 14px 26px 12px;padding:3px 10px 3px 4px;box-shadow:3px 3px 0 #4a3a5a44}
.avc{width:40px;height:40px;background:#ffe27a;border:2.5px solid ${INK};border-radius:50%;overflow:hidden}
.lv b{font-size:13px;display:block;line-height:1}.lv i{display:block;width:54px;height:8px;border:2px solid ${INK};border-radius:5px;background:#fff;margin-top:3px;overflow:hidden}.lv u{display:block;height:100%;background:#ffb347}
.pill{display:flex;align-items:center;gap:5px;background:#fffdf0;border:3px solid ${INK};border-radius:20px 10px 18px 10px;padding:4px 12px 4px 6px;font-weight:900;font-size:17px;box-shadow:3px 3px 0 #4a3a5a44}.pill.sm{font-size:12px;padding:6px 10px;flex:1;justify-content:center;background:#fff2b8}
.nav{position:absolute;left:0;right:0;bottom:0;height:74px;background:${INK};display:flex;justify-content:space-around;align-items:center;color:#fff;font-size:12px;font-weight:800;z-index:8}.nav div{position:relative;text-align:center;padding:6px 22px;border-radius:22px}.nav div.on{background:#ffd23f;color:${INK}}.nav svg{display:block;margin:0 auto 2px}.nav em{position:absolute;right:12px;top:0;background:#e53935;color:#fff;border-radius:10px;font-size:10px;padding:1px 6px;font-style:normal}
.sheet{position:absolute;left:8px;right:8px;bottom:74px;background:#fffdf0;border:3px solid ${INK};border-radius:26px 12px 0 0;padding:6px 12px 10px;z-index:6;box-shadow:0 -4px 0 #4a3a5a22}.grab{width:46px;height:6px;border-radius:3px;background:#c9bfd6;margin:0 auto 6px}.sh{font-weight:900;font-size:15px;display:flex;justify-content:space-between;margin-bottom:4px}.sh span{font-size:12px}.sh b{color:#2a8a38;font-size:16px}
.tk{display:flex;align-items:center;gap:8px;border-bottom:2px dashed #d9cfe6;padding:5px 0;font-size:14px}.tk b{flex:1}.tk i{font-style:normal;font-size:11px;background:#ffe0a8;border:2px solid ${INK};border-radius:8px;padding:1px 8px;font-weight:800}
.cta{display:block;width:100%;margin-top:8px;padding:11px;font-size:17px;font-weight:900;font-family:inherit;color:#fff;background:#ff6f91;border:3.5px solid #b8345a;border-radius:24px 10px 22px 10px;box-shadow:3px 4px 0 #b8345a55;text-shadow:2px 2px 0 #b8345a}
.plot{position:absolute;text-align:center}.plot .lab{display:inline-block;background:#fffdf0;border:2.5px solid ${INK};border-radius:12px 6px 12px 6px;padding:1px 10px;font-weight:900;font-size:13px;margin-top:2px}.plot .stars{display:flex;justify-content:center;gap:1px;margin-top:1px}
.fab{position:absolute;width:52px;height:52px;border:3px solid ${INK};border-radius:50%;background:#fff2b8;display:flex;align-items:center;justify-content:center;box-shadow:3px 3px 0 #4a3a5a44;z-index:5}.fab small{position:absolute;bottom:-17px;font-size:11px;font-weight:900;background:#fffdf0;border:2px solid ${INK};border-radius:8px;padding:0 5px;white-space:nowrap}
.tag{position:absolute;background:#fffdf0;border:3px solid ${INK};border-radius:18px 8px 16px 8px;padding:3px 12px;font-weight:900;font-size:14px;z-index:4}
.note{position:absolute;left:0;right:0;bottom:2px;text-align:center;font-size:10px;color:#fff;opacity:.0}`;

// ───── 場景素材（SVG，整個場景套蠟筆濾鏡）─────
const P = (d, fill, sw = 3) => `<path d="${d}" fill="${fill}" stroke="${INK}" stroke-width="${sw}" stroke-linejoin="round" stroke-linecap="round"/>`;
const C = (x, y, r, fill, sw = 3) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const E = (x, y, rx, ry, fill, sw = 3) => `<ellipse cx="${x}" cy="${y}" rx="${rx}" ry="${ry}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const R = (x, y, w, h, fill, rx = 3, sw = 3) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}" fill="${fill}" stroke="${INK}" stroke-width="${sw}"/>`;
const cloud = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${P("M0 22 q-10-2-8-12 q2-9 12-6 q3-12 16-10 q12 1 14 10 q13-3 16 8 q2 10-9 10z", "#fff", 2.6)}</g>`;
const tree = (x, y, s = 1, c = "#47b350") => `<g transform="translate(${x} ${y}) scale(${s})">${R(-6, 0, 12, 38, "#d9964a", 3)}${E(0, -8, 30, 28, c)}${E(-14, 2, 16, 14, "#6fd070", 2.5)}${C(-10, -14, 4, "#ff6f91", 2)}${C(12, -2, 4, "#ff6f91", 2)}</g>`;
const fence = (x, y, n, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${Array.from({ length: n }, (_, i) => R(i * 26, 0, 10, 30, "#f0c27a", 2, 2.6)).join("")}${R(-4, 7, n * 26 + 2, 6, "#e2a95a", 2, 2.6)}${R(-4, 19, n * 26 + 2, 6, "#e2a95a", 2, 2.6)}</g>`;
const house = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(0, 28, 70, 50, "#fff6e0", 4)}${P("M-8 32 L35 -2 L78 32z", "#ff6f91", 3)}${R(26, 46, 18, 32, "#d9964a", 3)}${R(8, 40, 14, 14, "#bfe3ff", 2)}${R(48, 40, 14, 14, "#bfe3ff", 2)}${R(52, 4, 10, 18, "#d9964a", 2)}</g>`;
const barn = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${P("M0 70 V24 L34 0 L68 24 V70z", "#e8604f", 3)}${R(20, 38, 28, 32, "#fff6e0", 2)}${P("M20 38 L48 70 M48 38 L20 70", "none", 2.4)}</g>`;
const windmill = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${P("M-16 80 L-8 26 H8 L16 80z", "#fff6e0", 3)}${P("M-10 26 L0 12 L10 26z", "#ff6f91", 3)}${P("M0 20 L-30 -8 M0 20 L30 -8 M0 20 L-8 -34 M0 20 L8 48", "none", 4)}${C(0, 20, 5, "#ffd23f", 2.5)}</g>`;
const mailbox = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-3, 22, 6, 28, "#a8662a", 2)}${P("M-16 22 V8 Q-16 -4 0 -4 Q16 -4 16 8 V22z", "#3d8bf2", 3)}${R(16, -2, 3, 18, "#a8662a", 1.5)}${R(18, -2, 12, 8, "#f0453a", 2, 2.4)}</g>`;
const sign = (x, y, text, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-3, 14, 6, 34, "#a8662a", 2)}${R(-34, -6, 68, 26, "#f0c27a", 4)}</g>`;
const bush = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 0, 22, 14, "#3fae4a")}${E(-14, 4, 12, 9, "#6fd070", 2.4)}${C(-6, -4, 3, "#ff6f91", 1.8)}${C(10, 0, 3, "#ffd23f", 1.8)}</g>`;
const flowerDeco = (x, y, c = "#ff6f91") => `<g transform="translate(${x} ${y})">${R(-1, 0, 2.4, 16, "#2a8a38", 1, 1.6)}${Array.from({ length: 5 }, (_, i) => C(Math.cos(i * 1.2566 - 1.57) * 5, Math.sin(i * 1.2566 - 1.57) * 5 - 3, 3.6, c, 2)).join("")}${C(0, -3, 2.6, "#ffd23f", 1.6)}</g>`;
const sun = (x, y) => `<g>${Array.from({ length: 10 }, (_, i) => { const a = (i / 10) * 6.28; return `<path d="M${x + Math.cos(a) * 30} ${y + Math.sin(a) * 30}L${x + Math.cos(a) * 40} ${y + Math.sin(a) * 40}" stroke="#e69a00" stroke-width="3.4" stroke-linecap="round"/>`; }).join("")}${C(x, y, 24, "#ffd23f")}</g>`;
const svg = (inner) => `<svg class="bg" viewBox="0 0 390 844" preserveAspectRatio="none"><g filter="url(#wob)">${inner}</g></svg>`;
const page = (inner, name) => `<!doctype html><meta charset="utf-8"><title>${name}</title><style>${CSS}</style><body>${defs}<div class="screen">${inner}</div></body>`;
const out = (n, h) => writeFileSync(`${OUT}/${n}.html`, h);
const ph = (x, y, st, w = 90) => `<div class="plot" style="left:${x - w / 2}px;top:${y}px;width:${w}px">`;


// ───── 凡爾賽風格素材（蠟筆線條、華麗配色）─────
const GOLD = "#e8b23a", GOLD_D = "#b8841a", STONE = "#f4e9d4", STONE_D = "#d9c7a6", SLATE = "#6a7fb8", SLATE_D = "#4d6199", HEDGE = "#2f8f4a", HEDGE_L = "#58bf5c", WATER = "#8fd6ff";
const gl = (d, w = 2.4) => `<path d="${d}" fill="none" stroke="${GOLD}" stroke-width="${w}" stroke-linecap="round"/>`;
const palace = (x, y, s = 1) => {
  let g = `<g transform="translate(${x} ${y}) scale(${s})">`;
  // 兩翼
  g += R(-10, 44, 320, 58, STONE, 3);
  g += P("M-14 46 L8 18 H92 L112 46z", SLATE) + P("M188 46 L208 18 H292 L314 46z", SLATE);
  [20, 46, 72].forEach((dx) => { g += R(dx, 6 + 20, 16, 14, "#fff6e0", 2, 2.4) + P(`M${dx - 1} 46 q9 -18 18 0`, GOLD, 0) ; });
  [220, 246, 272].forEach((dx) => { g += R(dx, 26, 16, 14, "#fff6e0", 2, 2.4); });
  // 窗戶（拱形）
  for (let i = 0; i < 18; i++) { const wx = -2 + i * 17.5; if (wx > 100 && wx < 200) continue; g += R(wx, 58, 10, 30, "#9fd0f5", 5, 2.2) + `<path d="M${wx + 5} 58 V88" stroke="${INK}" stroke-width="1.4"/>`; }
  // 中央主樓
  g += R(100, 18, 100, 84, STONE, 3.2);
  [0, 1, 2, 3, 4, 5].forEach((i) => { g += R(108 + i * 15.5, 34, 7, 62, "#fffaf0", 2, 2.2); });
  g += R(104, 30, 92, 5, STONE_D, 1, 2.2) + R(104, 94, 92, 8, STONE_D, 1, 2.2);
  g += P("M96 20 L150 -16 L204 20z", STONE, 3.2) + C(150, 2, 9, GOLD, 2.6) + gl("M150 -6 V10 M142 2 H158", 2);
  // 屋頂金色欄杆與雕像
  g += R(-10, 40, 320, 6, STONE_D, 1, 2.4) + Array.from({ length: 28 }, (_, i) => `<path d="M${-4 + i * 11.5} 40 v6" stroke="${INK}" stroke-width="1.6"/>`).join("");
  [60, 150, 240].forEach((px) => { g += E(px, -26, 5, 7, GOLD, 2) + R(px - 4, -20, 8, 7, GOLD_D, 1, 1.8); });
  // 大門
  g += R(138, 66, 24, 36, "#c58a3a", 10, 2.6) + gl("M150 66 V102 M138 84 H162", 1.8);
  g += `<path d="M-20 102 H320" stroke="${INK}" stroke-width="3"/></g>`;
  return g;
};
const fountain = (cx, cy, s = 1, jets = true) => {
  let g = `<g transform="translate(${cx} ${cy}) scale(${s})">`;
  g += E(0, 26, 100, 34, STONE_D, 3.2) + E(0, 22, 90, 27, WATER, 2.6) + E(0, 22, 74, 20, "#bfe8ff", 2) + gl("M-70 22 q70 -30 140 0", 1.6);
  g += P("M-46 8 Q-46 30 0 30 Q46 30 46 8z", STONE, 3) + E(0, 8, 46, 12, WATER, 2.6);
  g += R(-8, -6, 16, 18, STONE_D, 2, 2.6);
  g += P("M-30 -6 Q-30 10 0 10 Q30 10 30 -6z", STONE, 3) + E(0, -6, 30, 8, WATER, 2.4);
  g += R(-6, -28, 12, 24, STONE_D, 2, 2.6);
  g += E(0, -34, 16, 6, GOLD, 2.6) + P("M-9 -36 Q0 -62 9 -36z", GOLD, 2.6) + C(0, -62, 6, GOLD, 2.4);
  if (jets) {
    g += `<g stroke="#e6f6ff" stroke-width="3.4" fill="none" stroke-linecap="round"><path d="M0 -62 V-92 M0 -62 q-20 -38 -42 -6 M0 -62 q20 -38 42 -6 M-26 -4 q-22 -36 -52 -8 M26 -4 q22 -36 52 -8 M-30 8 q-34 -26 -62 8 M30 8 q34 -26 62 8"/></g>`;
    g += `<g stroke="${INK}" stroke-width="1.2" fill="none" opacity=".55"><path d="M0 -62 V-92 M0 -62 q-20 -38 -42 -6 M0 -62 q20 -38 42 -6"/></g>`;
    g += [[-48, -70], [50, -68], [-80, -22], [82, -20], [-4, -98], [8, -100]].map(([x, y]) => C(x, y, 2.4, "#e6f6ff", 1.4)).join("");
  }
  return g + "</g>";
};
const topiary = (x, y, s = 1, kind = 0) => `<g transform="translate(${x} ${y}) scale(${s})">${P("M-10 36 L-8 18 H8 L10 36z", STONE, 2.6)}${R(-12, 34, 24, 6, STONE_D, 1, 2.4)}${kind ? E(0, 4, 13, 16, HEDGE_L, 2.8) : P("M-13 18 Q0 -26 13 18z", HEDGE_L, 2.8)}${C(0, kind ? -14 : -24, 3.6, GOLD, 2)}</g>`;
const statue = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-9, 20, 18, 16, STONE, 1.5, 2.6)}${R(-12, 34, 24, 5, STONE_D, 1, 2.4)}${P("M-6 20 Q-8 2 0 -2 Q8 2 6 20z", "#fffaf0", 2.6)}${C(0, -8, 5, "#fffaf0", 2.4)}${gl("M-5 -12 q5 -5 10 0", 2)}${P("M6 4 L16 -10", "none", 2.4)}</g>`;
const poplar = (x, y, s = 1, c = HEDGE) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-3, 40, 6, 18, "#a8662a", 1, 2.4)}${E(0, 8, 15, 42, c, 3)}${E(-5, 2, 6, 26, HEDGE_L, 0)}</g>`;
const hedge = (x, y, w, h) => `${R(x, y, w, h, HEDGE, Math.min(8, h / 2), 3)}${Array.from({ length: Math.floor(w / 14) }, (_, i) => C(x + 8 + i * 14, y + 4, 4, HEDGE_L, 0)).join("")}`;
const urn = (x, y, s = 1, bloom = "#ff6f91") => `<g transform="translate(${x} ${y}) scale(${s})">${P("M-12 6 Q-14 24 -6 30 H6 Q14 24 12 6z", STONE, 2.8)}${R(-9, 30, 18, 5, STONE_D, 1, 2.4)}${E(0, 6, 13, 4, STONE_D, 2.4)}${[[-9, -4], [0, -9], [9, -4], [-4, -2], [5, -2]].map(([a, b], i) => C(a, b, 5, i % 2 ? bloom : "#ffd23f", 2)).join("")}${C(0, -2, 6, "#3fae4a", 2.4)}</g>`;
const swan = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 6, 14, 7, "#fff", 2.4)}${P("M10 4 Q18 -6 12 -14 Q10 -18 14 -20", "none", 4)}${P("M10 4 Q18 -6 12 -14 Q10 -18 14 -20", "none", 2)}${C(15, -20, 3.4, "#fff", 2)}${P("M18 -20 L23 -19 L18 -17z", "#ff9a3d", 1.6)}</g>`;
const gate = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-8, 0, 18, 80, STONE, 2, 3)}${R(-12, -6, 26, 10, STONE_D, 2, 2.6)}${C(1, -16, 8, GOLD, 2.6)}${R(116, 0, 18, 80, STONE, 2, 3)}${R(112, -6, 26, 10, STONE_D, 2, 2.6)}${C(125, -16, 8, GOLD, 2.6)}${[0, 1, 2, 3, 4, 5, 6].map((i) => `<path d="M${18 + i * 14} 20 V80" stroke="${GOLD_D}" stroke-width="3.4"/><path d="M${18 + i * 14} 20 l-3 -8 l6 0z" fill="${GOLD}" stroke="${INK}" stroke-width="1.4"/>`).join("")}${gl("M10 24 q54 -24 106 0", 3)}${gl("M10 78 H116", 3)}</g>`;
const lamp = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-2, 10, 4, 36, GOLD_D, 1, 2)}${E(0, 6, 7, 8, "#fff3c0", 2.4)}${C(0, -3, 3, GOLD, 1.8)}</g>`;
// 花壇：外框籬笆＋內部刺繡花紋＋花（fill 越高花越多、越茂盛）
const bed = (x, y, w, h, fill, hue = "#ff6f91") => {
  let g = R(x, y, w, h, HEDGE, 10, 3.2) + R(x + 6, y + 6, w - 12, h - 12, fill < 0.15 ? "#a8692f" : "#58bf5c", 7, 2.2);
  g += `<path d="M${x + 12} ${y + h / 2} q${w / 4 - 6} ${-h / 3} ${w / 2 - 12} 0 t${w / 2 - 12} 0" fill="none" stroke="${HEDGE}" stroke-width="2.6" stroke-linecap="round"/>`;
  g += `<path d="M${x + w / 2} ${y + 10} q${-w / 6} ${h / 4} 0 ${h / 2 - 10} q${w / 6} ${h / 4} 0 ${h / 2 - 10}" fill="none" stroke="${HEDGE}" stroke-width="2.2" stroke-linecap="round" opacity=".8"/>`;
  const n = Math.round(4 + fill * 22);
  const cols = [hue, "#ffd23f", "#fff", "#b07cff", "#ff9a3d"];
  for (let i = 0; i < n; i++) { const fx = x + 14 + ((i * 37) % Math.max(10, w - 28)); const fy = y + 12 + ((i * 53) % Math.max(10, h - 26)); g += C(fx, fy, 3.2 + (i % 3) * 0.8, cols[i % cols.length], 1.8); }
  if (fill > 0.6) g += C(x + w / 2, y + h / 2, 8, "#3fae4a", 2.6) + C(x + w / 2, y + h / 2 - 2, 4, GOLD, 2);
  return g;
};
const clouds = (a = 1) => cloud(30, 60, 1.1 * a) + cloud(290, 40, 0.9 * a) + cloud(170, 110, 0.7 * a);
const sky = `<defs><linearGradient id="sk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#8fc8ff"/><stop offset="1" stop-color="#e8f4ff"/></linearGradient></defs><rect width="390" height="844" fill="url(#sk)"/>`;
const lawn = (y) => `${P(`M-10 ${y} Q100 ${y - 24} 200 ${y - 6} T400 ${y - 14} V844 H-10z`, "#5fc060")}${P(`M-10 ${y + 70} Q120 ${y + 40} 240 ${y + 62} T400 ${y + 50} V844 H-10z`, "#7ad66e")}`;
const medal = (x, y, text, st, now, size = 52) => `<div class="plot" style="left:${x - size / 2 - 14}px;top:${y}px;width:${size + 28}px;z-index:4"><div class="lab" style="font-size:12px;padding:0 8px;${now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : "background:#fff2b8"}">${text}</div><div class="stars" style="margin-top:0">${stars(st, 12)}</div></div>`;
const fillOf = (st) => (st >= 3 ? 1 : st === 2 ? 0.7 : st === 1 ? 0.35 : 0.06);
const place = (inner) => inner;
const goldFrameCss = `.gold{border-color:${GOLD_D}!important}.hud .pill,.hud .av{background:#fff8e0}`;
const wrapPage = (h, n) => page(h + `<style>${goldFrameCss}</style>`, n);
const out2 = (n, h) => writeFileSync(`${OUT}/${n}.html`, h);

// ═════════ 遊戲感外框（參考截圖一：左右圖示欄、大標題、大按鈕、底部選單）═════════
const EXTRA_CSS = `
.ttl{position:absolute;left:0;right:0;top:76px;text-align:center;z-index:5;pointer-events:none}
.ttl h1{font-size:31px;font-weight:900;color:#fff;-webkit-text-stroke:8px ${INK};paint-order:stroke fill;letter-spacing:1px;line-height:1.1}
.ttl p{margin-top:3px;font-size:14px;font-weight:900;color:#fff7c2;-webkit-text-stroke:5px ${INK};paint-order:stroke fill}
.ib{position:absolute;width:60px;text-align:center;z-index:5}
.ib .bx{width:54px;height:54px;margin:0 auto;border:3px solid ${INK};border-radius:18px 10px 16px 10px;background:#fff2b8;display:flex;align-items:center;justify-content:center;box-shadow:3px 3px 0 #4a3a5a55;position:relative}
.ib .lb{font-size:12px;font-weight:900;color:#fff;-webkit-text-stroke:4px ${INK};paint-order:stroke fill;margin-top:3px;white-space:nowrap}
.bdg{position:absolute;top:-9px;right:-9px;width:21px;height:21px;border-radius:50%;background:#f0453a;border:2.5px solid #fff;color:#fff;font-size:13px;font-weight:900;line-height:16px;text-align:center}
.frow{position:absolute;left:50%;transform:translateX(-50%);top:644px;display:flex;gap:6px;z-index:6;background:#fffdf0e6;border:3px solid ${INK};border-radius:22px 10px 20px 10px;padding:4px 10px;align-items:center;font-weight:900;font-size:13px;white-space:nowrap;box-shadow:3px 3px 0 #4a3a5a44}
.frow i{font-style:normal;width:2px;height:18px;background:#d9cfe6}
.cta2{position:absolute;left:44px;right:44px;bottom:86px;height:64px;z-index:6;border:4px solid #b8345a;border-radius:28px 12px 26px 12px;background:linear-gradient(#ff8fae,#ff6f91);box-shadow:3px 5px 0 #b8345a77;text-align:center;color:#fff;font-weight:900}
.cta2 b{display:block;font-size:27px;line-height:34px;margin-top:3px;-webkit-text-stroke:5px #b8345a;paint-order:stroke fill;letter-spacing:3px}
.cta2 small{display:block;font-size:12px;line-height:14px;opacity:.95}
.lbl{position:absolute;text-align:center;z-index:4;pointer-events:none}
.lbl .n{display:inline-block;background:#fff2b8;border:2.5px solid ${INK};border-radius:12px 6px 12px 6px;padding:0 9px;font-weight:900;font-size:12px;box-shadow:2px 2px 0 #4a3a5a44}
.lbl .n.now{background:#ff6f91;color:#fff;border-color:#b8345a}
.lbl .s{display:flex;justify-content:center;gap:1px;margin-top:1px}
.bob{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-8px)}}
.prog{position:absolute;left:14px;right:14px;z-index:6}
`;
const hud2 = `<div class="hud">
  <div class="av"><div class="avc">${el("小雞", 40)}</div><div class="lv"><b>Lv7</b><i><u style="width:60%"></u></i></div></div>
  <div class="pill"><span style="width:22px;height:22px;display:block">${renderEl("金幣", CR)}</span>66</div>
  <div class="pill" style="flex:1;justify-content:center;gap:3px">${star("#ffc928", 17)}9／18</div>
</div>`;
const icBook = `<svg viewBox="0 0 48 48" width="36" height="36"><path d="M7 10 Q24 5 24 12 V41 Q24 35 7 39Z" fill="#ff6f91" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><path d="M41 10 Q24 5 24 12 V41 Q24 35 41 39Z" fill="#ffd23f" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/><circle cx="16" cy="22" r="4" fill="#fff" stroke="${INK}" stroke-width="2"/></svg>`;
const icPodium = `<svg viewBox="0 0 48 48" width="36" height="36"><rect x="4" y="26" width="13" height="16" fill="#3d8bf2" stroke="${INK}" stroke-width="2.6"/><rect x="17" y="16" width="14" height="26" fill="#ffd23f" stroke="${INK}" stroke-width="2.6"/><rect x="31" y="30" width="13" height="12" fill="#ff6f91" stroke="${INK}" stroke-width="2.6"/><path d="M24 4 l2.4 5 5.4.6-4 3.6 1.2 5.3L24 15.8 19 18.5l1.2-5.3-4-3.6 5.4-.6z" fill="#ffc928" stroke="${INK}" stroke-width="1.8" stroke-linejoin="round"/></svg>`;
const icFrame = `<svg viewBox="0 0 48 48" width="36" height="36"><rect x="5" y="8" width="38" height="32" rx="3" fill="#fff9e0" stroke="${INK}" stroke-width="2.8"/><path d="M8 36 L19 22 L27 31 L33 25 L41 36Z" fill="#58bf5c" stroke="${INK}" stroke-width="2.2" stroke-linejoin="round"/><circle cx="32" cy="16" r="4" fill="#ffd23f" stroke="${INK}" stroke-width="2"/></svg>`;
const ib = (x, y, icon, label, badge) => `<div class="ib" style="left:${x}px;top:${y}px"><div class="bx">${icon}${badge ? `<div class="bdg">!</div>` : ""}</div><div class="lb">${label}</div></div>`;
const iconL = (y0 = 150) => ib(6, y0, el("獎盃", 38), "農場中心") + ib(6, y0 + 82, icBook, "圖鑑", 1) + ib(6, y0 + 164, el("禮物", 38), "任務", 1);
const iconR = (y0 = 150) => ib(324, y0, icPodium, "排行榜") + ib(324, y0 + 82, icFrame, "展覽館") + ib(324, y0 + 164, el("信箱", 38), "老師回覆", 1);
const title = (t = "美力之星 第二屆", s = "花園 Lv7・繁花似錦") => `<div class="ttl"><h1>${t}</h1><p>${s}</p></div>`;
const frow = `<div class="frow"><span>第一堂</span><i></i><span>剩 12 天</span><i></i><span>本堂 <b style="color:#2a8a38;font-size:16px">0</b> 分</span><i></i><span style="display:flex">${stars(1, 15)}</span></div>`;
const cta2 = `<div class="cta2"><b>開始作業</b><small>第一堂・肌膚諮詢單</small></div>`;
const chrome = (opt = {}) => hud2 + title(opt.t, opt.s) + (opt.noIcons ? "" : iconL(opt.iy ?? 150) + iconR(opt.iy ?? 150)) + frow + cta2 + nav;
const gpage = (h, n) => page(h + `<style>${goldFrameCss}${EXTRA_CSS}</style>`, n);
const lbl = (cx, y, l, now) => `<div class="lbl" style="left:${cx - 40}px;top:${y}px;width:80px"><div class="n${now ? " now" : ""}">${l.t}</div><div class="s">${stars(l.st, 12)}</div></div>`;
const tapHint = (cx, y) => `<div class="bob" style="position:absolute;left:${cx - 12}px;top:${y}px;z-index:6;font-size:24px;filter:drop-shadow(0 2px 0 #4a3a5a)">👇</div>`;


// ═════════ 新素材：地球雕塑（不鏽鋼格柵球＋美洲大陸板）、交誼廳、石牆花壇、磚地 ═════════
const STEEL = "#c3ced9", STEEL_D = "#7d8ea0", STEEL_L = "#f4f8fc";
const globe = (cx, cy, R, tilt = 13) => {
  const t = (tilt * Math.PI) / 180;
  const pr = (phi, lam) => { const p = (phi * Math.PI) / 180, l = (lam * Math.PI) / 180; return [cx + R * Math.cos(p) * Math.sin(l), cy - R * Math.sin(p) * Math.cos(t) + R * Math.cos(p) * Math.cos(l) * Math.sin(t), R * (Math.cos(p) * Math.cos(l) * Math.cos(t) + Math.sin(p) * Math.sin(t))]; };
  const line = (pts, front) => { // 依深度切成 前／後 兩段
    let segs = [], cur = [], curF = null;
    pts.forEach((p) => { const f = p[2] >= 0; if (curF === null || f === curF) { cur.push(p); curF = f; } else { cur.push(p); segs.push([cur, curF]); cur = [p]; curF = f; } });
    if (cur.length) segs.push([cur, curF]);
    return segs.filter(([, f]) => f === front).map(([s]) => "M" + s.map((p) => p[0].toFixed(1) + " " + p[1].toFixed(1)).join(" L")).join(" ");
  };
  const lats = [], lons = [];
  for (let phi = -75; phi <= 75; phi += 15) { const pts = []; for (let l = -180; l <= 180; l += 6) pts.push(pr(phi, l)); lats.push(pts); }
  for (let lam = -180; lam < 180; lam += 15) { const pts = []; for (let p = -90; p <= 90; p += 6) pts.push(pr(p, lam)); lons.push(pts); }
  let g = "";
  // 後半（透過格柵看到的內側）
  [...lats, ...lons].forEach((pts) => { const d = line(pts, false); if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="3.6" stroke-linecap="round" opacity=".28"/><path d="${d}" fill="none" stroke="#9fb0c2" stroke-width="2" stroke-linecap="round" opacity=".55"/>`; });
  // 中軸鐵桿
  g += `<path d="M${cx} ${cy - R * 1.08} V${cy + R * 1.08}" stroke="${INK}" stroke-width="7" stroke-linecap="round"/><path d="M${cx} ${cy - R * 1.08} V${cy + R * 1.08}" stroke="${STEEL}" stroke-width="3.6" stroke-linecap="round"/>`;
  // 前半格柵（粗外框＋亮面）
  [...lats, ...lons].forEach((pts) => { const d = line(pts, true); if (d) g += `<path d="${d}" fill="none" stroke="${INK}" stroke-width="5.2" stroke-linecap="round"/>`; });
  [...lats, ...lons].forEach((pts) => { const d = line(pts, true); if (d) g += `<path d="${d}" fill="none" stroke="${STEEL}" stroke-width="3" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="1" stroke-linecap="round" opacity=".9" transform="translate(-.8 -.8)"/>`; });
  g += `<circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${INK}" stroke-width="4.2"/><circle cx="${cx}" cy="${cy}" r="${R}" fill="none" stroke="${STEEL}" stroke-width="2.2"/>`;
  // 美洲大陸板（北美在右上、南美在左下，和照片一樣）
  const plate = (pts, id) => { const d = "M" + pts.map(([x, y]) => `${(cx + x * R).toFixed(1)} ${(cy + y * R).toFixed(1)}`).join(" L") + "z"; return `<path d="${d}" fill="url(#plate)" stroke="${INK}" stroke-width="3.4" stroke-linejoin="round"/><path d="${d}" fill="none" stroke="${STEEL_L}" stroke-width="1.6" stroke-linejoin="round" opacity=".7" transform="translate(-1.6 -1.6)"/>`; };
  g += plate([[-0.02, -0.72], [0.18, -0.86], [0.5, -0.8], [0.7, -0.58], [0.82, -0.3], [0.8, 0.0], [0.7, 0.22], [0.58, 0.34], [0.5, 0.18], [0.4, 0.02], [0.28, -0.1], [0.12, -0.14], [0.02, -0.3], [-0.06, -0.5]]);
  g += plate([[-0.84, -0.04], [-0.62, -0.14], [-0.34, -0.06], [-0.14, 0.12], [-0.12, 0.3], [-0.24, 0.52], [-0.34, 0.76], [-0.44, 0.7], [-0.52, 0.5], [-0.66, 0.28], [-0.8, 0.12]]);
  g += plate([[-0.3, -0.66], [-0.14, -0.78], [-0.02, -0.72], [-0.06, -0.58], [-0.2, -0.54]]);
  return g;
};
const globeDefs = `<defs><linearGradient id="plate" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#e8eef5"/><stop offset=".45" stop-color="#9fb0c2"/><stop offset="1" stop-color="#6d7f93"/></linearGradient>
<pattern id="brkR" width="16" height="9" patternUnits="userSpaceOnUse"><rect width="16" height="9" fill="#c25a40"/><path d="M0 0H16M0 4.5H16M4 0V4.5M12 4.5V9" stroke="#8f3b2c" stroke-width="1.1"/></pattern>
<pattern id="brkO" width="16" height="9" patternUnits="userSpaceOnUse"><rect width="16" height="9" fill="#dc8f52"/><path d="M0 0H16M0 4.5H16M4 0V4.5M12 4.5V9" stroke="#a8602d" stroke-width="1.1"/></pattern>
<pattern id="rub" width="22" height="12" patternUnits="userSpaceOnUse"><rect width="22" height="12" fill="#e4d2ae"/><path d="M0 6H22M5 0V6M15 6V12M11 0V6" stroke="#b9a07a" stroke-width="1.3"/></pattern></defs>`;
// 交誼廳（農場中心）：低矮橫向現代建築，深色出簷屋頂、玻璃帷幕、石砌柱
const hall = (x, y, w, s = 1) => {
  const piers = Math.max(3, Math.round(w / 52)); let g = `<g transform="translate(${x} ${y}) scale(${s})">`;
  g += R(-6, 0, w + 12, 12, "#4a3a44", 3) + R(0, 12, w, 10, "#6b5560", 3);
  g += R(0, 22, w, 50, "#5f93ad", 3.2);
  for (let i = 1; i < w / 13; i++) g += `<path d="M${i * 13} 22 V72" stroke="${INK}" stroke-width="1.5" opacity=".7"/>`;
  g += `<path d="M6 30 L${w * 0.3} 30 L${w * 0.24} 64 L6 64z" fill="#fff" opacity=".22"/><path d="M0 46 H${w}" stroke="${INK}" stroke-width="2" opacity=".6"/>`;
  for (let i = 0; i <= piers; i++) g += R((w - 16) * (i / piers), 20, 16, 56, "url(#rub)", 2, 3);
  g += R(w / 2 - 22, 36, 44, 40, "#2f4a5a", 4, 3) + `<path d="M${w / 2} 36 V76" stroke="#9fd0e6" stroke-width="2"/>`;
  g += R(w / 2 - 34, 24, 68, 9, GOLD, 3, 2.6) + R(-8, 72, w + 16, 8, STONE_D, 2, 3);
  return g + "</g>";
};
const bushR = (x, y, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${E(0, 0, 24, 17, c)}${E(-13, 5, 13, 10, "#6fd070", 2.4)}${E(12, 4, 11, 9, "#58bf5c", 2.4)}${C(-6, -5, 3, "#ff6f91", 1.8)}${C(9, -3, 3, "#ffd23f", 1.8)}</g>`;
const bigTree = (x, y, s = 1, c = "#3fae4a") => `<g transform="translate(${x} ${y}) scale(${s})">${R(-5, 14, 10, 34, "#8a5a34", 2, 2.8)}${E(0, -2, 30, 26, c)}${E(-16, 8, 16, 14, light(c, 0.25), 2.4)}${E(14, 4, 14, 12, dark(c, 0.12), 2.4)}</g>`;
const pillarLamp = (x, y, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})">${R(-12, 6, 24, 30, "url(#rub)", 2, 3)}${R(-15, 2, 30, 8, STONE, 2, 3)}${C(0, -8, 10, "#fffdf0", 3)}</g>`;
// 彩色小旗桿
const flagLine = (x0, y0, x1, y1, n, h0, h1) => { let g = ""; const cols = ["#f0453a", "#fff", "#3d8bf2", "#58bf5c", "#ffd23f", "#b07cff", "#ff9a3d"]; for (let i = 0; i < n; i++) { const k = i / (n - 1), x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, hh = h0 + (h1 - h0) * k, sc = hh / 100; g += `<path d="M${x} ${y} V${y - hh}" stroke="${INK}" stroke-width="${2.6 * sc + 1}" stroke-linecap="round"/>`; g += `<path d="M${x} ${y - hh} h${34 * sc} q${-4 * sc} ${10 * sc} 0 ${20 * sc} h${-34 * sc}z" fill="${cols[i % 7]}" stroke="${INK}" stroke-width="${1.8 * sc + 0.8}" stroke-linejoin="round"/>`; } return g; };

// ═════════ 作業資料：堂數可變（3～9 堂以上都會自動排）═════════
const STARS_CYCLE = [1, 1, 1, 3, 0, 3, 2, 0, 1, 2, 3, 0];
const mkLessons = (n) => Array.from({ length: n }, (_, i) => ({ t: `第${"一二三四五六七八九十十一十二"[i] ?? i + 1}堂`, n: i + 1, st: STARS_CYCLE[i % 12], now: i === 0 }));
const petal = ["#e8208c", "#ff6fb5", "#a45be0", "#fff", "#ffd23f"];
const labelN = (n) => (n <= 6 ? { f: 12, s: 12 } : n <= 8 ? { f: 11, s: 10 } : { f: 10, s: 9 });
const mkLbl = (cx, y, l, N) => { const z = labelN(N); const compact = N >= 10; return compact ? `<div class="lbl" style="left:${cx - 14}px;top:${y}px;width:28px"><div class="n${l.now ? " now" : ""}" style="padding:0 6px;font-size:${z.f}px">${l.n}</div><div class="s">${stars(l.st, 8)}</div></div>` : `<div class="lbl" style="left:${cx - 40}px;top:${y}px;width:80px"><div class="n${l.now ? " now" : ""}" style="font-size:${z.f}px;padding:0 ${N > 6 ? 6 : 9}px">${l.t}</div><div class="s">${stars(l.st, z.s)}</div></div>`; };
const leftIcons = () => ib(6, 150, icBook, "圖鑑", 1) + ib(6, 232, el("禮物", 38), "任務", 1) + ib(6, 314, el("信箱", 38), "老師回覆", 1);
const rightIcons = () => ib(324, 150, icPodium, "排行榜") + ib(324, 232, icFrame, "展覽館");
const chromeK = () => hud2 + title() + leftIcons() + rightIcons() + frow + cta2 + nav;
const signHall = (x, y) => `<div class="lbl" style="left:${x - 50}px;top:${y}px;width:100px;z-index:5"><div class="n" style="background:#ffd23f;font-size:14px;padding:1px 12px;border-width:3px">交誼廳</div></div>`;


// ═════════ 各國國旗（台灣國旗最大、最近）═════════
const sun12 = (cx, cy, R, r) => { let d = ""; for (let i = 0; i < 24; i++) { const a = (i / 24) * 6.2832 - 1.5708, rr = i % 2 ? r : R; d += (i ? "L" : "M") + (cx + Math.cos(a) * rr).toFixed(1) + " " + (cy + Math.sin(a) * rr).toFixed(1); } return d + "z"; };
const FLAGS = {
  TW: (w, h) => `<rect width="${w}" height="${h}" fill="#e8202a"/><rect width="${w / 2}" height="${h / 2}" fill="#1b3d9c"/><path d="${sun12(w / 4, h / 4, h * 0.2, h * 0.1)}" fill="#fff"/><circle cx="${w / 4}" cy="${h / 4}" r="${h * 0.098}" fill="#1b3d9c"/><circle cx="${w / 4}" cy="${h / 4}" r="${h * 0.077}" fill="#fff"/>`,
  US: (w, h) => Array.from({ length: 7 }, (_, i) => `<rect y="${(i * h) / 7}" width="${w}" height="${h / 7 + 0.3}" fill="${i % 2 ? "#fff" : "#e03a3a"}"/>`).join("") + `<rect width="${w * 0.45}" height="${(h * 4) / 7}" fill="#2a4a9c"/>` + Array.from({ length: 6 }, (_, i) => `<circle cx="${w * 0.07 + (i % 3) * w * 0.14}" cy="${h * 0.1 + Math.floor(i / 3) * h * 0.22}" r="${h * 0.04}" fill="#fff"/>`).join(""),
  JP: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * 0.3}" fill="#e8202a"/>`,
  TH: (w, h) => [["#e03a3a", 0, 1], ["#fff", 1, 1], ["#2a3a8c", 2, 2], ["#fff", 4, 1], ["#e03a3a", 5, 1]].map(([c, a, n]) => `<rect y="${(a * h) / 6}" width="${w}" height="${(n * h) / 6 + 0.3}" fill="${c}"/>`).join(""),
  FR: (w, h) => ["#2a4a9c", "#fff", "#e03a3a"].map((c, i) => `<rect x="${(i * w) / 3}" width="${w / 3 + 0.3}" height="${h}" fill="${c}"/>`).join(""),
  DE: (w, h) => ["#222", "#e03a3a", "#ffc928"].map((c, i) => `<rect y="${(i * h) / 3}" width="${w}" height="${h / 3 + 0.3}" fill="${c}"/>`).join(""),
  IT: (w, h) => ["#2fa04a", "#fff", "#e03a3a"].map((c, i) => `<rect x="${(i * w) / 3}" width="${w / 3 + 0.3}" height="${h}" fill="${c}"/>`).join(""),
  CA: (w, h) => `<rect width="${w}" height="${h}" fill="#fff"/><rect width="${w / 4}" height="${h}" fill="#e03a3a"/><rect x="${(w * 3) / 4}" width="${w / 4}" height="${h}" fill="#e03a3a"/><circle cx="${w / 2}" cy="${h / 2}" r="${h * 0.2}" fill="#e03a3a"/>`,
  VN: (w, h) => `<rect width="${w}" height="${h}" fill="#e03a3a"/><path d="${sun12(w / 2, h / 2, h * 0.3, h * 0.12).replace(/L/g, "L")}" fill="#ffd23f" opacity="0"/><path d="M${w / 2} ${h * 0.18} L${w * 0.57} ${h * 0.44} L${w * 0.8} ${h * 0.44} L${w * 0.61} ${h * 0.6} L${w * 0.68} ${h * 0.84} L${w / 2} ${h * 0.7} L${w * 0.32} ${h * 0.84} L${w * 0.39} ${h * 0.6} L${w * 0.2} ${h * 0.44} L${w * 0.43} ${h * 0.44}z" fill="#ffd23f"/>`,
  SG: (w, h) => `<rect width="${w}" height="${h / 2}" fill="#e03a3a"/><rect y="${h / 2}" width="${w}" height="${h / 2}" fill="#fff"/><circle cx="${w * 0.25}" cy="${h * 0.25}" r="${h * 0.16}" fill="#fff"/><circle cx="${w * 0.29}" cy="${h * 0.25}" r="${h * 0.14}" fill="#e03a3a"/>`,
  UK: (w, h) => `<rect width="${w}" height="${h}" fill="#2a3a8c"/><path d="M0 0L${w} ${h}M${w} 0L0 ${h}" stroke="#fff" stroke-width="${h * 0.22}"/><path d="M0 0L${w} ${h}M${w} 0L0 ${h}" stroke="#e03a3a" stroke-width="${h * 0.08}"/><rect x="${w * 0.4}" width="${w * 0.2}" height="${h}" fill="#fff"/><rect y="${h * 0.38}" width="${w}" height="${h * 0.24}" fill="#fff"/><rect x="${w * 0.44}" width="${w * 0.12}" height="${h}" fill="#e03a3a"/><rect y="${h * 0.43}" width="${w}" height="${h * 0.14}" fill="#e03a3a"/>`,
};
// 旗桿列：side=1 往右飄（左側旗列），-1 往左飄（右側旗列）；由近到遠，台灣國旗在最近那支、最大
const flagRow = (x0, y0, x1, y1, codes, side, hNear, hFar, wNear) => {
  let g = "", n = codes.length;
  for (let i = n - 1; i >= 0; i--) {
    const k = i / (n - 1), x = x0 + (x1 - x0) * k, y = y0 + (y1 - y0) * k, sc = 1 - k * 0.62, hh = hNear * (hFar / hNear) ** k, fw = wNear * sc, fh = fw * 0.66;
    g += R(x - 7 * sc, y - 2, 14 * sc, 6, "url(#rub)", 1.5, 2) + `<path d="M${x} ${y} V${y - hh}" stroke="${INK}" stroke-width="${3.2 * sc + 1.2}" stroke-linecap="round"/><path d="M${x} ${y} V${y - hh}" stroke="#d9dee6" stroke-width="${1.6 * sc + 0.6}" stroke-linecap="round"/>` + C(x, y - hh - 2, 2.6 * sc + 1, GOLD, 1.6);
    const fx = side > 0 ? x + 1 : x - 1 - fw, fy = y - hh + 3;
    // 旗面（微微飄動：用小波浪裁切外框）
    g += `<g transform="translate(${fx} ${fy})"><clipPath id="fc${x0}${i}"><path d="M0 0 Q${fw * 0.25} ${-fh * 0.08} ${fw * 0.5} 0 T${fw} 0 V${fh} Q${fw * 0.75} ${fh * 1.08} ${fw * 0.5} ${fh} T0 ${fh}z"/></clipPath><g clip-path="url(#fc${x0}${i})">${FLAGS[codes[i]](fw, fh)}</g><path d="M0 0 Q${fw * 0.25} ${-fh * 0.08} ${fw * 0.5} 0 T${fw} 0 V${fh} Q${fw * 0.75} ${fh * 1.08} ${fw * 0.5} ${fh} T0 ${fh}z" fill="none" stroke="${INK}" stroke-width="${1.8 * sc + 0.8}" stroke-linejoin="round"/></g>`;
  }
  return g;
};

// ═════════ 交誼廳（照影片：兩層玻璃帷幕、深色出簷屋頂、米色橫帶、石砌柱、入口雨遮）═════════
const hall2 = (x, y, w) => {
  let g = `<g transform="translate(${x} ${y})">`;
  g += R(-10, 0, w + 20, 15, "#3a2c36", 3) + R(-2, 15, w + 4, 6, "#7a6470", 2, 2.6) + `<path d="M-10 4 H${w + 10}" stroke="#6b5560" stroke-width="1.4"/>`;
  // 上層玻璃帶（深色框＋反光）
  g += R(0, 21, w, 38, "#4f7b92", 3.2);
  for (let i = 1; i < w / 11; i++) g += `<path d="M${i * 11} 21 V59" stroke="#2f4a5a" stroke-width="2"/>`;
  g += `<path d="M0 34 H${w} M0 47 H${w}" stroke="#2f4a5a" stroke-width="1.8"/>`;
  for (let i = 0; i < 4; i++) g += `<path d="M${14 + i * (w / 4)} 21 L${46 + i * (w / 4)} 21 L${30 + i * (w / 4)} 59 L${i * (w / 4) - 2} 59z" fill="#fff" opacity=".18"/>`;
  g += `<path d="M0 59H${w}" stroke="${INK}" stroke-width="3"/>`;
  // 米色混凝土橫帶＋遮陽出簷
  g += R(-6, 59, w + 12, 11, "#efe3c8", 3) + R(-6, 70, w + 12, 4, "#c9b894", 2, 2.4);
  // 下層：石柱＋玻璃門窗
  const piers = Math.round(w / 40);
  g += R(0, 74, w, 50, "#3d6b82", 3.2);
  for (let i = 0; i <= piers; i++) { const px = ((w - 14) * i) / piers; g += R(px, 74, 14, 50, "url(#rub)", 2, 3); }
  for (let i = 0; i < piers; i++) { const px = ((w - 14) * i) / piers + 14, pw = (w - 14) / piers - 14; if (Math.abs(px + pw / 2 - w / 2) < 36) continue; g += `<path d="M${px + pw / 2} 74 V124 M${px} 96 H${px + pw}" stroke="#2f4a5a" stroke-width="1.8"/><path d="M${px + 3} 78 l${pw * 0.4} 0 l-${pw * 0.3} 36 l-${pw * 0.2} 0z" fill="#fff" opacity=".16"/>`; }
  // 中央入口：凸出雨遮、玻璃雙門、柱子、台階、吊燈
  g += R(w / 2 - 50, 66, 100, 9, "#4a3a44", 3) + R(w / 2 - 46, 75, 6, 49, "url(#rub)", 2, 2.6) + R(w / 2 + 40, 75, 6, 49, "url(#rub)", 2, 2.6);
  g += R(w / 2 - 36, 80, 72, 44, "#2b4a5c", 3) + `<path d="M${w / 2} 80 V124 M${w / 2 - 36} 94 H${w / 2 + 36}" stroke="#9fd0e6" stroke-width="2"/><path d="M${w / 2 - 33} 83 l22 0 l-14 38 l-8 0z" fill="#fff" opacity=".2"/>`;
  g += C(w / 2 - 20, 74, 3, "#fff3c0", 1.6) + C(w / 2 + 20, 74, 3, "#fff3c0", 1.6);
  g += R(w / 2 - 54, 124, 108, 6, "#efe3c8", 2, 2.6) + R(w / 2 - 62, 130, 124, 6, "#e4d4b0", 2, 2.6);
  g += R(-10, 124, w + 20, 6, "#d9cfb6", 2, 2.6);
  return g + "</g>";
};
const CSS2 = `.cta2{bottom:16px!important}.frow{top:690px!important}.me{position:absolute;left:12px;top:64px;z-index:6;font-size:12px;font-weight:900;color:#fff;-webkit-text-stroke:4px ${INK};paint-order:stroke fill}.av{position:relative}.av:after{content:"";position:absolute;right:-2px;bottom:-2px}`;
const gpage2 = (h, n) => page(h + `<style>${goldFrameCss}${EXTRA_CSS}${CSS2}</style>`, n);
const rightOnly = ib(324, 150, el("信箱", 38), "老師回覆", 0).replace('<div class="bx">', '<div class="bx">').replace("</div><div class=\"lb\">", `<div class="bdg" style="width:24px;height:24px;line-height:19px">2</div></div><div class="lb">`);
const hud3 = hud2.replace('<div class="av">', '<div class="av" style="outline:3px dashed #ff6f91;outline-offset:2px">');
const chromeL = () => hud3 + `<div class="me">點頭像＝我的</div>` + title() + rightOnly + frow + cta2;

// ═════════ L1：空拍廣場（最終版面）═════════
const aerial2 = (N, name) => {
  const L = mkLessons(N); const cx = 195, cy = 516, rx = 136, ry = 98;
  let bg = `<rect width="390" height="844" fill="#a9d8ff"/>` + cloud(30, 60, 0.9) + cloud(290, 96, 0.8) + globeDefs;
  bg += `<rect x="0" y="236" width="390" height="50" fill="#58bf5c" stroke="${INK}" stroke-width="3"/>`;
  [[8, 236, 0.9, "#3fae4a"], [34, 246, 0.75, "#58bf5c"], [358, 226, 1.0, "#9b2f3f"], [338, 244, 0.8, "#3fae4a"]].forEach(([x, y, s, c]) => (bg += bigTree(x, y, s, c)));
  bg += hall2(52, 150, 276);
  bg += bushR(70, 292, 0.8) + bushR(122, 296, 0.7, "#2f8f4a") + bushR(268, 296, 0.7, "#2f8f4a") + bushR(320, 292, 0.8);
  bg += `<rect x="0" y="286" width="390" height="558" fill="#d9cdb6" stroke="${INK}" stroke-width="3"/>`;
  const rr = 250, ryy = 212, pcx = 195, pcy = 540;
  bg += E(pcx, pcy, rr, ryy, "url(#brkR)", 3.4);
  for (let k = 0; k < 16; k++) { const a0 = (k / 16) * 6.2832, a1 = ((k + 1) / 16) * 6.2832; if (k % 2) { const pt = (r, a) => `${pcx + Math.cos(a) * rr * r} ${pcy + Math.sin(a) * ryy * r}`; bg += `<path d="M${pt(0.5, a0)} L${pt(0.97, a0)} A${rr * 0.97} ${ryy * 0.97} 0 0 1 ${pt(0.97, a1)} L${pt(0.5, a1)}z" fill="url(#brkO)" stroke="${INK}" stroke-width="1.4"/>`; } }
  [0.5, 0.97].forEach((r) => (bg += `<ellipse cx="${pcx}" cy="${pcy}" rx="${rr * r}" ry="${ryy * r}" fill="none" stroke="#f0dcb5" stroke-width="7"/><ellipse cx="${pcx}" cy="${pcy}" rx="${rr * r}" ry="${ryy * r}" fill="none" stroke="${INK}" stroke-width="1.6"/>`));
  bg += P("M140 286 L250 286 L272 350 L118 350z", "url(#brkO)", 3);
  bg += pillarLamp(104, 672, 0.8) + pillarLamp(286, 672, 0.8);
  bg += E(cx, cy + 26, rx + 10, ry + 8, "url(#rub)", 3.2) + E(cx, cy + 10, rx + 10, ry + 8, "url(#rub)", 3.2) + E(cx, cy, rx + 10, ry + 8, "#f4e9d4", 3.2) + E(cx, cy, rx, ry, "#3a7d3a", 3);
  const start = -90, step = 360 / N, rad = (d) => (d * Math.PI) / 180;
  const ept = (r, d) => [cx + Math.cos(rad(d)) * rx * r, cy + Math.sin(rad(d)) * ry * r];
  const sector = (i, fill) => {
    const a0 = start + i * step + (N > 8 ? 1.2 : 2), a1 = start + (i + 1) * step - (N > 8 ? 1.2 : 2); const r0 = 0.18, r1 = 0.95;
    const arc = (r, from, to) => { const pts = []; const n = Math.max(3, Math.ceil(Math.abs(to - from) / 6)); for (let k = 0; k <= n; k++) pts.push(ept(r, from + ((to - from) * k) / n).map((v) => v.toFixed(1)).join(" ")); return pts; };
    const d = "M" + arc(r1, a0, a1).join(" L") + " L" + arc(r0, a1, a0).join(" L") + "z";
    let g = `<path d="${d}" fill="${fill < 0.15 ? "#a8692f" : "#58bf5c"}" stroke="${INK}" stroke-width="2.6" stroke-linejoin="round"/>`;
    const mid = start + (i + 0.5) * step; const n = Math.max(3, Math.round((3 + fill * 16) * Math.min(1, 6 / N + 0.15)));
    for (let k = 0; k < n; k++) { const dd = mid + (((k * 0.618 + 0.1) % 1) - 0.5) * (step * 0.8), r = 0.26 + ((k * 0.7549 + 0.3) % 1) * 0.62; const [x, y] = ept(r, dd); g += C(x, y, 4.2 + (k % 3) * 0.8, petal[k % 5], 1.7); }
    return g;
  };
  L.forEach((l, i) => (bg += sector(i, fillOf(l.st))));
  bg += E(cx, cy, rx * 0.18, ry * 0.18, STONE_D, 3) + E(cx, cy - 2, rx * 0.14, ry * 0.14, "#9fd0e6", 2);
  bg += globe(195, 372, 64, 14) + R(183, 432, 24, 18, STONE_D, 2, 2.6);
  bg += bushR(136, 442, 0.8) + bushR(254, 442, 0.8) + bushR(166, 448, 0.6, "#2f8f4a") + bushR(224, 448, 0.6, "#2f8f4a");
  bg += flagRow(8, 676, 40, 330, ["TW", "US", "JP", "TH", "FR", "DE", "IT", "CA", "VN", "SG"], 1, 190, 80, 58) + flagRow(382, 676, 350, 330, ["TW", "JP", "US", "UK", "CA", "FR", "SG", "TH", "IT", "DE"], -1, 190, 80, 58);
  let h = svg(bg);
  L.forEach((l, i) => { const d = start + (i + 0.5) * step; const [x, y] = ept(N > 8 ? 0.74 : 0.68, d); h += mkLbl(x, y - 12, l, N); });
  { const [x, y] = ept(0.68, start + 0.5 * step); h += `<div class="bob" style="position:absolute;left:${x + 22}px;top:${y - 42}px;z-index:6;width:38px">${el("小雞", 38)}</div>`; }
  h += `<div class="lbl" style="left:${195 - 50}px;top:${150 + 66}px;width:100px;z-index:5"><div class="n" style="background:#ffd23f;font-size:15px;padding:1px 14px;border-width:3px">交誼廳</div></div>`;
  h += chromeL();
  out2(name, gpage2(h, name));
};
aerial2(6, "L1-6"); aerial2(3, "L1-3"); aerial2(9, "L1-9");

// ═════════ L2：交誼廳裡面（原本主選單的功能全部搬進來）═════════
{
  const card = (ic, name, sub, badge, tag) => `<div style="position:relative;background:#fffdf0;border:3px solid ${INK};border-radius:20px 10px 18px 10px;padding:10px 10px 10px 8px;display:flex;align-items:center;gap:8px;box-shadow:3px 4px 0 #4a3a5a44"><div style="width:52px;height:52px;flex:none;background:#fff2b8;border:2.5px solid ${INK};border-radius:14px 8px 12px 8px;display:flex;align-items:center;justify-content:center">${ic}</div><div style="min-width:0"><b style="font-size:16px;display:block">${name}</b><span style="font-size:11px;font-weight:700;opacity:.75">${sub}</span>${tag ? `<span style="display:inline-block;margin-top:2px;font-size:10px;font-weight:900;background:#b07cff;color:#fff;border-radius:8px;padding:0 6px">${tag}</span>` : ""}</div>${badge ? `<div class="bdg">!</div>` : ""}</div>`;
  let bg = globeDefs + `<rect width="390" height="330" fill="#f6e7c8"/>`;
  bg += `<rect y="230" width="390" height="100" fill="url(#brkO)" stroke="${INK}" stroke-width="3"/>`;
  bg += `<rect y="190" width="390" height="44" fill="#e4d4b0" stroke="${INK}" stroke-width="3"/>`;
  // 三扇拱形大窗，看得到外面的花園
  [52, 195, 338].forEach((x) => { bg += `<path d="M${x - 38} 196 V78 Q${x - 38} 28 ${x} 28 Q${x + 38} 28 ${x + 38} 78 V196z" fill="#a9d8ff" stroke="${INK}" stroke-width="3.4"/><path d="M${x - 38} 150 Q${x} 128 ${x + 38} 150 V196 H${x - 38}z" fill="#58bf5c"/><path d="M${x} 28 V196 M${x - 38} 100 H${x + 38}" stroke="${INK}" stroke-width="2.4"/><circle cx="${x - 14}" cy="62" r="9" fill="#fff" stroke="${INK}" stroke-width="2"/>`; });
  // 吊燈
  bg += `<path d="M195 0 V16" stroke="${INK}" stroke-width="3"/>` + E(195, 24, 20, 8, GOLD, 2.6) + [-14, 0, 14].map((dx) => C(195 + dx, 36, 4.5, "#fff3c0", 2)).join("");
  // 立在大廳裡的地球模型與旗
  bg += globe(195, 196, 30, 12) + R(186, 224, 18, 8, STONE_D, 2, 2.4);
  bg += flagRow(60, 236, 110, 214, ["TW", "US", "JP"], 1, 70, 46, 34) + flagRow(330, 236, 280, 214, ["TW", "UK", "FR"], -1, 70, 46, 34);
  let h = svg(bg).replace('height="844"', 'height="330"').replace('viewBox="0 0 390 844"', 'viewBox="0 0 390 330"');
  h = h.replace('class="bg"', 'class="bg" style="height:330px"');
  h += `<div style="position:absolute;left:0;right:0;top:0;height:56px;display:flex;align-items:center;gap:10px;padding:0 12px;z-index:6;background:#fffdf0e6;border-bottom:3px solid ${INK}"><div style="width:42px;height:42px;border:3px solid ${INK};border-radius:14px 8px 12px 8px;background:#fff2b8;display:flex;align-items:center;justify-content:center;font-size:24px;font-weight:900">‹</div><b style="font-size:22px">交誼廳</b><span style="margin-left:auto;font-size:12px;font-weight:800;background:#ffd23f;border:2.5px solid ${INK};border-radius:10px;padding:1px 8px">美力之星 第二屆</span></div>`;
  h += `<div style="position:absolute;left:12px;right:12px;top:344px;z-index:5;display:grid;grid-template-columns:1fr 1fr;gap:12px">` +
    card(icBook, "圖鑑", "收集作物與花朵", 1) + card(el("禮物", 38), "任務", "領每日獎勵", 1) + card(el("出貨箱", 38), "商店", "用分數換商品") + card(icPodium, "排行榜", "看誰的花園最茂盛") + card(icFrame, "展覽館", "看範例作品與留言") + card(el("獎盃", 38), "成績總表", "全班分數與進度", 0, "老師專用") + `</div>`;
  h += `<div style="position:absolute;left:14px;right:14px;top:604px;z-index:5;background:#fff2b8;border:3px solid ${INK};border-radius:18px 8px 16px 8px;padding:8px 12px;font-size:13px;font-weight:800;line-height:1.5">原本底部的「作業」「通知」「我的」已拿掉：<br>・進作業＝直接點花圃，或按粉紅「開始作業」<br>・通知＝首頁右上「老師回覆」<br>・我的＝點左上角頭像</div>`;
  out2("L2", gpage2(h + `<style>.screen{background:#f6e7c8}</style>`, "L2"));
}
console.log("ok");
