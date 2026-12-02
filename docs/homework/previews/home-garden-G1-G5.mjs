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

// ═════ 1：正面全景（凡爾賽宮＋中軸大道＋噴水池＋左右三座花壇）═════
{
  let bg = sky + clouds() + lawn(250);
  bg += poplar(34, 190, 0.8) + poplar(60, 196, 0.7) + poplar(330, 190, 0.8) + poplar(356, 196, 0.7);
  bg += palace(45, 112, 1.0);
  // 中軸大道
  bg += P("M150 236 L240 236 L330 700 L60 700z", "#f3dfa8", 3);
  bg += `<path d="M178 236 L132 700 M212 236 L258 700" stroke="#fff6dc" stroke-width="3" stroke-dasharray="3 12" fill="none" stroke-linecap="round"/>`;
  // 左右花壇（越近越大）
  const L = [[20, 270, 112, 64], [8, 372, 140, 84], [-6, 500, 168, 104]], Rr = [[258, 270, 112, 64], [242, 372, 140, 84], [228, 500, 168, 104]];
  const ls = [LESSONS[4], LESSONS[2], LESSONS[0]], rs = [LESSONS[5], LESSONS[3], LESSONS[1]];
  L.forEach((b, i) => (bg += bed(b[0], b[1], b[2], b[3], fillOf(ls[i].st), "#ff6f91")));
  Rr.forEach((b, i) => (bg += bed(b[0], b[1], b[2], b[3], fillOf(rs[i].st), "#b07cff")));
  bg += fountain(195, 456, 0.8) + topiary(150, 286, 0.6) + topiary(240, 286, 0.6, 1) + statue(165, 350, 0.7) + statue(225, 350, 0.7);
  bg += hedge(0, 640, 120, 22) + hedge(270, 640, 120, 22) + gate(130, 626, 1) + urn(40, 612, 1.1) + urn(350, 612, 1.1, "#ffd23f") + lamp(110, 590, 1) + lamp(280, 590, 1);
  let h = svg(bg);
  [[ls, L], [rs, Rr]].forEach(([ls2, bs]) => ls2.forEach((l, i) => { const b = bs[i]; h += medal(b[0] + b[2] / 2, b[1] + b[3] - 6, l.t, l.st, l.now, 50); }));
  h += hud() + `<div class="tag" style="left:12px;top:76px;font-size:12px;background:#fff2b8">花園 Lv7・繁花似錦</div>`;
  h += `<div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>` + sheet(0, true) + nav;
  out2("G1", wrapPage(h, "G1"));
}

// ═════ 2：鳥瞰星形花園（中央噴水池，六塊扇形花壇放射排列）═════
{
  const cx = 195, cy = 420;
  let bg = `<rect width="390" height="844" fill="#7fd36e"/>` + Array.from({ length: 50 }, (_, i) => `<path d="M${(i * 83) % 390} ${(i * 47) % 844} l3 -9 l3 9" stroke="#47b350" stroke-width="2.2" fill="none" stroke-linecap="round"/>`).join("");
  bg += `<rect x="0" y="96" width="390" height="120" fill="#cfe9ff"/>` + clouds(0.7) + palace(45, 102, 1.0) + P("M-10 210 H400 V240 H-10z", HEDGE, 3);
  bg += E(cx, cy, 176, 176, HEDGE, 3.4) + E(cx, cy, 164, 164, "#f3dfa8", 2.6);
  // 六個扇形花壇
  const sec = (i, fill, hue) => { const a0 = (i / 6) * 6.2832 - 1.5708 - 0.5236 + 0.05, a1 = a0 + 1.0472 - 0.1; const r0 = 52, r1 = 152; const pt = (r, a) => `${cx + Math.cos(a) * r} ${cy + Math.sin(a) * r}`; const d = `M${pt(r0, a0)} L${pt(r1, a0)} A${r1} ${r1} 0 0 1 ${pt(r1, a1)} L${pt(r0, a1)} A${r0} ${r0} 0 0 0 ${pt(r0, a0)}z`; let g = P(d, HEDGE, 3.2); const mid = (a0 + a1) / 2; const n = Math.round(5 + fill * 22); const cols = [hue, "#ffd23f", "#fff", "#b07cff", "#ff9a3d"]; g += `<path d="M${pt(60, mid)} L${pt(144, mid)}" stroke="#58bf5c" stroke-width="22" stroke-linecap="round"/>`; for (let k = 0; k < n; k++) { const r = 64 + ((k * 29) % 76), a = a0 + 0.12 + (((k * 17) % 100) / 100) * (a1 - a0 - 0.24); g += C(cx + Math.cos(a) * r, cy + Math.sin(a) * r, 3.4 + (k % 3), cols[k % 5], 1.8); } return g; };
  LESSONS.forEach((l, i) => (bg += sec(i, fillOf(l.st), ["#ff6f91", "#b07cff", "#ff9a3d"][i % 3])));
  bg += E(cx, cy, 60, 60, STONE_D, 3.2) + E(cx, cy, 52, 52, WATER, 2.6) + `<path d="M${cx - 46} ${cy} q46 -34 92 0 M${cx - 36} ${cy + 18} q36 -26 72 0" stroke="#e6f6ff" stroke-width="3" fill="none" stroke-linecap="round"/>` + C(cx, cy, 13, GOLD, 2.8) + C(cx, cy, 6, "#fff3c0", 2);
  bg += topiary(34, 380, 0.8) + topiary(356, 380, 0.8, 1) + topiary(30, 560, 0.8, 1) + topiary(360, 560, 0.8) + statue(195, 258, 0.6) + lamp(40, 470, 0.9) + lamp(350, 470, 0.9) + gate(130, 612, 1);
  let h = svg(bg);
  LESSONS.forEach((l, i) => { const a = (i / 6) * 6.2832 - 1.5708; const x = cx + Math.cos(a) * 106, y = cy + Math.sin(a) * 106; h += `<div class="plot" style="left:${x - 34}px;top:${y - 14}px;width:68px;z-index:4"><div class="lab" style="font-size:11px;padding:0 6px;${l.now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : "background:#fff2b8"}">${l.t}</div><div class="stars">${stars(l.st, 11)}</div></div>`; });
  h += `<div style="position:absolute;left:${cx - 40}px;top:${cy - 22}px;width:80px;text-align:center;z-index:5"><div style="background:#ffd23f;border:3px solid ${INK};border-radius:14px;font-weight:900;font-size:13px;padding:2px 4px">Lv7</div></div>`;
  h += hud() + `<div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>` + sheet(0, true) + nav;
  out2("G2", wrapPage(h, "G2"));
}

// ═════ 3：噴水池特寫（巨大噴泉＋六個花瓶環繞欄杆）═════
{
  const cx = 195, cy = 380;
  let bg = sky + `<defs><radialGradient id="gl" cx=".5" cy=".5" r=".5"><stop offset="0" stop-color="#fff6c0" stop-opacity=".9"/><stop offset="1" stop-color="#fff6c0" stop-opacity="0"/></radialGradient></defs>` + clouds(0.8) + `<ellipse cx="${cx}" cy="${cy - 40}" rx="190" ry="170" fill="url(#gl)"/>`;
  bg += palace(45, 170, 1.0) + poplar(20, 210, 0.9) + poplar(48, 216, 0.8) + poplar(342, 210, 0.9) + poplar(368, 216, 0.8);
  bg += P("M-10 330 Q100 300 200 316 T400 306 V844 H-10z", "#5fc060") + P("M-10 410 Q120 380 240 400 T400 388 V844 H-10z", "#7ad66e");
  bg += E(cx, cy + 70, 186, 70, "#d9b87a", 3.2) + E(cx, cy + 66, 176, 62, "#f3dfa8", 2.6) + E(cx, cy + 60, 150, 50, STONE_D, 3.2) + E(cx, cy + 56, 140, 42, WATER, 2.6);
  bg += fountain(cx, cy + 40, 1.45, true);
  bg += swan(cx - 96, cy + 82, 1.3) + swan(cx + 100, cy + 90, 1.2);
  // 欄杆圍一圈
  bg += `<path d="M${cx - 186} ${cy + 76} q186 110 372 0" fill="none" stroke="${INK}" stroke-width="12" stroke-linecap="round" opacity=".9"/><path d="M${cx - 186} ${cy + 76} q186 110 372 0" fill="none" stroke="${STONE}" stroke-width="8" stroke-linecap="round"/>`;
  bg += topiary(24, 330, 0.9) + topiary(366, 330, 0.9, 1) + lamp(54, 440, 1) + lamp(336, 440, 1) + statue(60, 560, 0.9) + statue(330, 560, 0.9);
  const pots = [[46, 560], [118, 612], [195, 636], [272, 612], [344, 560], [195, 596]];
  let h = svg(bg);
  const potPos = [[70, 486], [130, 532], [195, 552], [260, 532], [320, 486], [195, 500]];
  // 六個花瓶（依序是六堂）
  const order = [0, 1, 2, 3, 4, 5];
  const pp = [[56, 470], [112, 526], [168, 560], [222, 560], [278, 526], [334, 470]];
  order.forEach((i, k) => { const l = LESSONS[i]; const [x, y] = pp[k]; const bloom = fillOf(l.st); h += `<div class="plot" style="left:${x - 30}px;top:${y - 6}px;width:60px;z-index:4"><svg viewBox="0 0 60 60" width="60" height="60"><g filter="url(#wob)">${urn(30, 12, 1.1, ["#ff6f91", "#b07cff", "#ff9a3d"][k % 3])}${Array.from({ length: Math.round(bloom * 6) }, (_, j) => C(14 + j * 6.5, 8 + (j % 2) * 3, 3, ["#ff6f91", "#ffd23f", "#fff"][j % 3], 1.6)).join("")}</g></svg><div class="lab" style="font-size:11px;padding:0 6px;${l.now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : "background:#fff2b8"}">${l.t}</div><div class="stars">${stars(l.st, 11)}</div></div>`; });
  h += hud() + `<div class="tag" style="left:12px;top:78px;font-size:12px;background:#fff2b8">🌸 噴水池水位 66％</div><div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>` + sheet(0, true) + nav;
  out2("G3", wrapPage(h, "G3"));
}

// ═════ 4：長軸大道關卡（六座樹籬花園房間，通往凡爾賽宮）═════
{
  let bg = sky + clouds(0.7) + P("M-10 250 Q100 222 200 240 T400 230 V844 H-10z", "#5fc060") + P("M-10 330 Q120 300 240 322 T400 310 V844 H-10z", "#7ad66e");
  bg += palace(45, 100, 1.0) + poplar(20, 200, 0.9) + poplar(368, 200, 0.9);
  // 大道（越遠越窄）
  bg += P("M165 236 L225 236 L300 700 L90 700z", "#f3dfa8", 3) + `<path d="M180 236 L130 700 M210 236 L260 700" stroke="#fff6dc" stroke-width="3" stroke-dasharray="3 12" fill="none" stroke-linecap="round"/>`;
  const rooms = [[560, 1.0], [470, 0.86], [394, 0.74], [330, 0.64], [278, 0.56], [238, 0.5]];
  let h0 = "";
  rooms.forEach(([y, s], i) => { const l = LESSONS[i]; const w = 160 * s; const x1 = 195 - w - 20 * s, x2 = 195 + 20 * s; bg += hedge(x1 - 20 * s, y, w, 44 * s) + hedge(x2 + 0, y, w, 44 * s); bg += bed(x1 - 10 * s, y - 28 * s, w - 20 * s, 26 * s, fillOf(l.st), "#ff6f91") + bed(x2 + 10 * s, y - 28 * s, w - 20 * s, 26 * s, fillOf(l.st), "#b07cff"); bg += `<path d="M${195 - 28 * s} ${y + 44 * s} V${y - 6 * s} Q195 ${y - 38 * s} ${195 + 28 * s} ${y - 6 * s} V${y + 44 * s}" fill="none" stroke="${GOLD}" stroke-width="${4 * s}" stroke-linecap="round"/>`; });
  bg += fountain(195, 632, 0.55) + gate(130, 668, 1) + urn(40, 650, 1.1) + urn(350, 650, 1.1, "#ffd23f") + lamp(104, 628, 1) + lamp(286, 628, 1);
  let h = svg(bg);
  rooms.forEach(([y, s], i) => { const l = LESSONS[i]; h += `<div class="plot" style="left:${195 - 60}px;top:${y + 4}px;width:120px;z-index:4;pointer-events:none"><div style="display:inline-flex;align-items:center;gap:4px;background:${l.now ? "#ff6f91" : "#fff2b8"};color:${l.now ? "#fff" : INK};border:2.5px solid ${l.now ? "#b8345a" : INK};border-radius:12px;padding:0 8px;font-weight:900;font-size:${11 + s * 2}px">${l.t} ${stars(l.st, 10)}</div></div>`; });
  h += `<div style="position:absolute;left:96px;top:600px;width:56px;z-index:5" class="bob">${el("小雞", 52)}</div><style>.bob{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-8px)}}</style>`;
  h += hud() + `<div class="tag" style="left:12px;top:76px;font-size:12px;background:#fff2b8">🏰 通往凡爾賽宮 66%</div><div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>` + sheet(0, true) + nav;
  out2("G4", wrapPage(h, "G4"));
}

// ═════ 5：花園成長相簿（目前的繁盛花園＋Lv1→Lv13 解鎖里程碑）═════
{
  let bg = sky + clouds(0.7) + lawn(240);
  bg += poplar(26, 150, 0.7) + poplar(364, 150, 0.7) + palace(75, 98, 0.8);
  bg += P("M170 200 L220 200 L270 470 L120 470z", "#f3dfa8", 3);
  const g5L = [[14, 212, 104, 40, LESSONS[4]], [8, 262, 116, 46, LESSONS[2]], [2, 318, 132, 54, LESSONS[0]]], g5R = [[272, 212, 104, 40, LESSONS[5]], [266, 262, 116, 46, LESSONS[3]], [256, 318, 132, 54, LESSONS[1]]];
  g5L.forEach((b) => (bg += bed(b[0], b[1], b[2], b[3], fillOf(b[4].st), "#ff6f91"))); g5R.forEach((b) => (bg += bed(b[0], b[1], b[2], b[3], fillOf(b[4].st), "#b07cff")));
  bg += fountain(195, 330, 0.62) + topiary(150, 216, 0.5) + topiary(240, 216, 0.5, 1) + statue(36, 396, 0.7) + statue(354, 396, 0.7);
  bg += urn(60, 440, 1) + urn(330, 440, 1, "#ffd23f") + gate(130, 420, 0.9);
  let h = svg(bg);
  [...g5L, ...g5R].forEach((b) => { h += medal(b[0] + b[2] / 2, b[1] + b[3] - 12, b[4].t, b[4].st, b[4].now, 40); });
  h += hud() + `<div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>`;
  // 成長相簿
  const cards = [
    ["Lv1", "荒地", 0, true, () => lawn(40) + bed(20, 30, 70, 36, 0.05)],
    ["Lv4", "花圃", 0.4, true, () => lawn(40) + bed(10, 28, 76, 40, 0.5) + topiary(50, 20, 0.4)],
    ["Lv7", "噴水池", 0.9, true, () => lawn(40) + fountain(50, 50, 0.4) + bed(4, 56, 36, 20, 0.8) + bed(60, 56, 36, 20, 0.8)],
    ["Lv10", "金色涼亭", 0, false, () => ""],
    ["Lv13", "凡爾賽宮", 0, false, () => ""],
  ];
  h += `<div style="position:absolute;left:0;right:0;top:488px;z-index:5"><div style="padding:0 14px 6px;font-weight:900;font-size:15px;display:flex;justify-content:space-between">花園成長相簿 <span style="font-size:12px;font-weight:800;background:#ffd23f;border:2.5px solid ${INK};border-radius:10px;padding:0 8px">已解鎖 3／5</span></div>
  <div style="display:flex;gap:10px;overflow:hidden;padding:0 14px">`;
  cards.forEach(([lv, name, , open, art], i) => {
    h += `<div style="flex:none;width:112px;background:#fffdf0;border:3px solid ${open ? INK : "#b9b0c4"};border-radius:16px 8px 16px 8px;padding:5px;box-shadow:3px 3px 0 #4a3a5a33;${i === 2 ? `outline:3px solid #ff6f91;outline-offset:2px;` : ""}position:relative"><div style="height:84px;border:2.5px solid ${INK};border-radius:10px;overflow:hidden;position:relative;background:${open ? "#cfe9ff" : "#d8d2e0"}">`;
    if (open) h += `<svg viewBox="0 0 100 84" width="100%" height="100%" preserveAspectRatio="xMidYMid slice"><g filter="url(#wob)"><rect width="100" height="84" fill="#cfe9ff"/>${art()}</g></svg>`;
    else h += `<div style="position:absolute;inset:0;display:flex;align-items:center;justify-content:center;font-size:30px;filter:grayscale(1)">🔒</div>`;
    h += `</div><div style="text-align:center;font-weight:900;font-size:13px;margin-top:3px">${lv} ${name}</div>${i === 2 ? `<div style="position:absolute;top:-10px;right:-6px;background:#ff6f91;color:#fff;border:2.5px solid #b8345a;border-radius:10px;font-size:10px;font-weight:900;padding:0 6px">目前</div>` : ""}</div>`;
  });
  h += `</div><div style="padding:8px 14px 0"><div style="display:flex;justify-content:space-between;font-size:12px;font-weight:800;margin-bottom:3px"><span>再 4 分升到 Lv8：多一座大噴泉雕像</span><span>66／70</span></div><div style="height:16px;background:#fff;border:3px solid ${INK};border-radius:9px;overflow:hidden"><div style="width:94%;height:100%;background:linear-gradient(90deg,#ffb347,#ffd23f)"></div></div></div></div>`;
  h += `<div class="sheet" style="bottom:74px;padding-top:4px"><button class="cta" style="margin:4px 0 0;padding:10px">開始第一堂作業</button></div>` + nav;
  out2("G5", wrapPage(h, "G5"));
}
console.log("ok");
