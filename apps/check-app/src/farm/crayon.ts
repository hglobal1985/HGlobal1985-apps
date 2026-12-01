/**
 * 蠟筆塗鴉風格的向量素材（杜杜龍 2026-12-02 選定，設計圖「蠟筆塗鴉」）。
 * 手機上的 SVG 不支援濾鏡，所以「手繪感」全用圖形本身做出來：
 * ① 形狀邊緣用固定亂數做一點點歪（每次產生都一樣）② 厚的深色外框 ③ 形狀裡加斜斜的蠟筆線影線。
 * 形狀與 ELEMENTS 的設計和設計圖相同；名稱對應到 art.ts 的素材名（沒對應到的素材沿用花園手帳的向量素材）。
 */
import type { ArtName } from "./art";

const hx = (h: string) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const toHex = (r: number[]) => "#" + r.map((v) => Math.max(0, Math.min(255, Math.round(v))).toString(16).padStart(2, "0")).join("");
const mix = (a: string, b: string, t: number) => toHex(hx(a).map((v, i) => v + (hx(b)[i]! - v) * t));
const dark = (c: string, t = 0.35) => mix(c, "#000000", t);

export const CRAYON_PAL: Record<string, string> = {
  leaf: "#3fae4a", stem: "#2a8a38", petal: "#ff6f91", center: "#ffd23f", soil: "#9c6a3c", seed: "#e0a43a", fruit: "#f0453a", gold: "#ffc928", gold2: "#e69a00",
  wood: "#d9964a", woodD: "#a8662a", paper: "#fff9e0", red: "#f0453a", blue: "#3d8bf2", ink: "#4a3a5a", pet: "#ffd23f", white: "#ffffff", goldPetal: "#ffc928",
};

// 固定亂數：每次畫出來都一樣，不會一換頁就抖動
function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const f = (n: number) => Math.round(n * 100) / 100;

/** 把一圈點用平滑曲線連成封閉的路徑（Catmull-Rom → 貝茲）。 */
function smooth(pts: [number, number][]): string {
  const n = pts.length;
  let d = `M${f(pts[0]![0])} ${f(pts[0]![1])}`;
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]!, p1 = pts[i]!, p2 = pts[(i + 1) % n]!, p3 = pts[(i + 2) % n]!;
    d += `C${f(p1[0] + (p2[0] - p0[0]) / 6)} ${f(p1[1] + (p2[1] - p0[1]) / 6)} ${f(p2[0] - (p3[0] - p1[0]) / 6)} ${f(p2[1] - (p3[1] - p1[1]) / 6)} ${f(p2[0])} ${f(p2[1])}`;
  }
  return d + "Z";
}

type Prim =
  | ["e", number, number, number, number, string, number?]
  | ["c", number, number, number, string]
  | ["r", number, number, number, number, number, string]
  | ["p", string, string]
  | ["l", string, string, number]
  | ["ring", number, number, number, string, number];

const soil: Prim = ["e", 24, 40, 15, 5, "soil"];
const leafL = (x: number, y: number, r: number): Prim => ["e", x, y, 6.5, 3, "leaf", r];
const stem = (d: string, role = "stem"): Prim => ["l", d, role, 2.6];
const bloom = (petal: string): Prim[] => [0, 1, 2, 3, 4].map((i): Prim => ["c", 24 + 6.2 * Math.cos(i * 1.2566 - 1.57), 15 + 6.2 * Math.sin(i * 1.2566 - 1.57), 5, petal]);

const ELEMENTS: Partial<Record<ArtName, Prim[]>> = {
  seed: [soil, ["e", 24, 37, 4, 2.8, "seed", -20], ["e", 22.8, 36, 1.2, 0.8, "white", -20]],
  sprout: [soil, stem("M24 38 C24 32 24 28 24 25"), leafL(18, 27, -30), leafL(30, 24.5, 30)],
  flower: [soil, stem("M24 38 V21"), leafL(17.5, 32, -30), leafL(30.5, 29, 30), ["c", 24, 16.5, 5.5, "petal"], ["e", 24, 22, 4.5, 2, "leaf"]],
  flowerGold: [soil, stem("M24 38 V21"), leafL(17.5, 32, -30), leafL(30.5, 29, 30), ...bloom("goldPetal"), ["c", 24, 15, 3.6, "fruit"]],
  tomato: [soil, stem("M24 38 V20"), leafL(16.5, 31, -30), leafL(31.5, 29, 30), ["c", 24, 20, 9.5, "fruit"], ["e", 20.6, 16.5, 2.6, 1.6, "white", -35], ["e", 24, 10.6, 5, 2.2, "leaf"], ["l", "M24 11 V8", "stem", 2]],
  wilt: [soil, stem("M24 38 C24 31 29 27 33 29", "woodD"), ["e", 28.5, 34, 5.5, 2.4, "seed", 35], ["c", 34, 30, 4, "woodD"]],
  coin: [["c", 24, 24, 16.5, "gold"], ["ring", 24, 24, 11.5, "gold2", 2], ["p", "M24 15.5 l2.6 5.6 l6 .7 l-4.5 4.1 l1.3 6 l-5.4-3.1 l-5.4 3.1 l1.3-6 l-4.5-4.1 l6-.7z", "gold2"]],
  chest: [["r", 6, 16, 36, 24, 2, "wood"], ["l", "M7 24 H41", "woodD", 1.8], ["l", "M7 32 H41", "woodD", 1.8], ["r", 4, 11, 40, 7, 2, "woodD"], ["r", 17, 22, 14, 9, 1.5, "paper"], ["l", "M20 26.5 H28", "ink", 1.6]],
  mailbox: [["r", 22, 28, 4.5, 14, 1, "woodD"], ["p", "M9 18 Q9 8 24 8 Q39 8 39 18 V29 H9Z", "blue"], ["r", 15, 17, 18, 3.4, 1.6, "ink"], ["r", 37, 9, 2, 14, 0, "woodD"], ["r", 38, 9, 8, 5.5, 1, "red"]],
  trophy: [["l", "M14 12 Q5 12 8 19.5 Q10 23.5 15.5 23", "gold2", 2.6], ["l", "M34 12 Q43 12 40 19.5 Q38 23.5 32.5 23", "gold2", 2.6], ["p", "M14 7 H34 V18 Q34 29 24 31 Q14 29 14 18Z", "gold"], ["r", 21, 30, 6, 6, 0, "gold2"], ["r", 14, 35, 20, 6, 2, "woodD"], ["l", "M19 12 V19", "white", 2.2]],
  gift: [["r", 8, 21, 32, 19, 2, "blue"], ["r", 6, 15, 36, 8, 2, "petal"], ["r", 21.8, 15, 4.4, 25, 0, "gold"], ["e", 17.5, 12, 5.5, 3.6, "gold", -22], ["e", 30.5, 12, 5.5, 3.6, "gold", 22], ["c", 24, 13, 2.4, "gold2"]],
  chick: [["l", "M20 38 V43 M28 38 V43", "red", 2.2], ["c", 24, 28, 12.5, "pet"], ["c", 24, 15.5, 8.5, "pet"], ["p", "M30 15 L37 17.5 L30 20Z", "red"], ["c", 27.5, 13.8, 1.6, "ink"], ["e", 17.5, 29, 5.5, 3.8, "gold2", -20], ["p", "M22 7.5 q1-4 3-1 q1-3 3 0", "red"]],
};

/** 蠟筆斜線影線：只畫在形狀裡面（橢圓、方塊），像用蠟筆塗色的痕跡。 */
function hatchEllipse(cx: number, cy: number, rx: number, ry: number, color: string, rot: number): string {
  const lines: string[] = [];
  const gap = 3.1;
  for (let k = -Math.ceil((rx + ry) / gap); k <= Math.ceil((rx + ry) / gap); k++) {
    // 斜線 y = x + c（c = k*gap*1.4），與橢圓求交點
    const c = k * gap * 1.4;
    const A = 1 / (rx * rx) + 1 / (ry * ry);
    const B = (2 * c) / (ry * ry);
    const C = (c * c) / (ry * ry) - 1;
    const disc = B * B - 4 * A * C;
    if (disc <= 0) continue;
    const x1 = (-B - Math.sqrt(disc)) / (2 * A);
    const x2 = (-B + Math.sqrt(disc)) / (2 * A);
    if (x2 - x1 < 1.2) continue;
    const s = 0.86; // 往內縮一點，不碰到外框
    lines.push(`M${f(cx + x1 * s)} ${f(cy + (x1 + c) * s)}L${f(cx + x2 * s)} ${f(cy + (x2 + c) * s)}`);
  }
  if (!lines.length) return "";
  return `<path d="${lines.join("")}" stroke="${color}" stroke-width="0.9" stroke-linecap="round" fill="none" opacity="0.5"${rot ? ` transform="rotate(${rot} ${cx} ${cy})"` : ""}/>`;
}
function hatchRect(x: number, y: number, w: number, h: number, color: string): string {
  const lines: string[] = [];
  const gap = 3.4;
  const m = 1.6;
  for (let t = -h; t < w; t += gap) {
    let x1 = x + m + t, y1 = y + h - m, x2 = x + m + t + h - 2 * m, y2 = y + m;
    if (x1 < x + m) { y1 -= x + m - x1; x1 = x + m; }
    if (x2 > x + w - m) { y2 += x2 - (x + w - m); x2 = x + w - m; }
    if (x2 - x1 < 1.2 || y1 - y2 < 1.2) continue;
    lines.push(`M${f(x1)} ${f(y1)}L${f(x2)} ${f(y2)}`);
  }
  if (!lines.length) return "";
  return `<path d="${lines.join("")}" stroke="${color}" stroke-width="0.9" stroke-linecap="round" fill="none" opacity="0.5"/>`;
}

function wobEllipse(r: () => number, cx: number, cy: number, rx: number, ry: number, n = 12): string {
  const pts: [number, number][] = [];
  const base = r() * 6.28;
  for (let i = 0; i < n; i++) {
    const a = base + (i / n) * 6.2832;
    const j = 1 + (r() - 0.5) * 0.09;
    pts.push([cx + rx * j * Math.cos(a), cy + ry * j * Math.sin(a)]);
  }
  return smooth(pts);
}
function wobRect(r: () => number, x: number, y: number, w: number, h: number): string {
  const j = () => (r() - 0.5) * 1.1;
  const pts: [number, number][] = [
    [x + 0.9 + j(), y + 0.9 + j()], [x + w / 2 + j(), y + j() * 0.7], [x + w - 0.9 + j(), y + 0.9 + j()],
    [x + w + j() * 0.7, y + h / 2 + j()], [x + w - 0.9 + j(), y + h - 0.9 + j()], [x + w / 2 + j(), y + h + j() * 0.7],
    [x + 0.9 + j(), y + h - 0.9 + j()], [x + j() * 0.7, y + h / 2 + j()],
  ];
  return smooth(pts);
}

function build(name: string, prims: Prim[], seed: number): string {
  const r = rng(seed);
  const P = CRAYON_PAL;
  const out: string[] = [];
  const OL = 2.1;
  for (const p of prims) {
    if (p[0] === "l") {
      const [, d, role, w] = p;
      out.push(`<path d="${d}" fill="none" stroke="${dark(P[role]!, 0.38)}" stroke-width="${f(w + 1.8)}" stroke-linecap="round"/><path d="${d}" fill="none" stroke="${P[role]}" stroke-width="${f(w)}" stroke-linecap="round"/>`);
    } else if (p[0] === "ring") {
      const [, cx, cy, rr, role, w] = p;
      out.push(`<path d="${wobEllipse(r, cx, cy, rr, rr, 10)}" fill="none" stroke="${P[role]}" stroke-width="${w + 0.4}" stroke-opacity="0.85"/>`);
    } else if (p[0] === "p") {
      const [, d, role] = p;
      out.push(`<path d="${d}" fill="${P[role]}" stroke="${dark(P[role]!, 0.4)}" stroke-width="${OL}" stroke-linejoin="round"/>`);
    } else {
      let d = "", hatch = "", role = "";
      if (p[0] === "e") {
        const [, cx, cy, rx, ry, ro, rt = 0] = p;
        role = ro;
        d = wobEllipse(r, cx, cy, rx, ry);
        if (role !== "white") hatch = hatchEllipse(cx, cy, rx, ry, dark(P[role]!, 0.16), rt);
        out.push(`<g${rt ? ` transform="rotate(${rt} ${cx} ${cy})"` : ""}><path d="${d}" fill="${P[role]}" stroke="${role === "white" ? "none" : dark(P[role]!, 0.4)}" stroke-width="${role === "white" ? 0 : OL}" stroke-linejoin="round"/></g>${hatch}`);
        continue;
      }
      if (p[0] === "c") {
        const [, cx, cy, rr, ro] = p;
        role = ro;
        d = wobEllipse(r, cx, cy, rr, rr);
        hatch = hatchEllipse(cx, cy, rr, rr, dark(P[role]!, 0.16), 0);
      } else {
        const [, x, y, w, h, , ro] = p;
        role = ro;
        d = wobRect(r, x, y, w, h);
        hatch = w > 5 && h > 5 ? hatchRect(x, y, w, h, dark(P[role]!, 0.16)) : "";
      }
      out.push(`<path d="${d}" fill="${P[role]}" stroke="${dark(P[role]!, 0.4)}" stroke-width="${OL}" stroke-linejoin="round"/>${hatch}`);
    }
  }
  void name;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 48 48">${out.join("")}</svg>`;
}

export const CRAYON: Partial<Record<ArtName, string>> = Object.fromEntries(Object.entries(ELEMENTS).map(([k, v], i) => [k, build(k, v!, 11 + i * 7)]));
export const hasCrayon = (name: ArtName): boolean => !!CRAYON[name];

/** 橫幅：藍天、太陽、小山丘、一棵粉紅果樹、白雲（360×152）。 */
export function crayonBannerXml(): string {
  const r = rng(99);
  const hill = (d: string, fill: string, st: string) => `<path d="${d}" fill="${fill}" stroke="${st}" stroke-width="3" stroke-linejoin="round"/>`;
  const rays = Array.from({ length: 10 }, (_, i) => {
    const a = (i / 10) * 6.2832;
    return `M${f(300 + 24 * Math.cos(a))} ${f(34 + 24 * Math.sin(a))}L${f(300 + 33 * Math.cos(a))} ${f(34 + 33 * Math.sin(a))}`;
  }).join("");
  const hatchSky = Array.from({ length: 16 }, (_, i) => `M${i * 24 - 20} 100L${i * 24 + 30} 20`).join("");
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 360 152"><rect width="360" height="152" fill="#a9d6ff"/><path d="${hatchSky}" stroke="#8cc4f5" stroke-width="2.4" stroke-linecap="round" opacity=".55"/>
<path d="${wobEllipse(r, 300, 34, 17, 17)}" fill="#ffd23f" stroke="#e69a00" stroke-width="3"/><path d="${rays}" stroke="#e69a00" stroke-width="3" stroke-linecap="round"/>
<path d="M30 36 q10-16 24-2 q12-14 26 2 q10-2 8 8 q-30 8-58 0 q-8-2 0-8z" fill="#fff" stroke="#8fb0d8" stroke-width="2.6" stroke-linejoin="round"/>
${hill("M-6 112 Q50 76 120 104 T250 98 T366 108 V160 H-6Z", "#47b350", "#2a8a38")}${hill("M-6 134 Q80 112 170 132 T366 128 V160 H-6Z", "#6fd070", "#2a8a38")}
<rect x="230" y="70" width="8" height="38" rx="3" fill="#d9964a" stroke="#a8662a" stroke-width="2.6"/>
<path d="${wobEllipse(r, 234, 58, 21, 19)}" fill="#ff6f91" stroke="#b8345a" stroke-width="3"/><path d="${wobEllipse(r, 226, 64, 8, 7, 8)}" fill="#ff9ab4" opacity=".9"/>
<path d="M30 120 L36 112 M58 126 L64 118 M96 118 L102 110" stroke="#2a8a38" stroke-width="2.4" stroke-linecap="round"/></svg>`;
}
