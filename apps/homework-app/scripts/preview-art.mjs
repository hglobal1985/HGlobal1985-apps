// 把全部像素素材排成一張預覽圖：node apps/homework-app/scripts/preview-art.mjs <輸出.png>
// 需要先用 `npx esbuild` 或 node 22 的 --experimental-strip-types 載入 TS，這裡用後者。
import { writeFileSync } from "node:fs";
import { ART } from "../src/farm/art.ts";
import { PAL, artSize } from "../src/farm/pixel.ts";
import { encodePng } from "../src/farm/png.ts";
const S = 6;
const names = Object.keys(ART);
const cols = 5;
const cellW = 36 * S, cellH = 30 * S;
const W = cols * cellW, H = Math.ceil(names.length / cols) * cellH;
const px = new Uint8Array(W * H * 4);
for (let i = 0; i < px.length; i += 4) { px[i] = 120; px[i + 1] = 190; px[i + 2] = 230; px[i + 3] = 255; }
const hex = (c) => [1, 3, 5].map((i) => parseInt(c.slice(i, i + 2), 16));
names.forEach((n, idx) => {
  const a = ART[n];
  const { w, h } = artSize(a);
  a.forEach((r, y) => { if (r.length !== w) console.log("長度不一致", n, "第", y + 1, "列", r.length, "應為", w); });
  const ox = (idx % cols) * cellW + S, oy = Math.floor(idx / cols) * cellH + S;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const ch = a[y][x]; if (!ch || ch === ".") continue;
    if (!PAL[ch]) { console.log("沒有這個顏色", n, ch); continue; }
    const [r, g, b] = hex(PAL[ch]);
    for (let dy = 0; dy < S; dy++) for (let dx = 0; dx < S; dx++) { const o = ((oy + y * S + dy) * W + ox + x * S + dx) * 4; px[o] = r; px[o + 1] = g; px[o + 2] = b; px[o + 3] = 255; }
  }
});
writeFileSync(process.argv[2], encodePng(W, H, px));
console.log(names.join(","));
