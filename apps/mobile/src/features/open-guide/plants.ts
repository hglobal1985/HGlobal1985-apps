/** 引導頁的花草樹木（全部用程式畫，沒有圖檔）。每一種植物的原點都在「根部」，往上長。 */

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
  /** 花 */ const F = (c: string) => (dark ? mix(c, "#17304A", 0.2) : c);
  /** 木頭、陶盆 */ const W = (c: string) => (dark ? mix(c, "#0A2026", 0.42) : c);
  /** 草地、山丘 */ const H = (c: string) => (dark ? mix(c, "#06232A", 0.62) : c);
  const g1 = G("#4E9A4F");
  const g2 = G("#3B7F43");
  const g3 = G("#79B85A");
  const g4 = G("#2F6B3B");

  const petals = (c: string, count: number, rx: number, ry: number, d: number) =>
    Array.from({ length: count }, (_, i) => `<ellipse cy="${-d}" rx="${rx}" ry="${ry}" fill="${F(c)}" transform="rotate(${n1((i * 360) / count)})"/>`).join("");
  const blob = (w: number, h: number, fill: string) =>
    `<path d="M${-w} 0C${-w * 1.15} ${-h * 0.5} ${-w * 0.8} ${-h * 0.85} ${-w * 0.45} ${-h * 0.8}C${-w * 0.25} ${-h * 1.15} ${w * 0.3} ${-h * 1.15} ${w * 0.45} ${-h * 0.82}C${w * 0.85} ${-h * 0.85} ${w * 1.15} ${-h * 0.45} ${w} 0Z" fill="${fill}"/>`;
  const rose = (c: string, r = 8) =>
    `<circle r="${n1(r)}" fill="${F(mix(c, "#8A1F3A", 0.12))}"/><circle cx="${n1(-r * 0.18)}" cy="${n1(-r * 0.15)}" r="${n1(r * 0.74)}" fill="${F(c)}"/><path d="M${n1(-r * 0.45)} ${n1(-r * 0.1)}A${n1(r * 0.45)} ${n1(r * 0.45)} 0 1 1 ${n1(r * 0.1)} ${n1(r * 0.4)}M${n1(-r * 0.15)} ${n1(r * 0.05)}A${n1(r * 0.22)} ${n1(r * 0.22)} 0 1 1 ${n1(r * 0.2)} ${n1(r * 0.05)}" stroke="${F(mix(c, "#ffffff", 0.45))}" stroke-width="${n1(r * 0.15)}" fill="none" stroke-linecap="round"/>`;
  const at = (list: number[][], draw: (i: number) => string) => list.map(([x, y], i) => `<g transform="translate(${x} ${y})">${draw(i)}</g>`).join("");

  const tulip = (c: string) =>
    `<path d="M0 0V-40" stroke="${g1}" stroke-width="3.2" stroke-linecap="round"/><path d="M0-2C-13-8-17-20-15-30C-5-24 0-14 0-2ZM0-2C12-6 15-16 14-24C5-20 0-12 0-2Z" fill="${g1}"/><path d="M-10-54C-11-42-7-36 0-36S11-42 10-54L5-48L0-57L-5-48Z" fill="${F(c)}"/><path d="M0-57C-6-50-6-40 0-36C6-40 6-50 0-57Z" fill="${F(mix(c, "#ffffff", 0.22))}"/>`;
  const daisy = (c: string, center = "#F5C842") =>
    `<path d="M0 0C2-14-1-24 0-34" stroke="${g1}" stroke-width="2.6" fill="none"/><path d="M0-8C-10-10-13-18-12-22C-4-20 0-14 0-8Z" fill="${g1}"/><g transform="translate(0 -38)">${petals(c, 8, 3.4, 7, 7)}<circle r="4.4" fill="${F(center)}"/></g>`;
  const sunflower = () =>
    `<path d="M0 0C3-30-2-50 0-74" stroke="${g1}" stroke-width="4.4" fill="none"/><path d="M0-22C-18-24-25-36-24-42C-10-42 0-34 0-22ZM0-38C16-40 22-50 22-56C8-56 0-48 0-38Z" fill="${g1}"/><g transform="translate(0 -80)">${petals("#F2A92C", 14, 4.6, 11, 14)}${petals("#FFCE45", 14, 3.8, 9, 11)}<circle r="10" fill="${F("#7A4A22")}"/><circle r="6" fill="${F("#5C3517")}"/></g>`;
  const lavender = () =>
    `<path d="M0 0V-32" stroke="${g3}" stroke-width="2"/>${[0, 1, 2, 3, 4, 5].map((i) => `<ellipse cx="${i % 2 ? 2.4 : -2.4}" cy="${-26 - i * 5}" rx="${n1(4.4 - i * 0.4)}" ry="3.6" fill="${F(i % 2 ? "#A98BD6" : "#8E6CC4")}"/>`).join("")}`;
  const roseBush = (c: string, c2: string) =>
    blob(30, 40, g2) + blob(22, 29, g1) + at([[-18, -14], [-6, -27], [9, -15], [19, -26], [-1, -9], [-17, -29], [8, -36]], (i) => rose(i % 2 ? c : c2, 6.4));
  const hydrangea = (c: string) =>
    blob(30, 34, g2) +
    at([[-16, -20], [2, -29], [18, -18], [-2, -12]], () => [[-5, -3], [4, -5], [0, 3], [7, 2], [-7, 3], [0, -1]].map(([a, b], i) => `<circle cx="${a}" cy="${b}" r="4.2" fill="${F(mix(c, "#ffffff", (i % 3) * 0.2))}"/>`).join(""));
  const fern = () =>
    [-62, -38, -14, 14, 38, 62]
      .map((a, k) => {
        const leaves = [8, 14, 20, 26, 32, 38].map((y, i) => {
          const w = n1(11 - i * 1.3);
          return `<path d="M0 ${-y}q${-9 + i} -1 ${-w} -7q7 0 ${w} 7q${9 - i} -1 ${w} -7q-7 0 ${-w} 7Z" fill="${k % 2 ? g1 : g3}"/>`;
        });
        return `<g transform="rotate(${a})"><path d="M0 0C-1-16 1-28 0-42" stroke="${k % 2 ? g1 : g2}" stroke-width="2" fill="none"/>${leaves.join("")}</g>`;
      })
      .join("");
  const grass = () => [-9, -5, 0, 4, 9].map((x, i) => `<path d="M${n1(x * 0.4 - 1.6)} 0Q${n1(x * 0.6)} -10 ${x} ${-16 - (i % 3) * 5}Q${n1(x * 0.8 + 1)} -8 ${n1(x * 0.4 + 1.8)} 0Z" fill="${i % 2 ? g1 : g3}"/>`).join("");
  const mushroom = () =>
    `<path d="M-5 0C-4-8-4-10-4-14H4C4-10 4-8 5 0Z" fill="${W("#FFF3DC")}"/><path d="M-15-12C-14-26 14-26 15-12C8-9-8-9-15-12Z" fill="${F("#DE5B43")}"/>${[[-6, -16, 2.4], [3, -19, 2.2], [9, -14, 1.8]].map(([x, y, r]) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${F("#ffffff")}"/>`).join("")}`;
  const tree = (c: string) =>
    `<path d="M-6 0L-4-58H4L6 0Z" fill="${W("#9A6B42")}"/><circle cx="-20" cy="-70" r="24" fill="${G(mix(c, "#1F5A33", 0.25))}"/><circle cx="20" cy="-72" r="25" fill="${G(mix(c, "#1F5A33", 0.15))}"/><circle cy="-92" r="30" fill="${G(c)}"/><circle cx="-8" cy="-98" r="16" fill="${G(mix(c, "#ffffff", 0.14))}"/>`;
  const blossomTree = (c: string) => tree(c) + [[-26, -74], [-12, -104], [6, -88], [20, -104], [28, -72], [-6, -70], [14, -64], [-20, -90]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="3.2" fill="${F(mix(c, "#ffffff", 0.6))}"/>`).join("");
  const pine = () =>
    `<rect x="-4" y="-14" width="8" height="14" fill="${W("#8A5D38")}"/>${[[0, 38, 46], [-24, 32, 42], [-48, 25, 38]].map(([y, w, h], i) => `<path d="M0 ${y! - 12 - h!}L${w} ${y! - 10}Q0 ${y! - 2} ${-w!} ${y! - 10}Z" fill="${G(["#2F6B45", "#3A7C4F", "#4A8F5C"][i]!)}"/>`).join("")}`;
  const cypress = () => `<path d="M0-118C16-80 18-30 9 0H-9C-18-30-16-80 0-118Z" fill="${G("#4C8A57")}"/><path d="M0-118C7-80 8-34 3 0H-9C-18-30-16-80 0-118Z" fill="${G("#5E9C64")}"/>`;
  const pot = (top: string) => `<path d="M-15-24H15L11 0H-11Z" fill="${W("#C9764A")}"/><rect x="-18" y="-30" width="36" height="8" rx="3" fill="${W("#DB8A5C")}"/><g transform="translate(0 -29)">${top}</g>`;
  const lamp = () =>
    `<path d="M0 0V-62" stroke="${W("#3E4A44")}" stroke-width="4"/><circle class="og-tw" cy="-74" r="${dark ? 26 : 15}" fill="#FFD873" opacity="${dark ? 0.32 : 0.25}"/><path d="M-8-62H8L11-84H-11Z" fill="${dark ? "#FFDF8A" : "#FFF1C4"}" stroke="${W("#3E4A44")}" stroke-width="2.4"/><path d="M-14-84L0-95L14-84Z" fill="${W("#3E4A44")}"/>`;
  /** 白色小柵欄 */
  const fence = (from: number, to: number) => {
    const w = W("#FFFDF6");
    let s = `<path d="M${from - 4} 294H${to}M${from - 4} 312H${to}" stroke="${w}" stroke-width="5"/>`;
    for (let x = from; x < to; x += 17) s += `<path d="M${x} 326V284L${x + 5.5} 277L${x + 11} 284V326Z" fill="${w}" stroke="${W("#D9D3C2")}" stroke-width="1"/>`;
    return s;
  };
  return { G, F, W, H, g1, g2, g3, g4, petals, rose, bush: (w: number, h: number, c: string) => blob(w, h, G(c)), tulip, daisy, sunflower, lavender, roseBush, hydrangea, fern, grass, mushroom, tree, blossomTree, pine, cypress, pot, lamp, fence };
}
