/** 引導頁的花草樹木（全部用程式畫，沒有圖檔）。每一種植物的原點都在「根部」，往上長。三種主題各用各的，只有青草共用。 */

const parse = (c: string) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
/** 兩個顏色混合：k＝0 是 a、k＝1 是 b。 */
export const mix = (a: string, b: string, k: number) => {
  const y = parse(b);
  return `#${parse(a).map((v, i) => Math.round(v + (y[i]! - v) * k).toString(16).padStart(2, "0")).join("")}`;
};
export const n1 = (v: number) => Math.round(v * 10) / 10;
/** 固定的亂數：每次打開花草的位置都一樣。 */
export function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

export type Plants = ReturnType<typeof makePlants>;

/** 深色版（夜晚）把同一套顏色壓暗、偏夜藍，不另外配一套色。 */
export function makePlants(dark: boolean) {
  /** 葉子 */ const G = (c: string) => (dark ? mix(c, "#06232A", 0.5) : c);
  /** 花、果 */ const F = (c: string) => (dark ? mix(c, "#17304A", 0.2) : c);
  /** 木頭、陶盆 */ const W = (c: string) => (dark ? mix(c, "#0A2026", 0.42) : c);
  /** 草地、山丘 */ const H = (c: string) => (dark ? mix(c, "#06232A", 0.62) : c);
  const g1 = G("#4E9A4F");
  const g2 = G("#3B7F43");
  const g3 = G("#79B85A");
  const g4 = G("#2F6B3B");

  const petals = (c: string, count: number, rx: number, ry: number, d: number, turn = 0) =>
    Array.from({ length: count }, (_, i) => `<ellipse cy="${-d}" rx="${rx}" ry="${ry}" fill="${F(c)}" transform="rotate(${n1(turn + (i * 360) / count)})"/>`).join("");
  const at = (list: number[][], draw: (i: number) => string) => list.map(([x, y], i) => `<g transform="translate(${x} ${y})">${draw(i)}</g>`).join("");
  const blob = (w: number, h: number, fill: string) =>
    `<path d="M${-w} 0C${-w * 1.15} ${-h * 0.5} ${-w * 0.8} ${-h * 0.85} ${-w * 0.45} ${-h * 0.8}C${-w * 0.25} ${-h * 1.15} ${w * 0.3} ${-h * 1.15} ${w * 0.45} ${-h * 0.82}C${w * 0.85} ${-h * 0.85} ${w * 1.15} ${-h * 0.45} ${w} 0Q0 ${h * 0.24} ${-w} 0Z" fill="${fill}"/>`;
  const leafAt = (x: number, y: number, a: number, s: number, c: string) => `<path d="M0 0C6-5 7-14 0-20C-7-14-6-5 0 0Z" fill="${c}" transform="translate(${x} ${y}) rotate(${a}) scale(${s})"/>`;
  const grass = () => [-9, -5, 0, 4, 9].map((x, i) => `<path d="M${n1(x * 0.4 - 1.6)} 0Q${n1(x * 0.6)} -10 ${x} ${-16 - (i % 3) * 5}Q${n1(x * 0.8 + 1)} -8 ${n1(x * 0.4 + 1.8)} 0Z" fill="${i % 2 ? g1 : g3}"/>`).join("");
  const pot = (top: string) => `<path d="M-15-24H15L11 0H-11Z" fill="${W("#C9764A")}"/><rect x="-18" y="-30" width="36" height="8" rx="3" fill="${W("#DB8A5C")}"/><g transform="translate(0 -29)">${top}</g>`;

  // ---- 綠櫻桃（果子是綠色的，不是紅色） ----
  /** 一顆綠櫻桃，原點在果子中心。 */
  const fruit = (r = 5) =>
    `<circle r="${r}" fill="${F("#8CC63A")}"/><path d="M${n1(-r * 0.75)} ${n1(r * 0.55)}A${r} ${r} 0 0 0 ${n1(r * 0.95)} ${n1(r * 0.25)}A${n1(r * 1.3)} ${n1(r * 1.3)} 0 0 1 ${n1(-r * 0.75)} ${n1(r * 0.55)}Z" fill="${F("#66A128")}"/><ellipse cx="${n1(-r * 0.32)}" cy="${n1(-r * 0.36)}" rx="${n1(r * 0.3)}" ry="${n1(r * 0.22)}" fill="${F("#EDF8B8")}"/>`;
  /** 一對綠櫻桃，原點在果梗頂端，往下垂。 */
  const cherries = (s = 1) =>
    `<g transform="scale(${s})"><path d="M0 0C-1 5-5 8-6 12M0 0C2 6 5 9 6 14" stroke="${G("#3E7A35")}" stroke-width="1.4" fill="none"/>${leafAt(0, 1, 74, 0.55, g3)}<g transform="translate(-6 16)">${fruit()}</g><g transform="translate(6 18)">${fruit()}</g></g>`;
  const cherryTree = (big = true) =>
    `<path d="M-7 0C-5-20-6-38-3-58H4C5-38 6-20 8 0Z" fill="${W("#8A5E3B")}"/><path d="M-1-40L-22-62M1-44L22-64" stroke="${W("#8A5E3B")}" stroke-width="4"/><circle cx="-25" cy="-68" r="24" fill="${G("#3F8A48")}"/><circle cx="25" cy="-70" r="25" fill="${G("#47954D")}"/><circle cx="-9" cy="-94" r="26" fill="${G("#4E9E50")}"/><circle cx="16" cy="-96" r="22" fill="${G("#56A756")}"/><circle cx="0" cy="-76" r="22" fill="${G("#4A984E")}"/>` +
    (big
      ? at([[-36, -82], [-13, -108], [12, -112], [35, -88], [-20, -78], [19, -84], [0, -94], [-28, -100], [30, -104]], (i) => cherries(1.12 + (i % 3) * 0.1))
      : at([[-26, -72], [-6, -98], [20, -84], [2, -70], [30, -66]], () => `<circle r="5" fill="${F("#A9D64F")}"/>`));
  /** 矮櫻桃叢：葉子裡垂著綠櫻桃。 */
  const cherryBush = () => blob(31, 38, g2) + blob(24, 28, g1) + leafAt(-16, -26, -40, 0.9, g3) + leafAt(14, -28, 38, 0.9, g3) + leafAt(0, -30, 6, 0.85, g3) + at([[-17, -30], [3, -37], [19, -27], [-5, -19]], (i) => cherries(0.92 + (i % 2) * 0.12));
  /** 一枝直立的櫻桃枝。 */
  const cherrySprig = () => `<path d="M0 0C2-16-2-32 1-50" stroke="${W("#8A5E3B")}" stroke-width="2.4" fill="none"/>${leafAt(0, -14, -62, 0.8, g1)}${leafAt(0, -22, 60, 0.85, g3)}${leafAt(0, -34, -52, 0.8, g3)}${leafAt(1, -40, 50, 0.75, g1)}${leafAt(1, -48, 4, 0.75, g1)}<g transform="translate(-8 -32)">${cherries(0.74)}</g><g transform="translate(9 -40)">${cherries(0.74)}</g>`;
  /** 一籃剛採下來的綠櫻桃。 */
  const basket = () =>
    `<path d="M-15-26C-15-52 15-52 15-26" stroke="${W("#A87443")}" stroke-width="3" fill="none"/>${at([[-12, -27], [-4, -29], [5, -28], [13, -27], [-8, -34], [1, -36], [9, -34]], () => fruit(5.4))}<path d="M-20-25H20L15 0H-15Z" fill="${W("#C08A54")}"/><path d="M-18-17H18M-17-9H17M-9-25L-7 0M9-25L7 0M0-25V0" stroke="${W("#9A6838")}" stroke-width="1.6" fill="none"/><rect x="-22" y="-28" width="44" height="6" rx="3" fill="${W("#D9A76C")}"/>`;

  // ---- 紫錐花 ----
  /** 花頭：花瓣往下垂，中間是橘褐色、刺刺的圓錐。 */
  const coneHead = (c: string) => {
    const back = [-58, -34, -12, 12, 34, 58].map((a) => `<path d="M0 0C5 6 5 17 0 22C-5 17-5 6 0 0Z" fill="${F(mix(c, "#5B1F63", 0.22))}" transform="translate(${n1(a / 12)} -1) rotate(${n1(-a * 1.12)})"/>`).join("");
    const face = [-72, -46, -22, 0, 22, 46, 72].map((a) => `<path d="M0 0C5.4 6 5 18 1 23L0 21.5L-1 23C-5 18-5.4 6 0 0Z" fill="${F(c)}" transform="translate(${n1(a / 11)} 0) rotate(${n1(-a)})"/>`).join("");
    const spikes = [[-7, -3], [-3.5, -3.6], [0, -3.8], [3.5, -3.6], [7, -3], [-5.4, -7], [-1.8, -7.8], [1.8, -7.8], [5.4, -7], [-3, -11], [0.4, -11.6], [3.4, -10.8]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="1.25" fill="${F("#F6A93C")}"/>`).join("");
    return `${back}${face}<path d="M-9.6 0C-11-8-6-15 0-15S11-8 9.6 0C5 3-5 3-9.6 0Z" fill="${F("#B4501F")}"/>${spikes}`;
  };
  const coneflower = (c: string, h = 58) =>
    `<path d="M0 0C2 ${-h * 0.4} -2 ${-h * 0.7} 0 ${-h}" stroke="${g1}" stroke-width="3" fill="none"/>${leafAt(0, -h * 0.16, -48, 1.05, g1)}${leafAt(0, -h * 0.3, 50, 1, g3)}${leafAt(0, -h * 0.48, -42, 0.7, g3)}<g transform="translate(0 ${-h - 2})">${coneHead(c)}</g>`;
  /** 三枝高低不一的一叢。 */
  const coneClump = () => `<g transform="translate(-13 0) rotate(-9) scale(.72)">${coneflower("#C46BC0", 50)}</g><g transform="translate(13 0) rotate(9) scale(.74)">${coneflower("#B457B4", 46)}</g><g transform="scale(.84)">${coneflower("#D27FCB", 66)}</g>`;

  // ---- 白杭菊 ----
  /** 花頭：兩層細長白花瓣、鮮黃花心。 */
  const mumHead = (r = 1) => `<g transform="scale(${r})">${petals("#D3E0D0", 13, 2.5, 7.2, 8.8, 14)}${petals("#FFFFFF", 13, 2.3, 6.8, 7.4)}<circle r="4.8" fill="${F("#F2B91F")}"/><circle cx="-.8" cy="-.9" r="3" fill="${F("#FFD957")}"/></g>`;
  const mumLeaf = (x: number, y: number, a: number, s: number, c: string) => `<path d="M0 0C3-2 7-3 7-6C4-6 5-8 8-11C4-11 4-13 4-16C2-15 1-17 0-19C-1-17-2-15-4-16C-4-13-4-11-8-11C-5-8-4-6-7-6C-7-3-3-2 0 0Z" fill="${c}" transform="translate(${x} ${y}) rotate(${a}) scale(${s})"/>`;
  const mum = (h = 36) => `<path d="M0 0C2 ${-h * 0.4} -1 ${-h * 0.7} 0 ${-h}" stroke="${g1}" stroke-width="2.6" fill="none"/>${mumLeaf(0, -6, -58, 0.85, g1)}${mumLeaf(0, -12, 56, 0.8, g3)}<g transform="translate(0 ${-h - 3})">${mumHead()}</g>`;
  /** 一大叢，開滿七朵。 */
  const mumBush = () => blob(28, 30, g2) + blob(21, 21, g1) + at([[-20, -16], [-9, -29], [8, -33], [21, -20], [1, -18], [-10, -9], [13, -8]], (i) => mumHead(0.66 + (i % 3) * 0.07));
  /** 遠方花田裡的一小朵。 */
  const mumDot = (r: number) => `<circle r="${r}" fill="${F("#FFFFFF")}"/><circle r="${n1(r * 0.42)}" fill="${F("#F5C430")}"/>`;
  const coneDot = (r: number) => `<path d="M${-r} ${n1(r * 0.9)}C${-r} ${n1(-r * 0.4)} ${r} ${n1(-r * 0.4)} ${r} ${n1(r * 0.9)}Q0 ${n1(r * 0.3)} ${-r} ${n1(r * 0.9)}Z" fill="${F("#C66FC2")}"/><circle cy="${n1(-r * 0.2)}" r="${n1(r * 0.5)}" fill="${F("#C4622D")}"/>`;

  return { G, F, W, H, g1, g2, g3, g4, grass, pot, cherries, cherryTree, cherryBush, cherrySprig, basket, coneHead, coneflower, coneClump, mumHead, mum, mumBush, mumDot, coneDot };
}
