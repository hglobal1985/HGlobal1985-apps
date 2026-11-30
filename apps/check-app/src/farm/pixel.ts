/**
 * 像素美術引擎：素材是用「文字格子」畫的（art.ts），每個字母代表一個顏色，
 * 這裡把它轉成放大 N 倍的 PNG 圖（整數倍放大＝邊緣銳利，像 16 位元遊戲）。
 * 所有素材都是繳作業系統原創繪製，沒有使用任何原作遊戲的圖片。
 */
import { pngDataUri } from "./png";

/** 色票：一個字母一種顏色（暖色、低飽和、深色描邊，走「田園像素遊戲」的調性）。 */
export const PAL: Record<string, string> = {
  k: "#2e1b10", // 描邊（深棕）
  d: "#5e3a1e", // 深棕
  e: "#7d4d26",
  b: "#a8692f", // 棕
  l: "#d79b55", // 淺棕
  n: "#efc88a", // 米色
  c: "#fff0c6", // 奶油
  y: "#f8d35e", // 黃
  Y: "#e0a21e", // 深黃
  o: "#ee8a30", // 橘
  O: "#c4601a",
  r: "#d9443a", // 紅
  R: "#8f2227",
  p: "#f19ab0", // 粉
  P: "#cf5f7f",
  g: "#74bd3f", // 綠
  h: "#b9e56c", // 亮綠
  G: "#3f8a2b", // 深綠
  F: "#255f22",
  w: "#ffffff",
  s: "#d3dde4", // 淺灰
  S: "#8896a3", // 灰
  m: "#55616d",
  u: "#63a0e0", // 藍
  U: "#2f60ae",
  j: "#a9d8f5", // 淺藍
  v: "#9a5fc4", // 紫
  V: "#5e3688",
  t: "#f3caa2", // 膚
  T: "#d39a6d",
};

export type Art = readonly string[];

function hex(c: string): [number, number, number] {
  return [parseInt(c.slice(1, 3), 16), parseInt(c.slice(3, 5), 16), parseInt(c.slice(5, 7), 16)];
}

export function artSize(a: Art): { w: number; h: number } {
  return { w: Math.max(...a.map((r) => r.length)), h: a.length };
}

const cache = new Map<string, string>();
/** 把素材畫成放大 scale 倍的圖（data URI）；同一張只畫一次。 */
export function spriteUri(a: Art, scale: number, flip = false): string {
  const key = `${a.join("|")}@${scale}${flip ? "f" : ""}`;
  const hit = cache.get(key);
  if (hit) return hit;
  const { w, h } = artSize(a);
  const W = w * scale;
  const H = h * scale;
  const px = new Uint8Array(W * H * 4);
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const ch = a[y][flip ? w - 1 - x : x];
      const col = ch && ch !== "." ? PAL[ch] : undefined;
      if (!col) continue;
      const [r, g, b] = hex(col);
      for (let dy = 0; dy < scale; dy++) {
        for (let dx = 0; dx < scale; dx++) {
          const o = ((y * scale + dy) * W + x * scale + dx) * 4;
          px[o] = r;
          px[o + 1] = g;
          px[o + 2] = b;
          px[o + 3] = 255;
        }
      }
    }
  }
  const uri = pngDataUri(W, H, px);
  cache.set(key, uri);
  return uri;
}
