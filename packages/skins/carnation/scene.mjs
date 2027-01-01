/** 五月「溫馨五月」的風景（杜杜龍 2027-01-01 選的 A 款）：窗外一整片康乃馨花園，窗邊一束送給媽媽的花、一杯熱茶。由 art.mjs 拍成圖檔，不會送到手機。 */
const rng = (s) => () => ((s = (s * 16807) % 2147483647) - 1) / 2147483646;
const f = (n) => +n.toFixed(1);
const at = (x, y, s, r = 0, sx = 1) => `transform="translate(${f(x)} ${f(y)}) rotate(${f(r)}) scale(${+(s * sx).toFixed(3)} ${+s.toFixed(3)})"`;
const lin = (id, stops, d = "0 0 0 1", u = "") => { const [a, b, c, e] = d.split(" "); return `<linearGradient id="${id}" x1="${a}" y1="${b}" x2="${c}" y2="${e}" ${u ? 'gradientUnits="userSpaceOnUse"' : ""}>${st(stops)}</linearGradient>`; };
const rad = (id, stops, d = ".5 .5 .5", u = "") => { const [a, b, r] = d.split(" "); return `<radialGradient id="${id}" cx="${a}" cy="${b}" r="${r}" ${u ? 'gradientUnits="userSpaceOnUse"' : ""}>${st(stops)}</radialGradient>`; };
const st = (s) => s.map(([o, c, a]) => `<stop offset="${o}" stop-color="${c}"${a === undefined ? "" : ` stop-opacity="${a}"`}/>`).join("");
// 平滑曲線
function curve(p, close = false) {
  const n = p.length, g = (i) => close ? p[(i + n) % n] : p[Math.max(0, Math.min(n - 1, i))]; let s = `M${f(p[0][0])} ${f(p[0][1])}`;
  for (let i = 0; i < (close ? n : n - 1); i++) { const a = g(i - 1), b = g(i), c = g(i + 1), d = g(i + 2); s += `C${f(b[0] + (c[0] - a[0]) / 6)} ${f(b[1] + (c[1] - a[1]) / 6)} ${f(c[0] - (d[0] - b[0]) / 6)} ${f(c[1] - (d[1] - b[1]) / 6)} ${f(c[0])} ${f(c[1])}`; }
  return s + (close ? "Z" : "");
}
const blob = (id) => `<filter id="${id}" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6"/></filter>`;
const heart = (r) => `M0 ${f(r)}C${f(-r * .5)} ${f(r * .6)} ${f(-r * 1.05)} ${f(r * .15)} ${f(-r * 1.02)} ${f(-r * .35)}C${f(-r)} ${f(-r * .95)} ${f(-r * .25)} ${f(-r * 1.05)} 0 ${f(-r * .45)}C${f(r * .25)} ${f(-r * 1.05)} ${f(r)} ${f(-r * .95)} ${f(r * 1.02)} ${f(-r * .35)}C${f(r * 1.05)} ${f(r * .15)} ${f(r * .5)} ${f(r * .6)} 0 ${f(r)}Z`;
// 康乃馨的一片花瓣：外緣是鋸齒
function petal(R, half, r) {
  const t = 7, out = [];
  for (let i = 0; i <= t * 2; i++) { const a = -half + 2 * half * i / (t * 2), k = R * ((i % 2 ? 1 : .9) - .1 * Math.abs(a / half) ** 3 + (r() - .5) * .05); out.push([Math.sin(a) * k, -Math.cos(a) * k]); }
  return `M0 0C${f(out[0][0] * .25)} ${f(out[0][1] * .5)} ${f(out[0][0] * .8)} ${f(out[0][1] * .8)} ${f(out[0][0])} ${f(out[0][1])}` + out.slice(1).map(([x, y]) => `L${f(x)} ${f(y)}`).join("") + `C${f(out.at(-1)[0] * .8)} ${f(out.at(-1)[1] * .8)} ${f(out.at(-1)[0] * .25)} ${f(out.at(-1)[1] * .5)} 0 0Z`;
}
const PAL = { p: ["#C93F68", "#F08FA9", "#FFD3DC"], r: ["#8E1535", "#D03455", "#F4778C"], w: ["#E9A9A0", "#FFE3D8", "#FFFAF4"], o: ["#D9653F", "#F9A987", "#FFDCC8"] };
// 正面微俯的康乃馨，半徑 30
function flower(k, id, seed) {
  const r = rng(seed), c = PAL[k]; let s = lin(`${id}0`, [[0, c[2]], [.3, c[1]], [1, c[0]]], "0 -30 0 0", 1) + lin(`${id}1`, [[0, c[2]], [.45, c[1]], [1, c[0]]], "0 -24 0 2", 1) + lin(`${id}2`, [[0, c[2]], [.6, c[1]], [1, c[0]]], "0 -16 0 4", 1), g = "";
  [[30, 9, .48, 0, 0], [25, 8, .5, -1.5, 0], [19.5, 7, .55, -3.5, 1], [14.5, 6, .6, -5, 1], [10, 5, .62, -6, 1], [6.5, 5, .6, -6.5, 2], [3.6, 4, .7, -7, 2]].forEach(([R, n, h, dy, q], l) => { for (let i = 0; i < n; i++) g += `<path d="${petal(R * (.94 + r() * .1), h, r)}" fill="url(#${id}${q})" stroke="${c[0]}" stroke-opacity=".3" stroke-width=".55" transform="translate(0 ${dy}) scale(1 .86) rotate(${f(i * 360 / n + l * 23 + r() * 12)})"/>`; });
  return s + `<g id="${id}">${g}</g>`;
}
// 側面、半開的：下面有綠色花萼
function side(k, id, seed) {
  const r = rng(seed), c = PAL[k]; let g = "";
  [[-62, 25], [62, 25], [-40, 28], [40, 28], [-18, 30], [20, 30], [0, 27], [-28, 21], [28, 21], [-8, 20], [12, 18]].forEach(([a, R]) => g += `<path d="${petal(R, .42, r)}" fill="url(#${id}0)" stroke="${c[0]}" stroke-opacity=".3" stroke-width=".55" transform="rotate(${a})"/>`);
  return lin(`${id}0`, [[0, c[2]], [.45, c[1]], [1, c[0]]], "0 -30 0 0", 1) + `<g id="${id}"><path d="M0 16V60" stroke="#6F9468" stroke-width="2.6"/>${g}<path d="M-7.500 -3C-7 8 -5 17 0 19C5 17 7 8 7.500 -3L4 1 0 -3 -4 1Z" fill="#7FA66F"/><path d="M1 -1C4 6 3 14 0 19C5 17 7 8 7.500 -3L4 1Z" fill="#5E8756"/></g>`;
}
const leaf = (x, y, a, l, c = "#7C9F76") => `<path ${at(x, y, 1, a)} fill="${c}" d="M0 0C${f(l * .13)} ${f(-l * .3)} ${f(l * .1)} ${f(-l * .7)} ${f(-l * .06)} ${f(-l)}C${f(-l * .1)} ${f(-l * .6)} ${f(-l * .09)} ${f(-l * .3)} 0 0Z"/>`;
const defs = (k) => `<defs>${flower("p", k + "p", 11)}${flower("r", k + "r", 29)}${flower("w", k + "w", 47)}${flower("o", k + "o", 71)}${side("p", k + "sp", 5)}${side("r", k + "sr", 7)}
${lin(k + "jug", [[0, "#E8D3C6"], [.25, "#FFFDF8"], [.6, "#FBEFE6"], [1, "#D5B8A9"]], "0 0 1 0")}${lin(k + "sky", [[0, "#BFE0EA"], [.55, "#FDF3D2"], [1, "#FFE7B5"]])}${rad(k + "sun", [[0, "#FFFBE2", 1], [.35, "#FFF0B8", .8], [1, "#FFE9A8", 0]])}${lin(k + "cl", [[0, "#FFF8F0"], [1, "#F6DDD0"]])}${lin(k + "beam", [[0, "#FFF6D6", .6], [1, "#FFF1C4", 0]])}${lin(k + "tea", [[0, "#C9783B"], [1, "#E5A35A"]])}${blob(k + "bl")}<filter id="${k}b2" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter></defs>`;
const use = (id, x, y, s, r = 0) => `<use href="#${id}" ${at(x, y, s, r)}/>`;
// 花束＋白瓷壺：壺底中心在 (0,0)
function bouquet(k) {
  const r = rng(99); let s = `<ellipse cx="14" cy="0" rx="62" ry="9" fill="#9A5B45" opacity=".28" filter="url(#${k}b2)"/>`, g = "";
  for (let i = 0; i < 13; i++) { const a = -78 + i * 13 + r() * 6; g += leaf(0, -112, a, 92 + r() * 34, i % 2 ? "#86A87C" : "#6B9068"); }
  for (let i = 0; i < 15; i++) { const a = (-80 + i * 11.500) * Math.PI / 180, l = 98 + r() * 34, x = Math.sin(a) * l, y = -118 - Math.cos(a) * l; g += `<path d="M0 -112Q${f(x * .4)} ${f(y * .6 - 50)} ${f(x)} ${f(y)}" stroke="#8FAE83" stroke-width="1" fill="none"/>`; for (let j = 0; j < 6; j++) { const u = x + (r() - .5) * 20, v = y + (r() - .5) * 18; g += `<path d="M${f(x * .9)} ${f(y * .95)}L${f(u)} ${f(v)}" stroke="#9DB890" stroke-width=".6"/><circle cx="${f(u)}" cy="${f(v)}" r="${f(1.800 + r())}" fill="#FFFDF6"/><circle cx="${f(u + .4)}" cy="${f(v + .4)}" r=".7" fill="#F3D9A8"/>`; } }
  s += g + use(k + "sp", -72, -196, .78, -38) + use(k + "sr", 76, -190, .78, 42) + use(k + "sp", 8, -234, .78, 4);
  // 壺
  s += `<path d="M37 -88C66 -94 72 -58 54 -42C48 -36 42 -34 39 -32" fill="none" stroke="url(#${k}jug)" stroke-width="8" stroke-linecap="round"/><path d="M-32 -112C-30 -98 -33 -88 -38 -76C-50 -50 -46 -18 -30 -3Q0 5 30 -3C46 -18 50 -50 38 -76C33 -88 30 -98 32 -112Z" fill="url(#${k}jug)"/><path d="M-30 -3Q0 5 30 -3" stroke="#C7A08D" stroke-width="1.500" fill="none"/>
  <path d="M-36 -82Q0 -72 36 -82L38 -74Q0 -63 -38.500 -74Z" fill="#D9526F"/><path d="M-36 -82Q0 -72 36 -82L36.500 -79Q0 -69 -37 -79Z" fill="#F08FA5"/>
  <path d="M-3 -70C-20 -88 -34 -78 -26 -68C-20 -60 -10 -64 -3 -70ZM3 -70C20 -88 34 -78 26 -68C20 -60 10 -64 3 -70Z" fill="#E36A85"/><path d="M-3 -70C-14 -77 -24 -76 -24 -71C-20 -66 -10 -67 -3 -70ZM3 -70C14 -77 24 -76 24 -71C20 -66 10 -67 3 -70Z" fill="#B93755"/><path d="M-3 -68L-15 -38 -8 -41 -4 -34 2 -67ZM2 -67L7 -32 11 -40 18 -37 5 -69Z" fill="#DE5B78"/><rect x="-6" y="-75" width="12" height="11" rx="4" fill="#F08FA5"/><path d="M-36 -52C-38 -36 -34 -20 -27 -12" stroke="#fff" stroke-width="4" stroke-linecap="round" fill="none" opacity=".8"/>`;
  [["w", -26, -214, .88, 8], ["p", 36, -210, .95, 40], ["o", -62, -168, .95, -12], ["r", 2, -184, 1.050, 20], ["w", 66, -166, .92, 60], ["p", -34, -150, 1.120, 70], ["r", -70, -134, .78, 15], ["o", 32, -150, 1.100, 5], ["p", 72, -132, .8, 33], ["r", 2, -126, 1, 50], ["w", -38, -115, .8, 22], ["p", 40, -114, .82, 80]].forEach(([c, x, y, z, a]) => s += `<ellipse cx="${x + 3}" cy="${y + 6}" rx="${29 * z}" ry="${25 * z}" fill="#5B2A2A" opacity=".26" filter="url(#${k}b2)"/>` + use(k + c, x, y, z, a));
  return s;
}
const cup = (k) => `<ellipse cx="6" cy="3" rx="58" ry="10" fill="#9A5B45" opacity=".25" filter="url(#${k}b2)"/><ellipse cy="-3" rx="54" ry="10.500" fill="#F3DDD2"/><ellipse cy="-5" rx="54" ry="10.500" fill="#FFFBF6"/><ellipse cy="-5" rx="51" ry="9.300" fill="none" stroke="#DDB15F" stroke-width="1.300"/><ellipse cy="-5" rx="27" ry="5" fill="#EBCFC2"/>
<path d="M33 -40C56 -46 60 -20 27 -16" fill="none" stroke="#F4E0D6" stroke-width="6"/><path d="M33 -41C55 -46 58 -22 28 -17" fill="none" stroke="#DDB15F" stroke-width="1"/><path d="M-38 -47C-37 -22 -24 -7 -13 -5Q0 -2 13 -5C24 -7 37 -22 38 -47Z" fill="url(#${k}jug)"/><ellipse cy="-47" rx="38" ry="8.500" fill="#FFFDF9" stroke="#DDB15F" stroke-width="1.400"/><ellipse cy="-45.500" rx="33" ry="6.300" fill="url(#${k}tea)"/><path d="M-25 -46Q-10 -50.500 8 -50" stroke="#FBDCA6" stroke-width="1.600" stroke-linecap="round" fill="none"/>
${use(k + "p", -3, -25, .34)}${leaf(5, -22, 70, 15)}${leaf(-10, -22, -75, 15)}<path d="M-8 -58C-16 -70 2 -76 -6 -90M10 -58C2 -72 20 -78 10 -96" fill="none" stroke="#fff" stroke-width="3.500" stroke-linecap="round" opacity=".6" filter="url(#${k}b2)"/>`;
const note = (k) => `<path d="M-38 4L44 6 52 1 -28 -2Z" fill="#9A5B45" opacity=".28" filter="url(#${k}b2)"/><path d="M34 -84L48 -78 48 1 34 3Z" fill="#E9C8B6"/><path d="M-38 -86L34 -84 34 3 -38 1Z" fill="#FFFBF4"/><path d="M-33.500 -81L29.500 -79.300 29.500 -1.500 -33.500 -3.500Z" fill="none" stroke="#E4A6AE" stroke-width="1"/><path d="M-30.500 -78L26.500 -76.500 26.500 -4.500 -30.500 -6.500Z" fill="none" stroke="#E4A6AE" stroke-width=".5"/>${use(k + "sp", -2, -44, .62)}${leaf(-2, -14, -42, 20)}${leaf(-2, -16, 46, 18)}<text x="-2" y="-64" text-anchor="middle" font-family="Noto Serif TC,Serif9,serif" font-size="11" fill="#B23A57">謝謝媽媽</text>`;
const cookies = (k) => { const c = (x, y, a, t) => `<g ${at(x, y, 1, a)}><path d="${heart(12)}" transform="translate(0 3) scale(1.050 .68)" fill="#B9713D"/><path d="${heart(12)}" transform="scale(1.050 .68)" fill="#E9B06F"/><path d="${heart(9)}" transform="scale(1.050 .66)" fill="${t}"/><path d="M-6.500 -3.500Q-5 -5.500 -3 -4.800" stroke="#fff" stroke-width="1.300" stroke-linecap="round" fill="none" opacity=".9"/></g>`; return `<ellipse cx="4" cy="4" rx="40" ry="8" fill="#9A5B45" opacity=".25" filter="url(#${k}b2)"/><ellipse rx="38" ry="10" fill="#F0D5C9"/><ellipse cy="-2" rx="38" ry="10" fill="#FFFBF6"/><ellipse cy="-2" rx="35.500" ry="8.800" fill="none" stroke="#DDB15F"/>` + c(-14, -6, -10, "#F7A9B8") + c(14, -5, 12, "#FFF3E6") + c(0, -13, 3, "#E8758F"); };
// 窗外的花園
function garden(k, x, y, w, h) {
  const r = rng(17); let s = `<rect x="${x}" y="${y}" width="${w}" height="${h}" fill="url(#${k}sky)"/><circle cx="${x + w * .27}" cy="${y + h * .25}" r="${w * .5}" fill="url(#${k}sun)"/><g filter="url(#${k}b2)">`;
  const tree = (cx, cy, R, c, hi) => { for (let i = 0; i < 16; i++) { const a = r() * 6.3, d = Math.sqrt(r()) * R; s += `<circle cx="${f(cx + Math.cos(a) * d)}" cy="${f(cy + Math.sin(a) * d * .8)}" r="${f(R * (.28 + r() * .2))}" fill="${i % 3 ? c : hi}"/>`; } };
  s += `<path d="M${x} ${y + h * .66}Q${x + w * .3} ${y + h * .52} ${x + w * .6} ${y + h * .62}T${x + w} ${y + h * .56}V${y + h}H${x}Z" fill="#CFE0B0"/>`;
  tree(x + w * .88, y + h * .48, h * .17, "#A9C88E", "#C9DDA4"); tree(x + w * .08, y + h * .6, h * .12, "#B7D199", "#D6E5AE"); s += `<rect x="${x + w * .865}" y="${y + h * .55}" width="6" height="${h * .2}" fill="#B79A76"/>`;
  s += `<path d="M${x} ${y + h * .78}Q${x + w * .4} ${y + h * .7} ${x + w} ${y + h * .77}V${y + h}H${x}Z" fill="#A5C583"/>`;
  s += "</g>"; const n = w > 300 ? 7 : 6; for (let j = 0; j < n; j++) { const t = j / (n - 1), yy = y + h * (.7 + t * .22), q = (.1 + t * .17) * (h > 190 ? 1 : .7), m = Math.round(w / (64 * q)); s += `<path d="M${x} ${f(yy)}H${x + w}V${f(yy + h * .08)}H${x}Z" fill="${j % 2 ? "#7FAE6C" : "#8FBC78"}" opacity=".8"/>`; for (let i = 0; i <= m; i++) s += use(k + "prpwo"[(i * 2 + j) % 5], x + (i + (j % 2) * .5) * w / m, yy + (r() - .5) * 3, q, r() * 50 - 25); }
  return s;
}
// 窗簾：上面掛著、中間束起來、下面散開（往左邊收；m=-1 翻面）
function curtain(k, x0, w, y0, ty, y1, tie) {
  let s = ""; const n = 9;
  for (let i = n - 1; i >= 0; i--) { const a = i / n, b = (i + 1.25) / n, X = (t) => x0 + w * t, T = (t) => x0 + tie * (.25 + t * .75), B = (t) => x0 + tie * 1.350 * t; s += `<path d="M${f(X(a))} ${y0}C${f(X(a) + 2)} ${f(y0 + (ty - y0) * .6)} ${f(T(a) + 6)} ${f(ty - 34)} ${f(T(a))} ${ty}C${f(T(a))} ${ty + 24} ${f(B(a))} ${ty + 40} ${f(B(a))} ${y1}H${f(B(b))}C${f(B(b))} ${ty + 40} ${f(T(b))} ${ty + 24} ${f(T(b))} ${ty}C${f(T(b) + 6)} ${f(ty - 34)} ${f(X(b) + 2)} ${f(y0 + (ty - y0) * .6)} ${f(X(b))} ${y0}Z" fill="${i % 2 ? "#FFF9F1" : "#F8D9CD"}" opacity="${i % 2 ? .93 : .9}"/>`; }
  return s + `<path d="M${x0 - 4} ${ty - 7}Q${x0 + tie * .5} ${ty + 5} ${x0 + tie * 1.120} ${ty - 7}V${ty + 4}Q${x0 + tie * .5} ${ty + 16} ${x0 - 4} ${ty + 4}Z" fill="#D9647E"/><path d="M${x0 - 4} ${ty - 7}Q${x0 + tie * .5} ${ty + 5} ${x0 + tie * 1.120} ${ty - 7}V${ty - 4}Q${x0 + tie * .5} ${ty + 8} ${x0 - 4} ${ty - 4}Z" fill="#F2A0B0"/>`;
}
const drift = (seed, W, H, n, o, y0 = 0) => { const r = rng(seed); let s = ""; for (let i = 0; i < n; i++) { const R = 7 + r() * 5, x = ((i * .618) % 1) * W, y = y0 + (i + r() * .8) / n * (H - y0), c = ["#F29BB0", "#F7B9A3", "#E8708C", "#FFC9D3"][i % 4]; s += `<path d="${petal(R, .62, r)}" fill="${c}" opacity="${o}" transform="translate(${f(x)} ${f(y)}) rotate(${f(r() * 360)}) scale(1 ${f(.6 + r() * .4)})"/>`; } return s; };
const G = "c5g";
const stripes = Array.from({ length: 14 }, (_, i) => `<rect x="${i * 28 + 6}" width="12" height="470" fill="#fff" opacity=".28"/>`).join("");
const arch = "M64 452V252A131 131 0 0 1 326 252V452Z", archIn = "M76 444V252A119 119 0 0 1 314 252V444Z";
const gate = `${defs(G)}<defs>${lin(G + "wall", [[0, "#FFF4E3"], [1, "#F9D8C4"]])}${lin(G + "tab", [[0, "#FFF7EE"], [1, "#F6D5C6"]])}<clipPath id="${G}clip"><path d="${archIn}"/></clipPath><clipPath id="${G}tclip"><path d="M0 478H390V624H0Z"/></clipPath></defs>
<rect width="390" height="624" fill="url(#${G}wall)"/>${stripes}
<path d="${arch}" fill="#B98A72" opacity=".3" transform="translate(5 6)" filter="url(#${G}b2)"/><path d="${arch}" fill="#FFFCF7"/><path d="${arch}" fill="none" stroke="#E9CDBB" stroke-width="1.500"/>
<g clip-path="url(#${G}clip)">${garden(G, 76, 130, 238, 316)}<path d="${archIn}" fill="none" stroke="#C59C83" stroke-width="5" opacity=".35"/></g>
<path d="M195 133V446M76 252H314M76 348H314" stroke="#E6CBB9" stroke-width="8"/><path d="M194 133V446M76 251H314M76 347H314" stroke="#FFFCF7" stroke-width="6"/><path d="M195 252L111 168M195 252L279 168" stroke="#FFFCF7" stroke-width="5"/><path d="M155 252A40 40 0 0 1 235 252Z" fill="#FFFCF7" opacity=".5" stroke="#FFFCF7" stroke-width="5"/>
<path d="M12 113H378" stroke="#C79A52" stroke-width="5" stroke-linecap="round"/><path d="M12 112H378" stroke="#F0CF8D" stroke-width="1.600"/><circle cx="10" cy="113" r="6.500" fill="#D7AA60"/><circle cx="380" cy="113" r="6.500" fill="#D7AA60"/>
${curtain(G, 14, 104, 115, 372, 480, 44)}<g transform="translate(390 0) scale(-1 1)">${curtain(G, 14, 104, 115, 372, 480, 44)}</g>
<rect x="44" y="446" width="302" height="12" rx="3" fill="#FFFCF7"/><rect x="44" y="456" width="302" height="5" fill="#DDBBA7"/>
<rect y="470" width="390" height="154" fill="url(#${G}tab)"/><rect y="470" width="390" height="2" fill="#fff"/>
<g clip-path="url(#${G}tclip)" opacity=".75"><path d="M120 480L196 480 250 540 160 540ZM206 480L282 480 352 540 262 540ZM166 546L256 546 320 624 212 624ZM268 546L358 546 440 624 332 624Z" fill="#FFFBE8" filter="url(#${G}b2)"/></g>
<g transform="translate(316 522)">${note(G)}</g><g transform="translate(140 548) scale(1.040)">${bouquet(G)}</g><g transform="translate(300 566) scale(.98)">${cup(G)}</g><g transform="translate(214 572) scale(.86)">${cookies(G)}</g>
<path d="M84 130L190 130 390 430V560Z" fill="url(#${G}beam)" opacity=".5"/><path d="M76 200L76 300 260 600H360Z" fill="url(#${G}beam)" opacity=".45"/>`;
/** 一扇一扇接下去的窗：上面是牆和窗簾桿，中間花園，下面是桌面。 */
const windows = (k) => `${defs(k)}<defs>${lin(k + "tab", [[0, "#FFF7EE"], [1, "#F4CFC0"]])}</defs><rect y="-120" width="358" height="90" fill="#FFF1E0"/><rect y="-38" width="358" height="10" fill="#FFFCF7"/>${garden(k, 0, -28, 358, 174)}<path d="M178 -28V140M0 62H358" stroke="#E6CBB9" stroke-width="9"/><path d="M177 -28V140M0 61H358" stroke="#FFFCF7" stroke-width="7"/><path d="M-4 -44H362" stroke="#C79A52" stroke-width="5"/><path d="M-4 -45H362" stroke="#F0CF8D" stroke-width="1.600"/><g transform="translate(-26 0)">${curtain(k, 14, 74, -44, 96, 150, 30)}</g><g transform="translate(384 0) scale(-1 1)">${curtain(k, 14, 74, -44, 96, 150, 30)}</g><rect y="132" width="358" height="9" fill="#FFFCF7"/><rect y="140" width="358" height="54" fill="url(#${k}tab)"/><path d="M70 146L150 146 190 194H92ZM170 146L250 146 300 194H204Z" fill="#FFFBE8" opacity=".8" filter="url(#${k}b2)"/>`;
const still = (k) => `${defs(k)}<g transform="translate(252 180) scale(.7)">${bouquet(k)}</g><g transform="translate(160 168) scale(.92)">${note(k)}</g><g transform="translate(84 181) scale(.9)">${cup(k)}</g><g transform="translate(168 185) scale(.66)">${cookies(k)}</g>`;
const back = windows("c5b");
const main = still("c5m") + `<path d="M30 0H130L300 194H170Z" fill="url(#c5mbeam)" opacity=".6"/>`;
const sides = `${defs("c5s")}<g transform="translate(-150 178) scale(.62)">${bouquet("c5s")}</g><g transform="translate(-236 182) scale(.7)">${cup("c5s")}</g><g transform="translate(-72 184) scale(.6)">${cookies("c5s")}</g><g transform="translate(560 178) scale(.62)">${bouquet("c5s")}</g><g transform="translate(470 184) scale(.66)">${cup("c5s")}</g><g transform="translate(640 184) scale(.6)">${cookies("c5s")}</g>`;
const plot = `<defs>${lin("c5pbg", [[0, "#FFF1E6"], [1, "#FBD3CF"]])}</defs><rect width="358" height="143" fill="url(#c5pbg)"/><path d="M150 0L220 0 330 143H250ZM236 0L306 0 420 143H346ZM20 0L70 0 180 143H116Z" fill="#fff" opacity=".35"/>`;
const plant = ((P) => `${defs(P)}<defs>${lin(P + "pot", [[0, "#C9734F"], [.3, "#EBA27C"], [1, "#B65C3D"]], "0 0 1 0")}</defs><g transform="translate(-12 -14)"><ellipse cx="62" cy="131" rx="38" ry="4" fill="#9A5B45" opacity=".25"/><path d="M56 96Q50 66 34 50M58 96Q60 60 60 36M60 96Q70 76 86 60" stroke="#6F9468" stroke-width="2.600" fill="none"/>${leaf(52, 80, -58, 30)}${leaf(54, 94, -38, 38, "#6B9068")}${leaf(60, 76, 52, 28)}${leaf(60, 94, 36, 40, "#6B9068")}${leaf(57, 92, -14, 42)}${leaf(66, 86, 66, 28)}${use(P + "p", 33, 48, .66, 10)}${use(P + "w", 90, 58, .6, 30)}${use(P + "r", 60, 38, .76, 50)}<path d="M38 98H84L79 131Q61 135 43 131Z" fill="url(#${P}pot)"/><rect x="34" y="92" width="54" height="11" rx="4" fill="url(#${P}pot)"/><path d="M36 102H86" stroke="#9A4A2F" opacity=".4"/><path d="${heart(7)}" transform="translate(61 117)" fill="#FFF1E6"/></g>`)("c5l");
const card = ((k) => `<svg x="0" y="0" width="320" height="200" viewBox="36 -6 320 200">${windows(k + "w")}</svg>${defs(k)}<g transform="translate(222 186) scale(.74)">${bouquet(k)}</g><g transform="translate(150 190) scale(.66)">${cup(k)}</g>`)("c5c");
const butterfly = `<g transform="translate(13 12)"><path d="M0 0C-4-10-13-11-12-4C-12 0-6 2 0 1C-8 2-10 8-6 9C-2 10 0 5 0 1Z" fill="#F7B9A3"/><path d="M0 0C4-10 13-11 12-4C12 0 6 2 0 1C8 2 10 8 6 9C2 10 0 5 0 1Z" fill="#F9CDBB"/><path d="M0-3V6M0-3L-3-7M0-3L3-7" stroke="#7C4A48" stroke-width="1.200" stroke-linecap="round"/></g>`;
export const scene = { gate, back, sides, main, plot, plant, card, acts: { butterfly }, skyTop: "#FFF1E0", low: "#F4CFC0", menu: ["#C03A5B", "#5A1730", "#FCE0DC", "#FFFAF5"], shareAt: 300, menuSee: .2 };
