/** 「台北 101 煙火夜」的城市：101、南山廣場、摩天輪、一排排亮著燈的大樓、山坡上看煙火的人。全部自己畫的向量圖，App、短影音、LINE 引導頁、登入頁共用。 */
const n = (v: number): number => Math.round(v * 10) / 10;
/** 看起來隨意、但每次都一樣的數字（0～1）。 */
export const luck = (i: number, k = 12.9898): number => {
  const x = Math.sin((i + 1) * k) * 43758.5453;
  return x - Math.floor(x);
};
const box = (x: number, y: number, w: number, h: number): string => `M${n(x)} ${n(y)}h${n(w)}v${n(h)}h${n(-w)}z`;
/** 上下不一樣寬的一節，中心在 x。a＝下面半寬、b＝上面半寬、k＝只畫中間幾成。 */
const block = (x: number, low: number, top: number, a: number, b: number, from = -1, to = 1): string => `M${n(x + a * from)} ${n(low)}L${n(x + a * to)} ${n(low)}L${n(x + b * to)} ${n(top)}L${n(x + b * from)} ${n(top)}z`;

/** 台北 101：下面的塔座往上收，八節往外張開，最上面是尖塔。腳底中間在 (x, y)，h＝多高。燈的顏色會輪流換（data-x="nglow"）。 */
export function tower(x: number, y: number, h: number, still = false): string {
  const w = h * 0.125;
  const at = (k: number): number => y - h * k;
  const body = (from: number, to: number): string => [block(x, y, at(0.215), w * 0.86, w * 0.56, from, to), ...Array.from({ length: 8 }, (_, i) => block(x, at(0.24 + i * 0.0655), at(0.24 + i * 0.0655 + 0.062), w * 0.43, w * 0.62, from, to)), block(x, at(0.764), at(0.79), w * 0.42, w * 0.42, from, to), block(x, at(0.79), at(0.84), w * 0.28, w * 0.38, from, to), block(x, at(0.84), at(0.875), w * 0.2, w * 0.22, from, to)].join("");
  const rims = Array.from({ length: 8 }, (_, i) => box(x - w * 0.66, at(0.24 + i * 0.0655 + 0.066), w * 1.32, Math.max(0.9, h * 0.0085))).join("") + box(x - w * 0.4, at(0.846), w * 0.8, Math.max(0.7, h * 0.007)) + [0.05, 0.095, 0.14, 0.185].map((k) => box(x - w * (0.84 - k * 1.3), at(k), w * (1.68 - k * 2.6), Math.max(0.5, h * 0.004))).join("");
  const rows = Array.from({ length: 8 }, (_, i) => [0.018, 0.034, 0.05].map((k) => box(x - w * (0.42 + k * 2.4), at(0.24 + i * 0.0655 + k), w * (0.84 + k * 4.8), Math.max(0.4, h * 0.0028))).join("")).join("");
  return `<g><path d="${block(x, at(0.875), at(1), w * 0.09, w * 0.02)}${body(-1, 1)}" fill="#1D4A62"/><path d="${body(-1, -0.42)}" fill="#12304A"/><path d="${body(-0.3, 0.18)}" fill="#4F96A8"/><path d="${body(0.18, 0.5)}" fill="#347387"/><path d="${rows}" fill="#FFE9B0" opacity=".5"/><g${still ? "" : ' data-x="nglow"'} color="#FFC85A"><path d="${rims}" fill="currentColor"/><circle cx="${n(x)}" cy="${n(at(0.226))}" r="${n(w * 0.19)}" fill="currentColor"/><circle cx="${n(x)}" cy="${n(at(1))}" r="${n(h * 0.045)}" fill="currentColor" opacity=".28"/></g><path d="${box(x - w * 0.06, at(0.226) - w * 0.06, w * 0.12, w * 0.12)}" fill="#12304A"/><circle cx="${n(x)}" cy="${n(at(1))}" r="${n(Math.max(0.9, h * 0.011))}" fill="#fff"/></g>`;
}
/** 南山廣場：101 旁邊那一棟，像兩隻合起來的手。 */
export const nanshan = (x: number, y: number, h: number): string => {
  const w = h * 0.17;
  const wins = Array.from({ length: 15 }, (_, i) => [-0.52, -0.2, 0.16, 0.46].filter((_, k) => luck(i * 7 + k) > 0.38).map((k) => box(x + w * k, y - h * (0.07 + i * 0.055), w * 0.17, h * 0.017)).join("")).join("");
  return `<path d="M${n(x - w * 0.9)} ${n(y)}L${n(x - w * 0.66)} ${n(y - h * 0.86)}Q${n(x - w * 0.4)} ${n(y - h * 0.95)} ${n(x)} ${n(y - h)}Q${n(x + w * 0.36)} ${n(y - h * 0.94)} ${n(x + w * 0.62)} ${n(y - h * 0.82)}L${n(x + w * 0.9)} ${n(y)}z" fill="#2B4680"/><path d="M${n(x)} ${n(y)}V${n(y - h)}Q${n(x + w * 0.36)} ${n(y - h * 0.94)} ${n(x + w * 0.62)} ${n(y - h * 0.82)}L${n(x + w * 0.9)} ${n(y)}z" fill="#3F639E"/><path d="${wins}" fill="#FFE3A8" opacity=".8"/>`;
};
/** 摩天輪，慢慢轉。 */
export const wheel = (x: number, y: number, r: number, still = false): string => {
  const C = ["#FF6F91", "#FFD66B", "#6FE3FF", "#C59BFF"];
  const spot = (i: number): [number, number] => [Math.cos((i / 12) * Math.PI * 2) * r, Math.sin((i / 12) * Math.PI * 2) * r];
  return `<g transform="translate(${n(x)} ${n(y)})"><path d="M0 0L${n(-r * 0.5)} ${n(r * 1.32)}M0 0L${n(r * 0.5)} ${n(r * 1.32)}" stroke="#A796DD" stroke-width="${n(Math.max(1, r / 14))}"/><g${still ? "" : ' data-x="nspin"'}><circle r="${r}" fill="none" stroke="#E9E2FF" stroke-width="${n(Math.max(0.8, r / 22))}"/><circle r="${n(r * 0.6)}" fill="none" stroke="#E9E2FF" stroke-width="${n(Math.max(0.6, r / 30))}" opacity=".6"/>${C.map((c, k) => `<path d="${[0, 4, 8].map((j) => `M0 0L${spot(j + k).map(n).join(" ")}`).join("")}" stroke="${c}" stroke-width="${n(Math.max(0.7, r / 26))}"/>${[0, 4, 8].map((j) => `<circle cx="${n(spot(j + k)[0])}" cy="${n(spot(j + k)[1])}" r="${n(Math.max(1.3, r / 10))}" fill="${c}"/>`).join("")}`).join("")}</g></g>`;
};
/** 一整排大樓。base＝地面、tall＝最高多高、hole＝101 站的地方留矮一點。窗戶分四組，三組會輪流暗一下。 */
export function skyline(from: number, to: number, base: number, tall: number, wide: number, fill: string, seed: number, lit = 0.5, still = false): string {
  let walls = "";
  /** 一格窗戶多大：畫成很短的粗線，字數是畫方塊的一半。 */
  const pane = Math.max(1.6, wide * 0.14);
  const r = pane < 2.4 ? n : Math.round;
  const wins = ["", "", "", ""];
  for (let x = from, i = seed; x < to; i++) {
    const w = wide * (0.7 + luck(i) * 0.9);
    const h = tall * (0.38 + luck(i, 78.233) * 0.62);
    walls += box(x, base - h, w + 0.4, h);
    const kind = luck(i, 39.425);
    if (kind > 0.82) walls += box(x + w * 0.45, base - h - tall * 0.13, Math.max(0.8, w * 0.07), tall * 0.13);
    else if (kind > 0.6) walls += box(x + w * 0.2, base - h - tall * 0.05, w * 0.6, tall * 0.05);
    const s = pane;
    if (lit) for (let yy = base - h + s * 1.6; yy < base - s * 1.4; yy += s * 2.3) for (let xx = x + s; xx < x + w - s * 1.1; xx += s * 1.9) if (luck(i * 57 + xx * 3.1 + yy * 7.7) < lit) wins[Math.floor(luck(xx * 5.3 + yy * 1.7 + i) * 4)] += `M${r(xx)} ${r(yy)}h${r(s)}`;
    x += w;
  }
  return `<path d="${walls}" fill="${fill}"/>${wins.map((d, k) => (d ? `<path d="${d}" stroke-width="${n(pane * 1.1)}" stroke="${["#FFD58A", "#FFF0C8", "#FFC06A", "#BFE6FF"][k]}"${k && !still ? ` data-x="nb${k}"` : ""} opacity=".85"/>` : "")).join("")}`;
}
/** 一個人的背影，腳底在 (x, y)，身高大約 68×s。up＝舉起手、kid 坐在肩膀上、phone 舉手機、pair 靠在一起的兩個人。 */
function person(x: number, y: number, s: number, kind: string): string {
  const P = (a: number, b: number): string => `${n(x + a * s)} ${n(y + b * s)}`;
  const head = (a: number, b: number, r: number): string => `M${P(a - r, b)}a${n(r * s)} ${n(r * s)} 0 1 0 ${n(2 * r * s)} 0a${n(r * s)} ${n(r * s)} 0 1 0 ${n(-2 * r * s)} 0z`;
  if (kind === "pair") return [-9, 9].map((d) => `${head(d * 0.86, -44 + (d < 0 ? 3 : 0), 7)}M${P(d - 9, 4)}Q${P(d - 11, -32)} ${P(d, -36)}Q${P(d + 11, -32)} ${P(d + 9, 4)}z`).join("");
  const arm = (d: number, up: boolean): string => (up ? `M${P(d * 5, -50)}L${P(d * 13, -76)}L${P(d * 18, -74)}L${P(d * 10, -44)}z` : `M${P(d * 6, -51)}Q${P(d * 15, -44)} ${P(d * 13, -24)}L${P(d * 8.5, -25)}Q${P(d * 10, -38)} ${P(d * 5, -42)}z`);
  const one = `${head(0, -62, 7)}M${P(-8, 4)}L${P(-9, -48)}Q${P(0, -57)} ${P(9, -48)}L${P(8, 4)}z`;
  if (kind === "ride") return one + arm(-1, true) + arm(1, true) + person(x, y - 56 * s, s * 0.52, "up");
  if (kind === "phone") return `${one}${arm(1, true)}${arm(-1, false)}M${P(9, -92)}h${n(11 * s)}v${n(18 * s)}h${n(-11 * s)}z`;
  return one + arm(-1, kind === "up") + arm(1, kind === "up");
}
const FOLKS: readonly [number, number, string][] = [[0.045, 0.94, "up"], [0.115, 0.86, "stand"], [0.175, 0.56, "up"], [0.235, 0.96, "stand"], [0.35, 0.92, "ride"], [0.475, 1.08, "pair"], [0.6, 0.9, "phone"], [0.67, 0.98, "stand"], [0.735, 0.54, "up"], [0.835, 1, "pair"], [0.915, 0.88, "up"], [0.975, 0.96, "stand"]];
/** 山坡上的一群人：from～to 每 390 寬重複一組（手機看到的是中間那一組）。y＝山坡多高。 */
export const crowd = (from: number, to: number, y: number, s: number, rim = "#FFB07A"): string => {
  let d = "";
  let phones = "";
  for (let x0 = Math.floor(from / 390) * 390; x0 < to; x0 += 390)
    for (const [k, size, kind] of FOLKS) {
      const x = x0 + k * 390;
      if (x < from || x > to) continue;
      d += person(x, y, size * s, kind);
      if (kind === "phone") phones += `M${n(x + 10.4 * size * s)} ${n(y - 90.5 * size * s)}h${n(8.2 * size * s)}v${n(14 * size * s)}h${n(-8.2 * size * s)}z`;
    }
  return `<path d="${d}" fill="#0B0820" stroke="${rim}" stroke-width="${n(Math.max(0.5, s))}" stroke-opacity=".55" paint-order="stroke"/><path d="${phones}" fill="#BFE6FF"/>`;
};
/** 河上的倒影：幾條短短的亮線。 */
export const river = (from: number, to: number, y: number, h: number): string => {
  const C = ["#FFD58A", "#FF8AB0", "#8FE8FF"];
  const d = ["", "", ""];
  for (let i = 0; i < (to - from) / 7; i++) d[i % 3] += box(from + luck(i) * (to - from), y + 1.5 + luck(i, 78.233) * (h - 3), 5 + luck(i, 39.425) * 16, 1.1);
  return `<path d="${box(from, y, to - from, h)}" fill="#1B1650"/>${d.map((x, k) => `<path d="${x}" fill="${C[k]}" opacity=".4"/>`).join("")}`;
};
