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

// ═════ A：蜿蜒小徑地圖（像手遊關卡地圖）═════
{
  const nodes = [[110, 590], [278, 520], [112, 446], [276, 372], [116, 298], [270, 226]];
  const bg = `<rect width="390" height="844" fill="#a9d6ff"/>${sun(215, 118)}${cloud(40, 110, 1.2)}${cloud(300, 90, 0.9)}${cloud(130, 40, 0.8)}
  ${P("M-10 190 Q80 120 170 170 T400 150 V844 H-10Z", "#47b350")}${P("M-10 330 Q110 280 220 320 T400 300 V844 H-10Z", "#6fd070")}
  <path d="M${nodes.map((n) => n.join(" ")).reverse().join(" Q195 ")}" fill="none" stroke="${INK}" stroke-width="30" stroke-linecap="round" opacity=".9"/>
  <path d="M${nodes.map((n) => n.join(" ")).reverse().join(" Q195 ")}" fill="none" stroke="#f3d58f" stroke-width="22" stroke-linecap="round"/>
  <path d="M${nodes.map((n) => n.join(" ")).reverse().join(" Q195 ")}" fill="none" stroke="#fff3c8" stroke-width="3" stroke-dasharray="2 12" stroke-linecap="round"/>
  ${tree(36, 235, 0.8)}${tree(350, 300, 0.9)}${tree(30, 410, 0.7, "#6fd070")}${tree(356, 520, 0.75)}${bush(60, 560, 1)}${bush(335, 650, 1)}${fence(140, 188, 3, 0.7)}${house(150, 150, 0.62)}${windmill(252, 168, 0.5)}
  ${flowerDeco(40, 480)}${flowerDeco(350, 400, "#3d8bf2")}${flowerDeco(75, 690, "#ffd23f")}${flowerDeco(320, 730)}`;
  let h = svg(bg);
  nodes.forEach(([x, y], i) => {
    const l = LESSONS[i];
    h += `<div class="plot" style="left:${x - 52}px;top:${y - 58}px;width:104px">
      <div style="width:104px;height:64px;position:relative"><svg viewBox="0 0 104 64" style="position:absolute;inset:0"><g filter="url(#crayon)">${E(52, 42, 48, 18, l.now ? "#ffe27a" : "#d9964a")}${E(52, 38, 42, 14, l.done ? "#8ee08a" : "#9c6a3c", 2.4)}</g></svg>
      <div style="position:absolute;left:0;right:0;top:0;display:flex;justify-content:center;gap:1px;padding-top:6px">${l.crops.slice(0, 3).map((c) => `<span style="width:30px;height:34px;display:block;margin-top:${l.crops.length > 3 ? 4 : 0}px">${renderEl(c, CR)}</span>`).join("")}</div></div>
      <div class="lab" style="${l.now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : ""}">${l.t}</div><div class="stars">${stars(l.st, 15)}</div></div>`;
  });
  h += `<div class="plot" style="left:${110 - 30}px;top:${590 - 112}px;width:60px"><div class="bob" style="width:56px;height:56px;margin:0 auto">${el("小雞", 56)}</div><div style="margin:-6px auto 0;width:0;height:0;border-left:9px solid transparent;border-right:9px solid transparent;border-top:12px solid #ff6f91"></div></div>`;
  h += `<div class="tag" style="left:130px;top:70px;transform:rotate(-2deg);font-size:12px;background:#ffe27a">★ 6 堂冒險地圖</div>`;
  h += hud() + `<div class="fab" style="right:12px;top:80px">${el("信箱", 40)}<small>信箱</small></div><div class="fab" style="right:12px;top:162px">${el("獎盃", 40)}<small>農場中心</small></div><div class="fab" style="left:12px;top:80px">${el("禮物", 40)}<small>今日禮物</small></div>`;
  h += sheet(0, true) + nav;
  out("A", page(h, "A"));
}

// ═════ B：浮空花園島（像皮克敏：中央角色＋圍繞的花盆）═════
{
  const cx = 195, cy = 330;
  let bg = `<rect width="390" height="844" fill="#a9d6ff"/><rect y="0" width="390" height="844" fill="#c8e6ff" opacity=".5"/>${sun(60, 110)}${cloud(250, 78, 1.1)}${cloud(30, 520, 1.3)}${cloud(280, 560, 1)}${cloud(150, 640, 0.9)}
  ${P(`M${cx - 168} ${cy + 20} Q${cx - 150} ${cy + 168} ${cx} ${cy + 188} Q${cx + 150} ${cy + 168} ${cx + 168} ${cy + 20}z`, "#9c6a3c")}${P(`M${cx - 120} ${cy + 110} Q${cx} ${cy + 230} ${cx + 120} ${cy + 110}`, "#7c4e28", 2.4)}
  ${E(cx, cy, 170, 150, "#47b350")}${E(cx, cy, 142, 124, "#6fd070", 2.6)}${E(cx, cy, 96, 82, "#8ee08a", 2.4)}
  ${[0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11].map((i) => { const a = (i / 12) * 6.283; return `<g transform="translate(${cx + Math.cos(a) * 158} ${cy + Math.sin(a) * 138})">${R(-5, -12, 10, 22, "#f0c27a", 2, 2.4)}</g>`; }).join("")}
  ${tree(cx - 128, cy - 78, 0.62)}${tree(cx + 130, cy + 70, 0.6, "#6fd070")}${bush(cx + 118, cy - 96, 0.9)}${bush(cx - 124, cy + 90, 0.9)}${mailbox(cx - 150, cy + 6, 0.8)}${house(cx + 96, cy - 130, 0.5)}
  ${flowerDeco(cx - 60, cy + 120)}${flowerDeco(cx + 74, cy + 110, "#3d8bf2")}${flowerDeco(cx - 90, cy - 118, "#ffd23f")}`;
  let h = svg(bg);
  // 中央角色：站在樹墩上的小雞＋澆水壺
  h += `<div style="position:absolute;left:${cx - 36}px;top:${cy - 34}px;width:72px;z-index:3"><div class="bob" style="width:72px;height:72px">${el("小雞", 72)}</div></div>`;
  h += `<div style="position:absolute;left:${cx - 40}px;top:${cy + 36}px;width:80px;text-align:center;z-index:3"><div class="lab2">Lv7 農場主</div></div>`;
  // 六個花盆圍成一圈
  LESSONS.forEach((l, i) => {
    const a = (i / 6) * 6.283 - 1.5708;
    const x = cx + Math.cos(a) * 112, y = cy + Math.sin(a) * 96;
    h += `<div class="plot" style="left:${x - 40}px;top:${y - 44}px;width:80px;z-index:3"><div style="width:68px;height:68px;margin:0 auto;border-radius:50%;background:${l.now ? "#ffe27a" : "#fffdf0"};border:3px solid ${l.now ? "#ff6f91" : INK};display:flex;align-items:center;justify-content:center;box-shadow:3px 3px 0 #4a3a5a44">${cropRow(l.crops.slice(0, 2), 30)}</div><div class="lab" style="font-size:12px">${l.t}</div></div>`;
  });
  h += `<style>.lab2{display:inline-block;background:#ffd23f;border:2.5px solid ${INK};border-radius:12px;padding:0 8px;font-weight:900;font-size:12px}.bob{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-6px)}}</style>`;
  h += hud() + `<div class="fab" style="right:12px;top:86px">${el("獎盃", 38)}<small>農場中心</small></div><div class="fab" style="right:12px;top:158px">${el("信箱", 38)}<small>信箱</small></div><div class="fab" style="right:12px;top:230px">${el("禮物", 38)}<small>每日禮物</small></div>`;
  h += `<div class="tag" style="left:14px;top:88px;font-size:13px">66／100 分<br><span style="font-size:11px;font-weight:700">再 4 分升級</span></div>`;
  h += sheet(0) + nav;
  out("B", page(h, "B"));
}

// ═════ C：俯視花壇田（像開心農場／Hay Day：整片田地）═════
{
  let bg = `<rect width="390" height="844" fill="#7fd36e"/>
  ${Array.from({ length: 40 }, (_, i) => `<path d="M${(i * 83) % 390} ${(i * 47) % 844} l3 -9 l3 9" stroke="#47b350" stroke-width="2.4" fill="none" stroke-linecap="round"/>`).join("")}
  ${P("M0 96 H390 V150 H0z", "#a9d6ff", 0)}${cloud(30, 92, 0.9)}${cloud(250, 110, 0.8)}${P("M-10 150 Q100 110 200 140 T400 130 V160 H-10z", "#47b350")}${barn(20, 90, 0.8)}${house(290, 96, 0.55)}${windmill(210, 68, 0.45)}
  ${R(12, 188, 366, 480, "#e9c98a", 14, 4)}${R(24, 200, 342, 456, "#d9a95a", 10, 3)}
  ${R(190, 200, 10, 456, "#e9c98a", 0, 3)}`;
  const bx = [34, 206], by = [214, 360, 506];
  let h0 = "";
  bx.forEach((x) => by.forEach((y) => { bg += R(x, y, 150, 130, "#a8692f", 12, 3.4) + R(x + 6, y + 6, 138, 118, "#8a5a34", 8, 2.2); }));
  bg += fence(14, 676, 14, 0.9) + bush(40, 770, 1.2) + bush(350, 760, 1.2) + flowerDeco(120, 770) + flowerDeco(260, 780, "#3d8bf2") + tree(360, 690, 0.7);
  let h = svg(bg);
  LESSONS.forEach((l, i) => {
    const x = bx[i % 2], y = by[Math.floor(i / 2)];
    h += `<div class="plot" style="left:${x}px;top:${y}px;width:150px;height:130px;z-index:3">
      <div style="position:absolute;left:0;right:0;top:12px;display:flex;justify-content:center">${cropRow(l.crops, 34)}</div>
      <div class="lab" style="position:absolute;left:8px;bottom:6px;font-size:12px;${l.now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : ""}">${l.t}</div><div class="stars" style="position:absolute;right:6px;bottom:8px">${stars(l.st, 13)}</div>
      ${l.done ? `<div style="position:absolute;right:-6px;top:-8px;background:#d2f4cc;border:3px solid #2a8a38;border-radius:50%;width:30px;height:30px;text-align:center;font-weight:900;line-height:24px;color:#2a8a38">✔</div>` : ""}</div>`;
  });
  h += `<div style="position:absolute;left:150px;top:590px;width:90px;z-index:4" class="bob2">${el("小雞", 70)}</div><style>.bob2{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-8px)}}</style>`;
  h += hud() + `<div class="tag" style="left:12px;top:60px;background:#ffe27a">🌱 今日要種的田：第一堂</div>`;
  h += `<div class="sheet"><div class="sh">今日任務 <span>已完成 <b>1</b> / 3</span></div><div style="display:flex;gap:8px"><div class="tk" style="flex:1;border:0">${el("發芽", 28) && ""}<b>交 1 項作業</b></div><div class="tk" style="flex:1;border:0"><b>準時送出</b></div></div><button class="cta" style="margin-top:2px;padding:9px">去照顧第一堂的田</button></div>` + nav;
  out("C", page(h, "C"));
}

// ═════ D：橫向農村場景（像農場經營遊戲：可橫滑的一排田）═════
{
  let bg = `<rect width="390" height="844" fill="#a9d6ff"/>${sun(320, 130)}${cloud(30, 120, 1)}${cloud(180, 80, 1.2)}
  ${P("M-10 300 Q80 230 180 280 T400 250 V460 H-10z", "#6fd070")}${P("M-10 360 Q100 320 200 350 T400 330 V470 H-10z", "#47b350")}
  ${windmill(50, 215, 0.8)}${house(250, 220, 0.9)}${barn(160, 250, 0.7)}${tree(350, 270, 0.9)}${tree(120, 300, 0.6, "#6fd070")}
  ${R(-10, 470, 410, 140, "#d9a95a", 0, 3.4)}${R(-10, 470, 410, 14, "#6fd070", 0, 3)}
  ${R(-10, 610, 410, 240, "#fff9e0", 0, 0)}`;
  let h = svg(bg);
  // 一排橫向田（可滑動，露出半塊）
  h += `<div style="position:absolute;left:0;right:0;top:328px;height:170px;overflow:hidden;z-index:3"><div style="display:flex;gap:10px;padding-left:14px;width:max-content">`;
  LESSONS.forEach((l) => {
    h += `<div style="width:112px;flex:none;text-align:center"><div style="height:104px;background:${l.now ? "#ffe27a" : "#a8692f"};border:3.5px solid ${INK};border-radius:14px 8px 14px 8px;display:flex;align-items:flex-end;justify-content:center;padding-bottom:6px;box-shadow:3px 3px 0 #4a3a5a44">${cropRow(l.crops.slice(0, 3), 30)}</div><div style="width:9px;height:14px;background:#a8662a;border:2px solid ${INK};margin:-2px auto 0"></div><div class="lab" style="${l.now ? "background:#ff6f91;color:#fff;border-color:#b8345a" : ""}">${l.t}</div><div class="stars">${stars(l.st, 14)}</div></div>`;
  });
  h += `</div></div>`;
  h += `<div style="position:absolute;left:14px;top:280px;width:70px;z-index:4" class="bob">${el("小雞", 62)}</div><style>.bob{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-8px)}}</style>`;
  h += `<div class="tag" style="left:96px;top:290px;font-size:12px;background:#ffe27a">← 滑動看其他堂 →</div>`;
  h += hud();
  // 下方任務牌
  h += `<div style="position:absolute;left:10px;right:10px;top:530px;bottom:84px;z-index:4"><div style="display:flex;justify-content:space-between;align-items:center;font-weight:900;font-size:16px;margin-bottom:6px">第一堂的任務牌 <span style="font-size:12px;background:#ffd23f;border:2.5px solid ${INK};border-radius:10px;padding:1px 8px">剩 12 天</span></div>
  <div style="display:grid;grid-template-columns:1fr 1fr;gap:8px">${[["肌膚諮詢單", "發芽", "草稿"], ["保養", "種子", "未繳"], ["修眉", "種子", "未繳"], ["彩妝", "種子", "未繳"]].map(([n, s, t]) => `<div style="background:#fffdf0;border:3px solid ${INK};border-radius:16px 8px 16px 8px;padding:6px 8px;display:flex;align-items:center;gap:6px;font-size:13px;font-weight:800;box-shadow:3px 3px 0 #4a3a5a33"><span style="width:28px;height:28px;display:block">${renderEl(s, CR)}</span><span style="flex:1">${n}</span><i style="font-style:normal;font-size:10px;background:#ffe0a8;border:2px solid ${INK};border-radius:7px;padding:0 5px">${t}</i></div>`).join("")}</div>
  <button class="cta" style="margin-top:8px;padding:9px">開始作業</button></div>`;
  h += `<div class="fab" style="right:12px;top:76px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>` + nav;
  out("D", page(h.replace('<svg class="bg"', '<svg class="bg" style="transform:translateY(-92px)"').replace('class="screen"', 'class="screen"'), "D").replace(".screen{", ".screen{background:#fff9e0 !important;"));
}

// ═════ E：成長大樹（等級＝樹的大小，六堂＝六顆果實）═════
{
  let bg = `<rect width="390" height="844" fill="#a9d6ff"/>${sun(60, 120)}${cloud(250, 100, 1.2)}${cloud(30, 220, 0.9)}${cloud(300, 300, 0.8)}
  ${P("M-10 560 Q100 500 200 540 T400 520 V844 H-10z", "#47b350")}${P("M-10 620 Q120 580 230 610 T400 600 V844 H-10z", "#6fd070")}
  ${P("M170 580 Q180 470 168 400 Q196 440 222 400 Q212 470 224 580z", "#d9964a", 3.4)}
  ${E(195, 270, 165, 150, "#47b350")}${E(115, 300, 85, 70, "#6fd070", 2.8)}${E(280, 300, 85, 70, "#6fd070", 2.8)}${E(195, 215, 110, 90, "#8ee08a", 2.8)}
  
  ${house(300, 500, 0.6)}${mailbox(54, 540, 0.9)}${fence(240, 600, 5, 0.8)}${bush(80, 620, 1.2)}${bush(330, 660, 1.1)}${flowerDeco(120, 680)}${flowerDeco(250, 700, "#3d8bf2")}${flowerDeco(60, 700, "#ffd23f")}`;
  let h = svg(bg);
  const pos = [[110, 220], [195, 170], [282, 224], [86, 300], [195, 262], [304, 306]];
  LESSONS.forEach((l, i) => {
    const [x, y] = pos[i];
    const glow = l.done ? "#8ee08a" : l.now ? "#ffe27a" : "#fffdf0";
    h += `<div class="plot" style="left:${x - 33}px;top:${y - 33}px;width:66px;z-index:3"><div style="width:66px;height:66px;border-radius:50%;background:${glow};border:3.5px solid ${l.now ? "#ff6f91" : INK};display:flex;align-items:center;justify-content:center;box-shadow:3px 3px 0 #4a3a5a44;position:relative"><span style="width:38px;height:38px;display:block">${renderEl(l.crops[l.crops.length - 1] === "結果" ? "結果" : l.crops[l.crops.length - 1], CR)}</span></div><div class="lab" style="font-size:11px;padding:0 6px">${l.t}</div></div>`;
  });
  h += `<div style="position:absolute;left:120px;top:514px;width:150px;z-index:4;text-align:center"><div style="background:#ffd23f;border:3px solid ${INK};border-radius:14px;padding:2px 6px;font-weight:900;font-size:13px">Lv7 農場主</div><div style="font-size:11px;font-weight:800;margin-top:2px;background:#fffdf0;border:2px solid ${INK};border-radius:8px;display:inline-block;padding:0 6px">再 4 分長大一圈</div></div>`;
  h += `<div style="position:absolute;left:60px;top:548px;width:60px;z-index:4" class="bob">${el("小雞", 56)}</div><style>.bob{animation:b 1s ease-in-out infinite alternate}@keyframes b{to{transform:translateY(-8px)}}</style>`;
  h += hud() + `<div class="fab" style="right:12px;top:78px;width:46px;height:46px">${el("獎盃", 34)}<small>農場中心</small></div>`;
  h += `<div style="position:absolute;left:12px;right:12px;bottom:84px;z-index:5;background:#fffdf0;border:3px solid ${INK};border-radius:20px 8px 20px 8px;padding:8px 12px;box-shadow:3px 4px 0 #4a3a5a33"><div style="display:flex;justify-content:space-between;font-weight:900;font-size:14px"><span>第一堂・剩 12 天</span><span style="color:#2a8a38">本堂 0 分</span></div><div style="font-size:12px;margin:2px 0 6px;font-weight:700;color:#7a6a8a">點一顆果實看那堂的作業 · 全部熟了大樹就開花</div><button class="cta" style="margin:0;padding:9px">開始作業</button></div>` + nav;
  out("E", page(h, "E"));
}
console.log("ok");
