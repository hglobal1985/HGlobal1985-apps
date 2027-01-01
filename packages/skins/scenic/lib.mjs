// 三月三款共用的小工具（亂數、枝幹、花團、花瓣）
export const f = (n) => Math.round(n * 10) / 10;
export const rng = (s) => () => { s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const hx = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
export const mix = (a, b, t) => { a = hx(a); b = hx(b); t = Math.max(0, Math.min(1, t)); return "#" + a.map((v, i) => Math.round(v + (b[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
export const rep = (n, fn) => Array.from({ length: n }, (_, i) => fn(i)).join("");
export const lin = (id, stops, v = 'x1="0" y1="0" x2="0" y2="1"') => `<linearGradient id="${id}" ${v}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? "" : ` stop-opacity="${a}"`}/>`).join("")}</linearGradient>`;
export const rad = (id, stops, v = "") => `<radialGradient id="${id}" ${v}>${stops.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a == null ? "" : ` stop-opacity="${a}"`}/>`).join("")}</radialGradient>`;
export const g = (x, y, s, inner, extra = "", rot = 0) => `<g transform="translate(${f(x)} ${f(y)})${rot ? ` rotate(${f(rot)})` : ""} scale(${Array.isArray(s) ? s.join(" ") : s})" ${extra}>${inner}</g>`;
// 由粗到細、彎彎的枝幹；pts = [x, y, 粗細]
export function limb(pts, fill, dx = 0, dw = 1) {
  const P = [pts[0], ...pts, pts[pts.length - 1]], C = [];
  for (let i = 1; i < P.length - 2; i++) for (let k = 0; k < 7; k++) { const t = k / 7; C.push([0, 1, 2].map((j) => { const [a, b, c, d] = [P[i - 1][j], P[i][j], P[i + 1][j], P[i + 2][j]]; return .5 * (2 * b + (c - a) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (3 * b - a - 3 * c + d) * t * t * t); })); }
  C.push(pts[pts.length - 1]); const L = [], R = [];
  C.forEach((p, i) => { const a = C[Math.max(0, i - 1)], b = C[Math.min(C.length - 1, i + 1)], l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1, nx = -(b[1] - a[1]) / l, ny = (b[0] - a[0]) / l, w = p[2] / 2; L.push(`${f(p[0] + nx * w * dw + dx * w)} ${f(p[1] + ny * w * dw)}`); R.unshift(`${f(p[0] - nx * w * dw + dx * w)} ${f(p[1] - ny * w * dw)}`); });
  return `<path d="M${L.join("L")}L${R.join("L")}Z" fill="${fill}"/>`;
}
// 一朵雲一樣的花團輪廓
export function puff(x, y, r, R, sq = .86) {
  const n = 7 + Math.floor(R() * 3), a0 = R() * 6.28, pt = []; for (let i = 0; i < n; i++) { const a = a0 + (i / n) * 6.283, k = r * (.86 + R() * .24); pt.push([x + Math.cos(a) * k, y + Math.sin(a) * k * sq]); }
  return `M${f(pt[0][0])} ${f(pt[0][1])}` + pt.map((p, i) => { const q = pt[(i + 1) % n], c = Math.hypot(q[0] - p[0], q[1] - p[1]); return `A${f(c * .56)} ${f(c * .56)} 0 0 1 ${f(q[0])} ${f(q[1])}`; }).join("") + "Z";
}
// 花團群：es=[[cx,cy,rx,ry]…]，pal=[暗,中,亮,最亮]；floret=小花的 id
export function canopy(es, pal, seed, { n = 12, r = .42, flo = 120, ids = [], fs = .5, loose = 0 } = {}) {
  const R = rng(seed); let a = "", b = "", c = "", d = "";
  for (const [cx, cy, rx, ry] of es) {
    const ls = []; for (let i = 0; i < n; i++) { const t = R() * 6.28, k = Math.sqrt(R()) * .78; ls.push([cx + Math.cos(t) * k * rx, cy + Math.sin(t) * k * ry, ry * r * (.75 + R() * .5)]); }
    ls.sort((p, q) => q[1] - p[1]);
    for (const [x, y, q] of ls) { const h = (cy + ry - y) / (2 * ry); a += `<path d="${puff(x + q * .08, y + q * .2, q * 1.06, R)}" fill="${mix(pal[0], pal[1], h * .7)}"/>`; b += `<path d="${puff(x, y, q * .93, R)}" fill="${mix(pal[0], pal[2], .25 + h * .7)}"/>`; c += `<path d="${puff(x - q * .2, y - q * .27, q * .56, R)}" fill="${mix(pal[1], pal[3], .15 + h * .8)}" opacity=".8"/>`; }
    if (ids.length) for (let i = 0; i < flo; i++) { const t = R() * 6.28, k = Math.sqrt(R()) * (.9 + loose), x = cx + Math.cos(t) * k * rx, y = cy + Math.sin(t) * k * ry, h = (cy + ry - y) / (2 * ry), id = ids[Math.min(ids.length - 1, Math.floor((R() * .6 + h * .5) * ids.length))]; d += `<use href="#${id}" transform="translate(${f(x)} ${f(y)}) rotate(${Math.round(R() * 72)}) scale(${f(fs * (.65 + R() * .7) * 10) / 10})"/>`; }
  }
  return a + b + c + d;
}
export const PET = "M0 0C-5-3-6.500-9-2.600-12.400L0-10.400L2.600-12.400C6.500-9 5-3 0 0Z";
// 完整的櫻花（花心在 0,0；半徑約 12）
export const flower = (fill, line, core, seed = 1) => { const R = rng(seed); return rep(5, (i) => `<g transform="rotate(${i * 72 + R() * 5})"><path d="${PET}" fill="${fill}"/><path d="M0-2.500V-8" stroke="${line}" stroke-width=".7" opacity=".55" stroke-linecap="round"/></g>`) + rep(10, (i) => { const a = i * .628 + .3, l = 3 + (i % 2) * 1.7; return `<path d="M0 0L${f(Math.cos(a) * l)} ${f(Math.sin(a) * l)}" stroke="${core}" stroke-width=".5"/><circle cx="${f(Math.cos(a) * l)}" cy="${f(Math.sin(a) * l)}" r=".75" fill="#F6C24A"/>`; }) + `<circle r="1.500" fill="${core}"/>`; };
// 小小花（遠看用）
export const floret = (id, c, core) => `<g id="${id}">${rep(5, (i) => `<ellipse cx="0" cy="-3.600" rx="2.700" ry="3.500" transform="rotate(${i * 72})" fill="${c}"/>`)}<circle r="1.400" fill="${core}"/></g>`;
// 飄落的花瓣：翻面的樣子也有
export const fall = (list, c1, c2, op = .85) => list.map(([x, y, s, r, k = 1]) => `<g transform="translate(${x} ${y}) rotate(${r}) scale(${s} ${f(s * k * 10) / 10})" opacity="${op}"><path d="M0 7C-6 4-7-3-2.800-7L0-5L2.800-7C7-3 6 4 0 7Z" fill="${c1}"/><path d="M0 7C-2 3-2-2 0-5L2.800-7C7-3 6 4 0 7Z" fill="${c2}" opacity=".6"/></g>`).join("");
