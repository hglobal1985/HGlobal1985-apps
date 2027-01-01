/** 十一月「楓紅時節」的風景（杜杜龍 2027-01-01 選的 A 款）：滿山的楓葉、紅色吊橋、瀑布，溪邊一間冒著煙的小屋。由 art.mjs 拍成圖檔，不會送到手機。 */
const rng = (s) => () => { s |= 0; s = (s + 0x6d2b79f5) | 0; let t = Math.imul(s ^ (s >>> 15), 1 | s); t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t; return ((t ^ (t >>> 14)) >>> 0) / 4294967296; };
const f = (n) => Math.round(n * 10) / 10;
const hx = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
const mix = (a, b, t) => { const A = hx(a), B = hx(b); t = Math.max(0, Math.min(1, t)); return "#" + A.map((v, i) => Math.round(v + (B[i] - v) * t).toString(16).padStart(2, "0")).join(""); };
const ramp = (pal, t) => { t = Math.max(0, Math.min(.9999, t)) * (pal.length - 1); const i = Math.floor(t); return mix(pal[i], pal[i + 1], t - i); };
// 日本槭（七裂尖）：半徑 10 的單位葉
const TIP = [[-128, 5.2], [-84, 8], [-42, 9.6], [0, 10.6], [42, 9.6], [84, 8], [128, 5.2]];
const P = (a, r) => { const t = (a * Math.PI) / 180; return [Math.sin(t) * r, -Math.cos(t) * r]; }, S = ([x, y]) => `${Math.round(x * 100) / 100} ${Math.round(y * 100) / 100}`;
const MOMIJI = (() => {
  let d = "M0 1.6";
  TIP.forEach(([a, l], i) => { const w = l > 7 ? 15 : 20, next = TIP[i + 1]; d += `Q${S(P(a - w, l * .62))} ${S(P(a, l))}Q${S(P(a + w, l * .62))} ${next ? S(P((a + next[0]) / 2, 3.1)) : "0 1.6"}`; });
  return d + "Z";
})();
const VEIN = TIP.map(([a, l]) => `M0 .8L${S(P(a, l * .78))}`).join("");
const leafDefs = (p) => `<path id="${p}-m" d="${MOMIJI}"/>`;
// 一片楓葉；sq=壓扁（飄動的角度）
const leaf = (p, x, y, s, r, c, { k = "m", v = 0, o = 1, sq = 1, vc } = {}) => `<g transform="translate(${f(x)} ${f(y)}) rotate(${f(r)}) scale(${Math.round(s / 10 * 100) / 100} ${Math.round(s / 10 * sq * 100) / 100})"${o < 1 ? ` opacity="${o}"` : ""}><use href="#${p}-${k}" fill="${c}"/>${v ? `<path d="${VEIN}" stroke="${vc ?? mix(c, "#fff0c0", .45)}" stroke-width=".45" fill="none" stroke-linecap="round"/><path d="M0 1.500Q.3 5 1.800 8" stroke="${mix(c, "#5a1a10", .35)}" stroke-width=".7" fill="none" stroke-linecap="round"/>` : ""}</g>`;
// 樹冠：很多片葉子疊出來，暗在下、亮在上（朝光）
const canopy = (p, blobs, { n = 200, s = [7, 12], pal, seed = 1, lx = .3, ly = -1, k = "m" }) => {
  const R = rng(seed), tot = blobs.reduce((a, b) => a + b[2] * b[3], 0), L = [];
  for (const [x, y, rx, ry] of blobs) { const m = Math.round((n * rx * ry) / tot); for (let i = 0; i < m; i++) { const a = R() * 6.283, q = Math.sqrt(R()) * 1.02, dx = Math.cos(a) * q, dy = Math.sin(a) * q; const t = .5 + (dx * lx + dy * ly) * .36 + (R() - .5) * .42; L.push([t + R() * .25 + (1 - q) * .1, leaf(p, x + dx * rx, y + dy * ry, s[0] + R() * (s[1] - s[0]), R() * 360, ramp(pal, t), { k, sq: .6 + R() * .4 })]); } }
  return blobs.map(([x, y, rx, ry]) => `<ellipse cx="${x}" cy="${y}" rx="${f(rx * .68)}" ry="${f(ry * .66)}" fill="${pal[0]}"/>`).join("") + L.sort((a, b) => a[0] - b[0]).map((q) => q[1]).join("");
};
const rock = (x, y, w, h, c, hi, R) => { const j = () => (R() - .5) * w * .1; const a = [[-w / 2, 0], [-w * .46 + j(), -h * .5], [-w * .22 + j(), -h * .95], [w * .12 + j(), -h], [w * .4 + j(), -h * .6], [w / 2, 0]]; const q = a.map(([u, v]) => [x + u, y + v]); const sm = (pts) => `M${f(pts[0][0])} ${f(pts[0][1])}` + pts.slice(1, -1).map((pt, i) => { const n = pts[i + 2]; return `Q${f(pt[0])} ${f(pt[1])} ${f((pt[0] + n[0]) / 2)} ${f((pt[1] + n[1]) / 2)}`; }).join("") + `L${f(pts.at(-1)[0])} ${f(pts.at(-1)[1])}`; return `<path d="${sm(q)}Q${f(x)} ${f(y + h * .22)} ${f(x - w / 2)} ${f(y)}Z" fill="${c}"/><path d="M${f(x - w * .36)} ${f(y - h * .5)}Q${f(x - w * .2)} ${f(y - h * .92)} ${f(x + w * .1)} ${f(y - h * .9)}Q${f(x + w * .3)} ${f(y - h * .7)} ${f(x + w * .2)} ${f(y - h * .6)}Q${f(x - w * .1)} ${f(y - h * .7)} ${f(x - w * .36)} ${f(y - h * .5)}Z" fill="${hi}"/><path d="M${f(x + w * .1)} ${f(y - h * .45)}l${f(w * .12)} ${f(h * .2)}l${f(-w * .04)} ${f(h * .15)}" stroke="${mix(c, "#000000", .25)}" stroke-width="1" fill="none"/>`; };
const steam = (p, list) => `<g filter="url(#${p}-sb)" fill="none" stroke="#fff" stroke-linecap="round">${list.map(([x, y, h, w, o]) => `<path d="M${x} ${y}C${x - 22} ${y - h * .25} ${x + 24} ${y - h * .45} ${x + 2} ${y - h * .68}S${x + 14} ${y - h * .9} ${x + 6} ${y - h}" stroke-width="${w}" opacity="${o}"/>`).join("")}</g>`;
const dHut = (p) => `<defs>${leafDefs(p)}<linearGradient id="${p}-sky" x2="0" y2="1"><stop offset="0" stop-color="#0b1434"/><stop offset=".28" stop-color="#1d2b5e"/><stop offset=".52" stop-color="#46447f"/><stop offset=".72" stop-color="#80597f"/></linearGradient>
<radialGradient id="${p}-moon" cx=".4" cy=".36"><stop offset="0" stop-color="#fffdf0"/><stop offset=".7" stop-color="#fdeec0"/><stop offset="1" stop-color="#f3d48d"/></radialGradient><radialGradient id="${p}-halo"><stop offset="0" stop-color="#ffefc0" stop-opacity=".6"/><stop offset=".4" stop-color="#ffe2b0" stop-opacity=".22"/><stop offset="1" stop-color="#ffe2b0" stop-opacity="0"/></radialGradient>
<radialGradient id="${p}-glow"><stop offset="0" stop-color="#ffcf7a" stop-opacity=".75"/><stop offset=".45" stop-color="#ff9d4a" stop-opacity=".25"/><stop offset="1" stop-color="#ff9d4a" stop-opacity="0"/></radialGradient>
<linearGradient id="${p}-win" x2="0" y2="1"><stop offset="0" stop-color="#ffb552"/><stop offset=".6" stop-color="#ffdb8c"/><stop offset="1" stop-color="#fff1c0"/></linearGradient><linearGradient id="${p}-roof" x2="0" y2="1"><stop offset="0" stop-color="#4a5788"/><stop offset="1" stop-color="#272f55"/></linearGradient>
<linearGradient id="${p}-st"><stop offset="0" stop-color="#8f8ca4"/><stop offset=".5" stop-color="#777389"/><stop offset="1" stop-color="#4b485f"/></linearGradient>
<linearGradient id="${p}-wat" x2="0" y2="1"><stop offset="0" stop-color="#e9a56a"/><stop offset=".22" stop-color="#6fa7a8"/><stop offset=".6" stop-color="#2f7c8d"/><stop offset="1" stop-color="#1d5570"/></linearGradient>
<linearGradient id="${p}-tr"><stop offset="0" stop-color="#2a1524"/><stop offset="1" stop-color="#6b3a34"/></linearGradient><filter id="${p}-sb" x="-60%" y="-30%" width="220%" height="160%"><feGaussianBlur stdDeviation="6"/></filter></defs>`;
const house = (p) => {
  const shoji = (x, y, w, h, c = 3, r = 4) => { let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${p}-win)"/>`; for (let i = 1; i < c; i++) s += `<path d="M${f(x + (i * w) / c)} ${y}v${h}" stroke="#7b3f1e" stroke-width="1"/>`; for (let i = 1; i < r; i++) s += `<path d="M${x} ${f(y + (i * h) / r)}h${w}" stroke="#7b3f1e" stroke-width="1"/>`; return s + `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="none" stroke="#4a2416" stroke-width="2.400"/>`; };
  const roof = (x0, x1, yE, yT, t0, t1, lift = 9) => { let s = `<path d="M${x0 - 4} ${yE + 2}Q${x0 + 22} ${yE - 3} ${t0} ${yT}H${t1}Q${x1 - 22} ${yE - 3} ${x1 + 4} ${yE + 2}L${x1 + 2} ${yE + 9}Q${(x0 + x1) / 2} ${yE + 4} ${x0 - 2} ${yE + 9}Z" fill="url(#${p}-roof)"/>`; const n = Math.round((x1 - x0) / 9); for (let i = 1; i < n; i++) { const u = i / n, a = t0 + (t1 - t0) * u, b = x0 + (x1 - x0) * u; s += `<path d="M${f(a)} ${yT + 1}Q${f(a + (b - a) * .35)} ${f((yT + yE) / 2 + 2)} ${f(b)} ${yE + 5}" stroke="#141a33" stroke-width="1.300" fill="none" opacity=".75"/>`; } return s + `<path d="M${x0 - 4} ${yE + 3}Q${x0 + 22} ${yE - 2} ${t0} ${yT}" stroke="#8fa0d6" stroke-width="1.400" fill="none" opacity=".8"/><path d="M${x0 - 2} ${yE + 9}Q${(x0 + x1) / 2} ${yE + 4} ${x1 + 2} ${yE + 9}" stroke="#e59a55" stroke-width="1.600" fill="none"/><rect x="${t0 - 5}" y="${yT - 5}" width="${t1 - t0 + 10}" height="7" rx="3" fill="#2a3359"/><path d="M${t0 - 5} ${yT - 4}h${t1 - t0 + 10}" stroke="#93a3d8" stroke-width="1.200"/>`; };
  let s = `<rect x="232" y="288" width="150" height="40" fill="#3b2026"/>${shoji(246, 296, 34, 26, 3, 2)}${shoji(290, 296, 34, 26, 3, 2)}${shoji(334, 296, 34, 26, 3, 2)}<path d="M228 327h172" stroke="#6d3b24" stroke-width="3"/>` + roof(214, 420, 284, 240, 262, 384);
  s += `<rect x="196" y="352" width="210" height="62" fill="#341a20"/>${shoji(208, 360, 40, 52)}${shoji(250, 360, 40, 52)}${shoji(306, 360, 40, 52)}${shoji(348, 360, 44, 52)}<path d="M200 350V422M298 350V422" stroke="#5c3020" stroke-width="5"/><path d="M202 350V420M300 350V420" stroke="#b56a3a" stroke-width="1"/>`;
  s += `<path d="M180 415H400V423H176Z" fill="#8a5130"/><path d="M178 415H400" stroke="#e8a763" stroke-width="1.800"/><path d="M182 423H400V432H186Z" fill="#2a151b"/><path d="M200 423v12M248 423v12M298 423v12M350 423v12" stroke="#5c3020" stroke-width="4"/><path d="M222 432h54v5h-58zM216 437h64v5h-68z" fill="#6c6476"/>` + roof(176, 430, 346, 318, 212, 410);
  // 門口暖簾和燈籠
  s += `<path d="M250 359h40v19q-5 2-9.500 0t-10 0-10 0-10.500 0z" fill="#27406f"/><path d="M260 359v19M270 359v19M280 359v19" stroke="#162647" stroke-width="1"/>${leaf(p, 270, 369, 6, 0, "#f6e3c4")}`;
  for (const [x, y] of [[196, 368], [298, 366]]) s += `<circle cx="${x}" cy="${y + 10}" r="30" fill="url(#${p}-glow)"/><path d="M${x} ${y - 12}v8" stroke="#22141a" stroke-width="1.200"/><path d="M${x - 5} ${y - 4}h10v2.500h-10zM${x - 5} ${y + 17}h10v2.500h-10z" fill="#2c1a1e"/><path d="M${x - 6} ${y - 1.500}Q${x - 11} ${y + 8} ${x - 6} ${y + 17}H${x + 6}Q${x + 11} ${y + 8} ${x + 6} ${y - 1.500}Z" fill="#ffb04f"/><path d="M${x - 3} ${y - 1}Q${x - 6} ${y + 8} ${x - 3} ${y + 17}H${x + 3}Q${x + 6} ${y + 8} ${x + 3} ${y - 1}Z" fill="#ffe3a0"/><path d="M${x - 8} ${y + 4}h16M${x - 8.500} ${y + 8}h17M${x - 8} ${y + 12}h16" stroke="#d77a2c" stroke-width=".7"/>`;
  return s;
};
const PAL = ["#7d1410", "#a91d14", "#cf3018", "#e9591f", "#fb9a35"];
const TREES = ["#c23018", "#de5320", "#ef8328", "#f6b03a", "#a92a1c", "#e46a22", "#d99a2c"];
const tree = (x, y, r, c, haze, hz, R) => {
  const C = (t, to) => mix(mix(c, to, t), haze, hz);
  if (R() < .13) { const g = mix(R() < .5 ? "#2f5b3c" : "#4c6b36", haze, hz), h = r * 2.5; let d = "", d2 = ""; for (let i = 0; i < 4; i++) { const yy = y - h + (i * h) / 4.6, w = r * (.34 + i * .2); d += `M${f(x)} ${f(yy)}Q${f(x + w * .4)} ${f(yy + h * .22)} ${f(x + w)} ${f(yy + h * .34)}Q${f(x)} ${f(yy + h * .4)} ${f(x - w)} ${f(yy + h * .34)}Q${f(x - w * .4)} ${f(yy + h * .22)} ${f(x)} ${f(yy)}Z`; d2 += `M${f(x)} ${f(yy)}Q${f(x + w * .4)} ${f(yy + h * .22)} ${f(x + w)} ${f(yy + h * .34)}L${f(x + w * .2)} ${f(yy + h * .3)}Z`; } return `<path d="${d}" fill="${g}"/><path d="${d2}" fill="${mix(g, "#d8d070", .3)}"/>`; }
  let s = `<ellipse cx="${f(x)}" cy="${f(y - r * .6)}" rx="${f(r)}" ry="${f(r * .95)}" fill="${C(.42, "#4a1216")}"/>`;
  for (let i = 0; i < 15; i++) { const t = i / 14, a = R() * 6.28, q = Math.sqrt(R()) * .8, dx = Math.cos(a) * q + t * .22, dy = Math.sin(a) * q * .7 - t * .42 + .16; s += `<ellipse cx="${f(x + dx * r)}" cy="${f(y - r * .6 + dy * r)}" rx="${f(r * (.36 - t * .14))}" ry="${f(r * (.27 - t * .1))}" fill="${t < .5 ? C(.3 - t * .6, "#4a1216") : C((t - .5) * .85, "#ffe08a")}"/>`; }
  return s;
};
const hill = (ridge, x0, x1, rows, r0, r1, haze, hz, seed) => { const R = rng(seed); let s = ""; for (let k = 0; k < rows; k++) { const r = r0 + ((r1 - r0) * k) / Math.max(1, rows - 1), off = k * (r0 + r1) * .42; for (let x = x0 + (k % 2) * r * .8; x < x1; x += r * 1.45) { const y = ridge(x); if (y == null) continue; s += tree(x + (R() - .5) * r * .5, y + off + (R() - .5) * r * .5, r * (.82 + R() * .4), TREES[Math.floor(R() * TREES.length)], haze, hz, R); } } return s; };
const line = (pts) => (x) => { for (let i = 1; i < pts.length; i++) if (x <= pts[i][0]) { const [a, b] = [pts[i - 1], pts[i]], t = (x - a[0]) / (b[0] - a[0]); return a[1] + (b[1] - a[1]) * (t * t * (3 - 2 * t)); } return pts.at(-1)[1]; };
// 走在橋上的兩個人（背影側走，很小）
const walker = (x, y, coat, pack, hat, s = 1) => `<g transform="translate(${x} ${y}) scale(${s})"><path d="M-2.500-9L-3.800 0M2-9L3.600-.4" stroke="#3a3446" stroke-width="3" stroke-linecap="round"/><path d="M-4.600-8.500Q-5.400-19 0-20Q5.400-19 4.600-8.500Q0-7 -4.600-8.500Z" fill="${coat}"/><rect x="-8.400" y="-19.500" width="6.400" height="10" rx="2.600" fill="${pack}"/><path d="M2-17Q6-14 6.800-10.500" stroke="${mix(coat, "#000000", .15)}" stroke-width="2.600" stroke-linecap="round" fill="none"/><circle cx=".6" cy="-23.500" r="4" fill="#f3c9a4"/><path d="M-3.800-24Q-3.500-29 .8-29Q4.600-28.600 4.800-24.500L7.200-24Q2-22.800-3.800-24Z" fill="${hat}"/></g>`;
const sap = (p) => { const br = [[0, -30, -34, -62], [0, -44, 32, -74], [0, -62, -20, -96], [0, -70, 18, -104]]; let s = `<path d="M-1 0Q3-40 0-84Q-1-100 2-112" stroke="#6b3823" stroke-width="5" fill="none" stroke-linecap="round"/>`; for (const [x, y, a, b] of br) s += `<path d="M${x} ${y}Q${a * .5} ${y - 6} ${a} ${b}" stroke="#6b3823" stroke-width="3" fill="none" stroke-linecap="round"/>`; const L = [[-36, -62, 17, -50], [-22, -56, 13, 190], [34, -74, 17, 50], [20, -62, 12, 160], [-22, -96, 16, -30], [20, -104, 16, 34], [1, -114, 18, 2], [-10, -76, 13, -80], [12, -84, 12, 90]]; L.forEach(([x, y, z, r], i) => { s += leaf(p, x, y, z, r, ramp(PAL, .3 + ((i * 37) % 60) / 90), { v: 1 }); }); return s; };
const DEFS = (p) => `<defs>${leafDefs(p)}
<linearGradient id="${p}-sky" x2="0" y2="1"><stop offset="0" stop-color="#2f78b4"/><stop offset=".3" stop-color="#6fb0d4"/><stop offset=".62" stop-color="#cfe3df"/><stop offset="1" stop-color="#ffe6b4"/></linearGradient>
<radialGradient id="${p}-sun"><stop offset="0" stop-color="#fffbe0"/><stop offset=".22" stop-color="#fff0b0" stop-opacity=".9"/><stop offset="1" stop-color="#ffdf90" stop-opacity="0"/></radialGradient>
<linearGradient id="${p}-far" x2="0" y2="1"><stop offset="0" stop-color="#6d8fb6"/><stop offset="1" stop-color="#d9d6d2"/></linearGradient>
<linearGradient id="${p}-far2" x2="0" y2="1"><stop offset="0" stop-color="#a97f86"/><stop offset="1" stop-color="#f0cfb2"/></linearGradient>
<linearGradient id="${p}-riv" x2="0" y2="1"><stop offset="0" stop-color="#d4f0ea"/><stop offset=".3" stop-color="#6fc3c4"/><stop offset=".7" stop-color="#2f93a0"/><stop offset="1" stop-color="#1c6b7d"/></linearGradient>
<linearGradient id="${p}-fal" x2="0" y2="1"><stop offset="0" stop-color="#ffffff"/><stop offset="1" stop-color="#cdeceb"/></linearGradient>
<linearGradient id="${p}-ray" gradientUnits="userSpaceOnUse" x1="268" y1="190" x2="225" y2="410"><stop offset="0" stop-color="#fff3c0" stop-opacity=".55"/><stop offset="1" stop-color="#fff3c0" stop-opacity="0"/></linearGradient>
<filter id="${p}-bl" x="-50%" y="-80%" width="200%" height="260%"><feGaussianBlur stdDeviation="9"/></filter></defs>`;
const SUN = (p, x, y) => `<circle cx="${x}" cy="${y}" r="150" fill="url(#${p}-sun)"/><circle cx="${x}" cy="${y}" r="17" fill="#fffdf0"/>`;
const HAZE = "#f3d9c0";
/** 天空、遠山、遠處的樹林。 */
const far = (p) => {
  const haze = HAZE; let s = `<rect width="390" height="624" fill="url(#${p}-sky)"/>
<g fill="#fff" opacity=".7"><path d="M26 168q8-12 22-8q8-14 24-6q14-2 18 9q16 0 20 7q-40 5-84-2z"/><path d="M300 128q7-9 17-6q9-9 20-2q10 0 13 8q-26 4-50 0z" opacity=".8"/></g>
<path d="M-5 300V232L34 196 58 214 104 172 138 206 168 190 210 236 246 212 292 180 330 214 362 190 400 216V330H-5Z" fill="url(#${p}-far)"/>
<path d="M104 172L138 206 130 214 116 202 108 216 98 196 84 208 80 194ZM292 180L330 214 318 218 302 204 292 216 284 200 268 206 266 198Z" fill="#ffe9cf" opacity=".28"/>
<path d="M-5 350V270Q40 232 84 250T160 262Q196 292 232 268T310 240Q352 236 400 262V350Z" fill="url(#${p}-far2)"/>
<ellipse cx="200" cy="296" rx="190" ry="17" fill="#fff6e6" opacity=".8" filter="url(#${p}-bl)"/>`;
  s += hill(line([[-10, 268], [60, 276], [130, 316], [190, 352], [232, 352], [290, 306], [350, 272], [400, 262]]), -8, 400, 4, 8.5, 11, haze, .5, 3);
  s += `<path d="M-5 300L60 312 130 350 190 384V440H-5ZM400 296L350 306 290 340 226 384V440H400Z" fill="#b9785f"/><ellipse cx="200" cy="352" rx="150" ry="15" fill="#fff4e0" opacity=".75" filter="url(#${p}-bl)"/>`;
  return s;
};
/** 瀑布、兩邊的山坡、溪流。 */
const valley = (p) => {
  const R = rng(7), haze = HAZE; let s = "";
  // 瀑布和後面的岩壁
  s += `<path d="M146 388L158 366 172 360 180 348 196 343 214 344 226 352 236 350 246 366 260 384 268 430H140Z" fill="#96796a"/><path d="M158 366L172 360 176 392 160 420ZM226 352L236 350 244 372 236 410 228 380Z" fill="#b2937c"/><path d="M176 380L182 420M228 372L234 414M222 356l4 12" stroke="#6b574f" stroke-width="2"/><path d="M190 347Q203 343 214 347Q218 384 222 424H182Q188 384 190 347Z" fill="url(#${p}-fal)"/><path d="M196 350Q194 388 190 420M203 348Q203 386 202 420M209 350Q212 386 214 418" stroke="#9fd3d6" stroke-width="1.300" fill="none" opacity=".8"/>`;
  s += hill(line([[-10, 314], [50, 330], [110, 366], [160, 404], [184, 430]]), -8, 180, 6, 11, 15, haze, .22, 11);
  s += hill((x) => (x < 226 ? null : line([[226, 428], [256, 396], [300, 350], [350, 322], [400, 308]])(x)), 228, 402, 6, 11, 15, haze, .22, 12);
  // 溪流
  const bank = hill(line([[-10, 436], [70, 436], [130, 446], [170, 452]]), -6, 168, 3, 12, 15, haze, .1, 61) + hill((x) => (x < 238 ? null : line([[238, 450], [290, 440], [400, 430]])(x)), 244, 400, 3, 12, 15, haze, .1, 62);
  s += `<path d="M-5 400L110 420 176 432 190 470 60 630H-5ZM400 400L300 416 232 432 226 470 340 630H400Z" fill="#8a3f2c"/><path d="M-5 470L96 480 150 482 70 630H-5ZM400 470L290 476 252 478 330 630H400Z" fill="#7a5236"/><path d="M-5 540Q40 520 82 536L62 630H-5ZM400 540Q350 520 312 540L340 630H400Z" fill="#966a3f"/>${bank}<path d="M178 422Q204 414 228 422Q236 446 262 470Q322 510 352 630H52Q62 548 122 496Q176 462 178 422Z" fill="url(#${p}-riv)"/><ellipse cx="203" cy="424" rx="34" ry="8" fill="#fff" opacity=".8" filter="url(#${p}-bl)"/>`;
  for (let i = 0; i < 46; i++) { const t = Math.pow(R(), .8), y = 432 + t * 178, half = 18 + t * 118, x = 203 + (R() - .5) * 1.75 * half, w = 7 + t * 24 * R() + 4; s += `<path d="M${f(x - w)} ${f(y)}q${f(w * .5)} ${f(-2 - t * 2)} ${f(w)} 0t${f(w)} 0" stroke="${R() < .6 ? "#ffffff" : "#ffd9a0"}" stroke-opacity="${f(.35 + R() * .4)}" stroke-width="${f(1 + t * 1.1)}" fill="none" stroke-linecap="round"/>`; }
  return s;
};
const bridge = (p) => {
  let s = "";
  // 吊橋
  const TX = [46, 344], top = 296, deck = (x) => 394 + 15 * (1 - ((x - 195) / 149) ** 2), cab = (x) => 384 - 82 * (1 - (1 - ((x - 195) / 149) ** 2)) ; let hang = "";
  for (let x = 60; x < 340; x += 10.300) hang += `M${f(x)} ${f(cab(x))}V${f(deck(x))}`;
  const curve = (fn, dy = 0) => { let d = ""; for (let x = 46; x <= 344.1; x += 14.9) d += `${d ? "L" : "M"}${f(x)} ${f(fn(x) + dy)}`; return d; };
  s += `<path d="${hang}" stroke="#fff3dc" stroke-width="1.100"/><path d="${curve(cab)}" stroke="#7c1f16" stroke-width="3.600" fill="none"/><path d="${curve(cab, -.8)}" stroke="#f3a27a" stroke-width="1" fill="none"/><path d="M46 302L-10 352M344 302L400 352" stroke="#7c1f16" stroke-width="3.200"/>`;
  s += walker(214, f(deck(214)), "#f4c542", "#3d7d78", "#2f5d73", 1.25) + walker(190, f(deck(190)), "#fff3e2", "#c8452b", "#c8452b", 1.15);
  s += `<path d="${curve(deck, -10)}" stroke="#c63a22" stroke-width="1.800" fill="none"/><path d="${curve(deck, -5)}" stroke="#c63a22" stroke-width="1.200" fill="none"/><path d="M-10 394L46 394M344 394H400" stroke="#8e5a34" stroke-width="7"/><path d="${curve(deck, 1)}" stroke="#a86a3c" stroke-width="5" fill="none"/><path d="${curve(deck, 4.500)}" stroke="#5f2f1e" stroke-width="2.600" fill="none"/><path d="${curve(deck, .5)}" stroke="#e0ab72" stroke-width="2" fill="none" stroke-dasharray="5 1.600"/>`;
  for (const x of TX) s += `<g><path d="M${x - 11} 440L${x - 8} 292H${x - 2}V440ZM${x + 11} 440L${x + 8} 292H${x + 2}V440Z" fill="#c93a22"/><path d="M${x + 8} 292H${x + 5}V440H${x + 11}ZM${x - 2} 292h-2.200V440h2.200Z" fill="#ef7248"/><path d="M${x - 12} 300H${x + 12}V307H${x - 12}ZM${x - 11} 345H${x + 11}V350H${x - 11}Z" fill="#a82b18"/><path d="M${x - 11} 293Q${x} 283 ${x + 11} 293L${x + 14} 297H${x - 14}Z" fill="#7c1f16"/><path d="M${x - 8} 310L${x + 8} 343M${x + 8} 310L${x - 8} 343" stroke="#a82b18" stroke-width="1.800"/></g>`;
  return s;
};
const beams = (p) => `<path d="M262 190L70 400 128 430ZM268 190L186 440 250 440ZM274 196L320 420 366 380Z" fill="url(#${p}-ray)" opacity=".55"/>`;
/** 近的兩岸、石頭、地上的落葉。 */
const shore = (p, more = "") => {
  const R = rng(7), haze = HAZE; let s = "";
  // 前面兩岸
  s += hill(line([[-10, 424], [40, 436], [84, 462], [112, 490]]), -12, 100, 5, 17, 24, haze, .04, 21) + hill((x) => (x < 288 ? null : line([[288, 480], [316, 452], [360, 432], [402, 424]])(x)), 296, 408, 5, 17, 24, haze, .04, 22);
  for (const [x, y, w, h] of [[118, 512, 46, 24], [92, 540, 58, 34], [278, 498, 40, 22], [306, 528, 62, 36], [216, 470, 24, 12], [176, 524, 30, 14], [66, 584, 74, 42], [330, 584, 84, 46], [240, 562, 40, 20]]) s += `<ellipse cx="${x}" cy="${y + 2}" rx="${w * .58}" ry="${h * .18}" fill="#eafaf6" opacity=".75"/>` + rock(x, y, w, h, "#6d6468", "#a79c98", R);
  s += more;
  for (let i = 0; i < 90; i++) { const l = i % 2, y = 520 + R() * 76, w = 78 - (y - 520) * .25; s += leaf(p, l ? R() * w : 390 - R() * w, y, 4 + R() * 5, R() * 360, ramp(PAL, .25 + R() * .75), { sq: .55 }); }
  for (const [x, y, z] of [[108, 494, 6], [84, 512, 8], [300, 496, 8], [318, 504, 7], [60, 548, 10], [340, 544, 10], [238, 545, 6], [180, 548, 8], [212, 586, 9], [150, 574, 8], [268, 580, 8], [204, 500, 5]]) s += leaf(p, x, y, z, R() * 360, ramp(PAL, .4 + R() * .6), { v: 1, sq: .62 });
  return s;
};
/** 左上、右上的楓枝。 */
const twigs = (p) => {
  let s = "";
    s += `<path d="M-6 92Q34 112 62 148Q74 160 84 176M28 110Q60 112 96 128M-6 176Q12 180 24 194" stroke="#4b231b" stroke-width="5" fill="none" stroke-linecap="round"/><path d="M400 78Q350 92 322 126Q314 134 312 142M362 88Q350 86 336 94" stroke="#4b231b" stroke-width="5" fill="none" stroke-linecap="round"/>`;
    s += canopy(p, [[0, 60, 46, 54], [30, 116, 50, 34], [74, 158, 30, 28], [10, 186, 34, 34], [92, 130, 20, 13], [86, 176, 16, 18]], { n: 270, s: [9, 16], pal: PAL, seed: 31 });
    s += canopy(p, [[390, 50, 44, 50], [362, 104, 44, 30], [316, 130, 28, 22], [334, 94, 18, 12], [392, 158, 26, 32]], { n: 200, s: [9, 16], pal: ["#8d2a10", "#c8441a", "#ee7a22", "#ffae38", "#ffd668"], seed: 32 });
  return s;
};
const gate = `${DEFS("g")}<rect width="390" height="624" fill="url(#g-sky)"/>${SUN("g", 268, 196)}${far("g").replace(/^<rect[^>]*>/, "")}${valley("g")}${bridge("g")}${beams("g")}${dHut("hg")}${shore("g", `<path d="M-5 512Q70 498 150 516L120 540H-5Z" fill="#7a5236"/><g transform="translate(-106 266) scale(.56)">${house("hg")}</g>${steam("hg", [[150, 520, 110, 12, .8], [126, 524, 84, 10, .7], [22, 420, 70, 9, .7]])}`)}${twigs("g")}`;
/** 首頁：同一片山谷，只看中間那一段。沒有溪的那一塊左右翻面一直接下去，中間再疊上溪、瀑布、吊橋，兩邊淡淡地接起來。 */
const SEE = "scale(.9182) translate(0 -217)";
const back = `${DEFS("b")}<g transform="${SEE}">${far("b")}<path d="M-5 376H395V640H-5Z" fill="#8a3f2c"/>${hill(line([[-10, 314], [90, 334], [195, 352], [300, 332], [400, 312]]), -8, 400, 8, 11, 15, HAZE, .22, 11)}${hill(line([[-10, 424], [90, 434], [195, 440], [300, 434], [400, 424]]), -8, 400, 4, 15, 20, HAZE, .06, 21)}</g>`;
const ends = (x0, x1, seed) => hill(line([[x0, 404], [(x0 + x1) / 2, 388], [x1, 404]]), x0, x1, 4, 13, 18, HAZE, .08, seed);
const main = `${DEFS("m")}${dHut("hm")}<defs><linearGradient id="m-edge"><stop offset="0" stop-color="#000"/><stop offset=".09" stop-color="#fff"/><stop offset=".91" stop-color="#fff"/><stop offset="1" stop-color="#000"/></linearGradient><mask id="m-in" maskUnits="userSpaceOnUse" x="-10" y="200" width="410" height="440"><rect x="-4" y="200" width="398" height="440" fill="url(#m-edge)"/></mask></defs><g transform="${SEE}">${SUN("m", 268, 130)}<g mask="url(#m-in)">${valley("m")}</g>${bridge("m")}${beams("m")}${ends(-120, 4, 5)}${ends(386, 510, 6)}<g transform="translate(-18 190) scale(.48)">${house("hm")}</g>${steam("hm", [[88, 372, 70, 8, .8], [176, 384, 80, 9, .7]])}</g>`;
const sides = `${dHut("hs")}<g transform="${SEE}"><g transform="translate(-420 206) scale(.44)">${house("hs")}</g><g transform="translate(520 206) scale(.44)">${house("hs")}</g>${steam("hs", [[-330, 380, 70, 8, .7], [610, 380, 70, 8, .7]])}${ends(-420, -250, 8)}${ends(520, 700, 9)}</g>`.replaceAll("translate(-420 206)", "translate(-430 190)").replaceAll("translate(520 206)", "translate(510 190)");
const plot = `<defs>${leafDefs("p")}<linearGradient id="p-bg" x2="1" y2="1"><stop offset="0" stop-color="#FFE9C4"/><stop offset="1" stop-color="#FFD3A6"/></linearGradient></defs><rect width="358" height="143" fill="url(#p-bg)"/><path d="M0 118Q60 96 130 112T260 106T358 114V143H0Z" fill="#F4A766" opacity=".45"/><path d="M0 128Q80 112 170 126T358 124V143H0Z" fill="#E98345" opacity=".45"/>${[[150, 133, 8, 70, .6], [214, 137, 9, 200, .9], [286, 132, 8, 30, .5], [330, 137, 9, 140, .7]].map(([x, y, z, r, t]) => leaf("p", x, y, z, r, ramp(PAL, t), { v: 1, sq: .6 })).join("")}`;
const plant = `<defs>${leafDefs("l")}</defs><ellipse cx="50" cy="115" rx="40" ry="7" fill="#8a4a2a"/><ellipse cx="50" cy="113" rx="32" ry="4.5" fill="#a9653c"/><g transform="translate(50 114) scale(.86)">${sap("l")}</g>${leaf("l", 22, 116, 8, 70, "#dc4a1a", { v: 1, sq: .6 })}${leaf("l", 80, 117, 8, 200, "#f6a030", { v: 1, sq: .6 })}`;
const card = `<svg x="0" y="0" width="320" height="200" viewBox="44 -6 320 200">${back.replaceAll("b-", "c-").replaceAll("#b-", "#c-")}${main.replaceAll("m-", "d-")}</svg>`;
export const scene = { gate, back, sides, main, plot, plant, card, acts: {}, skyTop: "#5397C2", low: "#8A3F2C", menu: ["#B93A17", "#3A211A", "#FFE9CF", "#FFF9F0"], menuSee: .2, shareAt: 300 };
