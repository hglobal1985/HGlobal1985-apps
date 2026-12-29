/**
 * 扭蛋長什麼樣子（網頁版，畫在 canvas 上）：上半透明、看得到裡面捲著的紙條，下半是這一堂的顏色，中間貼著寫課名的貼紙。
 * 光不跟著滾：每一顆先畫好「會轉的」和「光影」兩張小圖，動的時候只是貼上去，手機才跑得順。
 */
import { fade, mix } from "@kit/theme";
import { gacha } from "@kit/theme/tokens.ts";

type Ctx = CanvasRenderingContext2D;
export type Capsule = { /** 圖的一半有多大（比蛋大一點，留給光暈）。 */ half: number; lid: HTMLCanvasElement; cup: HTMLCanvasElement; tag: HTMLCanvasElement; light: HTMLCanvasElement };
const FULL = Math.PI * 2;
/** 接縫看起來有多彎：像從斜上方看。 */
const BEND = 0.2;
export const capsOf = (g: number): readonly [string, string, string] => gacha.caps[g % gacha.caps.length]!;

function sheet(half: number, dpr: number, draw: (x: Ctx) => void): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.width = el.height = Math.ceil(half * 2 * dpr);
  const x = el.getContext("2d")!;
  x.scale(dpr, dpr);
  x.translate(half, half);
  draw(x);
  return el;
}
/** 上半（lid）、下半（cup）的外框：接縫往下彎。 */
function shape(x: Ctx, r: number, lid: boolean): void {
  x.beginPath();
  if (lid) {
    x.arc(0, 0, r, Math.PI, FULL);
    x.ellipse(0, 0, r, r * BEND, 0, 0, Math.PI);
  } else {
    x.arc(0, 0, r, 0, Math.PI);
    x.ellipse(0, 0, r, r * BEND, 0, Math.PI, 0, true);
  }
  x.closePath();
}
const ramp = (x: Ctx, from: number, to: number, stops: readonly [number, string][]): CanvasGradient => {
  const g = x.createLinearGradient(0, from, 0, to);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
};
const ball = (x: Ctx, cx: number, cy: number, r: number, stops: readonly [number, string][]): CanvasGradient => {
  const g = x.createRadialGradient(cx, cy, 0, cx, cy, r);
  for (const [at, color] of stops) g.addColorStop(at, color);
  return g;
};
export function drawCapsule(r: number, dpr: number, g: number, label: readonly string[], font: string): Capsule {
  const [hi, base, low] = capsOf(g);
  const half = r * 1.12;
  const { white, cream, ink } = gacha;
  const lid = sheet(half, dpr, (x) => {
    shape(x, r, true);
    x.save();
    x.clip();
    x.fillStyle = ramp(x, -r, r * BEND, [[0, fade(mix6(hi, white, 0.55), 0.95)], [0.55, fade(mix6(hi, white, 0.35), 0.82)], [1, fade(hi, 0.92)]]);
    x.fillRect(-r, -r, r * 2, r * 2);
    // 裡面捲著的紙條。
    x.save();
    x.rotate(-0.32);
    x.shadowColor = fade(low, 0.45);
    x.shadowBlur = r * 0.12 * dpr;
    x.fillStyle = ramp(x, -r * 0.72, -r * 0.3, [[0, white], [0.5, cream], [1, mix6(cream, low, 0.16)]]);
    round(x, -r * 0.34, -r * 0.74, r * 0.74, r * 0.4, r * 0.19);
    x.fill();
    x.shadowColor = "transparent";
    x.strokeStyle = fade(base, 0.75);
    x.lineWidth = r * 0.07;
    x.beginPath();
    x.moveTo(r * 0.03, -r * 0.74);
    x.lineTo(r * 0.03, -r * 0.34);
    x.stroke();
    x.restore();
    x.restore();
    shape(x, r * 0.985, true);
    x.strokeStyle = fade(low, 0.3);
    x.lineWidth = r * 0.03;
    x.stroke();
  });
  const cup = sheet(half, dpr, (x) => {
    shape(x, r, false);
    x.save();
    x.clip();
    x.fillStyle = ramp(x, -r * 0.1, r, [[0, hi], [0.28, base], [0.75, mix6(base, low, 0.45)], [1, low]]);
    x.fillRect(-r, -r, r * 2, r * 2);
    // 一點一點的小圓點，像真的玩具。
    x.fillStyle = fade(white, 0.17);
    for (let row = 0; row < 3; row++)
      for (let i = -3; i <= 3; i++) {
        x.beginPath();
        x.arc((i + (row % 2) / 2) * r * 0.34, r * (0.42 + row * 0.25), r * (0.075 - row * 0.012), 0, FULL);
        x.fill();
      }
    x.restore();
    // 兩半扣在一起的那一圈：亮的、下面一條暗的。兩頭不可以凸出去，不然像包糖果。
    x.beginPath();
    x.arc(0, 0, r * 1.012, 0, FULL);
    x.clip();
    for (const [dy, w, color] of [[0.075, 0.13, mix6(base, low, 0.35)], [0.03, 0.13, mix6(hi, white, 0.35)], [-0.015, 0.035, fade(white, 0.9)]] as const) {
      x.beginPath();
      x.ellipse(0, r * dy, r * 0.975, r * BEND, 0, 0.04, Math.PI - 0.04);
      x.strokeStyle = color;
      x.lineWidth = r * w;
      x.stroke();
    }
  });
  const tag = sheet(half, dpr, (x) => {
    if (!label.length) return;
    const size = r * (label.length > 1 ? 0.35 : 0.42);
    x.font = `900 ${size}px ${font}`;
    const wide = Math.max(...label.map((t) => x.measureText(t).width));
    const k = Math.min(1, (r * 1.5) / wide);
    const [w, h] = [wide * k + r * 0.26, size * k * 1.14 * label.length + r * 0.2];
    x.rotate(-0.05);
    x.shadowColor = fade(low, 0.55);
    x.shadowBlur = r * 0.1 * dpr;
    x.shadowOffsetY = r * 0.04 * dpr;
    x.fillStyle = ramp(x, -h / 2, h / 2, [[0, white], [1, cream]]);
    round(x, -w / 2, r * 0.1 - h / 2, w, h, r * 0.17);
    x.fill();
    x.shadowColor = "transparent";
    x.fillStyle = mix6(low, ink, 0.35);
    x.textAlign = "center";
    x.textBaseline = "middle";
    x.font = `900 ${size * k}px ${font}`;
    label.forEach((t, i) => x.fillText(t, 0, r * 0.115 + (i - (label.length - 1) / 2) * size * k * 1.14));
  });
  const light = sheet(half, dpr, (x) => {
    x.beginPath();
    x.arc(0, 0, r, 0, FULL);
    x.save();
    x.clip();
    // 邊緣暗下去、右下角有地板反上來的光、左上角亮。
    x.fillStyle = ball(x, -r * 0.16, -r * 0.2, r * 1.24, [[0.55, fade(low, 0)], [0.86, fade(low, 0.26)], [1, fade(low, 0.62)]]);
    x.fillRect(-r, -r, r * 2, r * 2);
    x.fillStyle = ball(x, -r * 0.36, -r * 0.44, r * 0.95, [[0, fade(white, 0.42)], [0.5, fade(white, 0.12)], [1, fade(white, 0)]]);
    x.fillRect(-r, -r, r * 2, r * 2);
    x.restore();
    x.lineCap = "round";
    x.strokeStyle = fade(gacha.glow, 0.7);
    x.lineWidth = r * 0.055;
    x.filter = `blur(${r * 0.02 * dpr}px)`;
    x.beginPath();
    x.arc(0, 0, r * 0.9, 0.42, 1.25);
    x.stroke();
    // 最亮的那一塊反光。
    x.save();
    x.translate(-r * 0.43, -r * 0.55);
    x.rotate(-0.72);
    x.fillStyle = ramp(x, -r * 0.13, r * 0.13, [[0, fade(white, 0.98)], [1, fade(white, 0.4)]]);
    x.beginPath();
    x.ellipse(0, 0, r * 0.27, r * 0.115, 0, 0, FULL);
    x.fill();
    x.restore();
    x.fillStyle = fade(white, 0.9);
    x.beginPath();
    x.arc(-r * 0.72, -r * 0.2, r * 0.05, 0, FULL);
    x.fill();
    x.filter = "none";
  });
  return { half, lid, cup, tag, light };
}
/** mix() 回的是 rgb(…)，漸層裡還要再調半透明，這裡一律回 #。 */
function mix6(a: string, b: string, t: number): string {
  const n = /(\d+),(\d+),(\d+)/.exec(mix(a, b, t));
  return n ? `#${n.slice(1).map((v) => Number(v).toString(16).padStart(2, "0")).join("")}` : a;
}
function round(x: Ctx, l: number, t: number, w: number, h: number, r: number): void {
  x.beginPath();
  x.moveTo(l + r, t);
  x.arcTo(l + w, t, l + w, t + h, r);
  x.arcTo(l + w, t + h, l, t + h, r);
  x.arcTo(l, t + h, l, t, r);
  x.arcTo(l, t, l + w, t, r);
  x.closePath();
}
/** 背景：亮黃色的牆、放射的光、一點一點的光斑，地板有反光。只在大小改變時畫一次。 */
export function drawRoom(w: number, h: number, floor: number, dpr: number): HTMLCanvasElement {
  const el = document.createElement("canvas");
  el.width = Math.ceil(w * dpr);
  el.height = Math.ceil(h * dpr);
  const x = el.getContext("2d")!;
  x.scale(dpr, dpr);
  const [a, b, c] = gacha.wall;
  const [cx, cy, far] = [w / 2, h * 0.36, Math.hypot(w, h)];
  x.fillStyle = ball(x, cx, cy, far * 0.75, [[0, a], [0.45, b], [1, c]]);
  x.fillRect(0, 0, w, h);
  x.fillStyle = fade(gacha.white, 0.16);
  for (let i = 0; i < 14; i++) {
    const at = (i / 14) * FULL + 0.1;
    x.beginPath();
    x.moveTo(cx, cy);
    x.arc(cx, cy, far, at, at + FULL / 28);
    x.closePath();
    x.fill();
  }
  let seed = 11;
  const roll = (): number => (seed = (seed * 16_807) % 2_147_483_647) / 2_147_483_647;
  for (let i = 0; i < 26; i++) {
    const r = 5 + roll() * 26;
    x.fillStyle = fade(gacha.white, 0.05 + roll() * 0.12);
    x.beginPath();
    x.arc(roll() * w, roll() * floor * 0.8, r, 0, FULL);
    x.fill();
  }
  // 地板。
  const g = x.createLinearGradient(0, floor, 0, h);
  g.addColorStop(0, gacha.floor[0]);
  g.addColorStop(1, gacha.floor[1]);
  x.fillStyle = g;
  x.fillRect(0, floor, w, h - floor);
  x.fillStyle = fade(gacha.white, 0.55);
  x.fillRect(0, floor, w, 2.5);
  const s = x.createLinearGradient(0, floor - 60, 0, floor);
  s.addColorStop(0, fade(gacha.edge, 0));
  s.addColorStop(1, fade(gacha.edge, 0.28));
  x.fillStyle = s;
  x.fillRect(0, floor - 60, w, 60);
  return el;
}
/** 最前面那片玻璃的反光。 */
export function drawGlass(x: Ctx, w: number, floor: number): void {
  x.fillStyle = fade(gacha.white, 0.13);
  for (const [from, wide] of [[0.06, 0.1], [0.2, 0.035]] as const) {
    x.beginPath();
    x.moveTo(w * (from + 0.2), 0);
    x.lineTo(w * (from + wide + 0.2), 0);
    x.lineTo(w * (from + wide - 0.16), floor);
    x.lineTo(w * (from - 0.16), floor);
    x.closePath();
    x.fill();
  }
}
