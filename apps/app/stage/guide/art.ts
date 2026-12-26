import { archPath, DOOR, doorLeaf, DOOR_TOP } from "./door.ts";
import type { Garden, Put } from "./gardens.ts";
import { GROUND, type Layout } from "./layout.ts";
import { makePlants, mix, n1, seeded } from "./plants.ts";

/**
 * 引導頁的圖層。每一層都是「畫一次就不再重畫」的圖：打開時先畫成點陣圖（guide.ts 的 bake），
 * 之後的動畫只移動、縮放、淡入這些圖，手機的顯示晶片就能處理，舊手機也順（杜杜龍 2026-12-23「可以兼顧舊款的手機」）。
 * box＝花園座標的範圍 [左, 上, 寬, 高]；strip 用自己的座標（最下面一整排花）。
 */
export type Layer = { key: string; box: [number, number, number, number]; svg: string };
export type Art = { layers: Layer[]; strip: Layer[]; ground: string; sky: [string, string]; petals: string[] };

const stop = (o: number, c: string, a = 1) => `<stop offset="${o}" stop-color="${c}" stop-opacity="${a}"/>`;
const LEAF = "M0 0C-4-26-34-40-62-34C-54-8-28 6 0 0Z";

/** 花園左右看得到的範圍（多留一點給搖動）。 */
export const spanOf = (l: Layout, w: number): [number, number] => [Math.floor(-l.ox / l.u) - 8, Math.ceil((w - l.ox) / l.u) + 8];

export function artOf(g: Garden, dark: boolean, l: Layout, w: number): Art {
  const k = makePlants(dark);
  const hills = (dark && g.dusk) || (g.hills.map(k.H) as Garden["hills"]);
  const rnd = seeded(g.seed);
  const [x0, x1] = spanOf(l, w);
  const wide = x1 - x0;
  const { x: X, base: B, half: HW, spring: SP } = DOOR;
  const path = k.W(g.path);

  // 花草分組：會搖的輪流分到幾組、不會搖的一組；畫面外的不種。
  const bins: Record<string, string[]> = {};
  const planter = (name: string, groups: number, from: number, to: number): Put => {
    let n = 0;
    return (x, y, s, body, sway = true) => {
      const i = n++;
      if (x < from - 60 || x > to + 60) return "";
      (bins[sway && groups ? `${name}${i % groups}` : `${name}f`] ??= []).push(`<g transform="translate(${n1(x)} ${n1(y)}) scale(${Math.round(s * 100) / 100})">${body}</g>`);
      return "";
    };
  };
  const tallTo = Math.min(x1, (l.clearFrom ?? Infinity) - 60);
  const still = planter("still", 0, x0, tallTo);
  const flush = (key: string) => (bins[key] ?? []).splice(0).join("");

  const Y = l.skyY;
  const top = Math.floor(-l.oy / l.u);
  const stars = (count: number, seed: number) => {
    const r = seeded(seed);
    return Array.from({ length: count }, () => `<circle cx="${n1(x0 + r() * wide)}" cy="${n1(top + r() * (215 - top))}" r="${n1(0.6 + r() * 1.2)}" fill="#FFF3C9"/>`).join("");
  };
  const density = Math.round((wide * (215 - top)) / 1700);
  const sun = `${Array.from({ length: 12 }, (_, i) => `<path d="M302 ${Y}L306 ${Y - 50}L310 ${Y}Z" fill="#FFE08A" opacity=".55" transform="rotate(${i * 30} 306 ${Y})"/>`).join("")}<circle cx="306" cy="${Y}" r="24" fill="#FFD25E"/><circle cx="306" cy="${Y}" r="18" fill="#FFE08A"/>`;
  const moon = `<circle cx="306" cy="${Y}" r="38" fill="#FFE9A8" opacity=".12"/><path transform="translate(0 ${Y - 58})" d="M302 32A27 27 0 1 0 330 71A24 24 0 0 1 302 32Z" fill="#FFE9A8"/>`;
  const hill = (y: number, a: number, c: string) => `<path d="M-620 ${y}${`q40 ${-a} 80 0t80 0`.repeat(10)}V3000H-620Z" fill="${c}"/>`;
  const far = g.far(k, still) + flush("stillf");
  const mid = g.mid(k, still, [x0, x1]) + flush("stillf");
  const behind = g.back(k, planter("back", 1, x0, tallTo)); // 直接回傳的（柵欄）不會動

  // 拱門爬藤：沿著門框一路長葉子，隔幾片開一朵花（花另外一層，慢慢開）。
  const v = HW + 12;
  const pts: [number, number][] = [];
  for (let y = B - 8; y > SP; y -= 13) pts.push([X - v, y]);
  for (let a = 180; a <= 360; a += 11) pts.push([X + Math.cos((a * Math.PI) / 180) * v, SP + Math.sin((a * Math.PI) / 180) * v]);
  for (let y = SP + 10; y < B; y += 13) pts.push([X + v, y]);
  const leaves = pts
    .map(([x, y], i) => {
      const a = rnd() * 360;
      return [0, 130, 235].map((t) => `<path d="M0 0C5-4 6-11 0-16C-6-11-5-4 0 0Z" fill="${[k.g1, k.g2, k.g3][(i + t) % 3]}" transform="translate(${n1(x)} ${n1(y)}) rotate(${n1(a + t)})"/>`).join("");
    })
    .join("");
  const bloom = pts
    .map(([x, y], i) => {
      if (i % g.vine.step !== 1) return "";
      return `<g transform="translate(${n1(x + rnd() * 6 - 3)} ${n1(y + rnd() * 6 - 3)})">${g.vine.draw(k, i)}</g>`;
    })
    .join("");

  // 門裡：暖光與翻開的書；小樹苗另外一層，門開了才長出來（和 App 圖示同一株）。
  const inside = `<path d="${archPath(HW)}" fill="url(#in)"/><g clip-path="url(#cp)">${[-60, -40, -20, 0, 20, 40, 60].map((a) => `<path d="M180 270L168 90H192Z" fill="#fff" opacity=".42" transform="rotate(${a} 180 270)"/>`).join("")}<g transform="translate(180 306) scale(.72)"><path d="M0 2C-24-18-54-22-78-14V-2C-52-10-24-4 0 14C24-4 52-10 78-2V-14C54-22 24-18 0 2Z" fill="#D9A62B"/><path d="M0-2C-24-22-54-26-76-20V-8C-52-14-24-10 0 8C24-10 52-14 76-8V-20C54-26 24-22 0-2Z" fill="#FFFDF4"/></g></g>`;
  const sprout = g.sprout ?? `<defs><linearGradient id="lf">${stop(0, "#D9E84A")}${stop(1, "#3F9A4E")}</linearGradient></defs><g transform="translate(180 306) scale(.72)"><path d="M0-6C0-40-2-62 0-92" stroke="#3F9A4E" stroke-width="7" stroke-linecap="round" fill="none"/><g transform="translate(0 -80)"><path d="${LEAF}" fill="url(#lf)"/><g transform="scale(-1.12 1.12)"><path d="${LEAF}" fill="#5DB34E"/><path d="M-4-2C-22-10-38-20-54-30" stroke="#E9F7C8" stroke-width="2" fill="none" opacity=".7"/></g></g></g>`;
  const portal = `<defs><radialGradient id="in" cx=".5" cy=".6" r=".7">${stop(0, "#FFFBE6")}${stop(0.6, "#FFE7A0")}${stop(1, dark ? "#F2B544" : "#FFD36B")}</radialGradient><linearGradient id="pa" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1="318" y2="${GROUND}">${stop(0, path)}${stop(0.5, path)}${stop(1, path, 0)}</linearGradient><clipPath id="cp"><path d="${archPath(HW)}"/></clipPath></defs>`;
  const frame = `<path d="${archPath(HW + 15)}" fill="${k.W(g.frame)}"/><path d="${archPath(HW + 10)}" fill="none" stroke="${k.W(mix(g.frame, "#ffffff", 0.25))}" stroke-width="2"/>`;
  const front = g.front(k, planter("front", 3, x0, x1)); // 直接回傳的（石板）畫在小路上
  const road = `<path d="M${X - HW} ${B}H${X + HW}L${X + 104} ${GROUND}H${X - 104}Z" fill="url(#pa)"/>${front}`;
  const glow = `<defs><radialGradient id="gl">${stop(0, "#FFD873", dark ? 0.42 : 0.3)}${stop(1, "#FFD873", 0)}</radialGradient><linearGradient id="sp" x2="0" y2="1">${stop(0, "#FFF3C4", 0.95)}${stop(1, "#FFE9A8", 0)}</linearGradient></defs><ellipse cx="${X}" cy="232" rx="150" ry="150" fill="url(#gl)"/><path d="M${X - HW} ${B}H${X + HW}L${X + 124} ${GROUND}H${X - 124}Z" fill="url(#sp)"/>`;
  const door: [string, string, string] = [k.W(g.door), k.W(mix(g.door, "#10301f", 0.22)), k.W(mix(g.door, "#ffffff", 0.2))];
  const leafBox = (side: -1 | 1): Layer["box"] => [side < 0 ? X - HW : X, DOOR_TOP, HW, B - DOOR_TOP + 1];
  const cloud = `<g transform="translate(38 28)" fill="${dark ? "#2C5560" : "#fff"}" opacity="${dark ? 0.55 : 0.94}"><ellipse rx="37" ry="12"/><circle cx="-14" cy="-9" r="13"/><circle cx="10" cy="-12" r="16"/></g>`;

  const layers: Layer[] = [
    { key: "back", box: [x0, top, wide, GROUND - top], svg: `${dark ? stars(density, 5) + moon : sun}${hill(236, 30, hills[0])}${far}${hill(272, -20, hills[1])}${mid}${hill(306, 10, hills[2])}${behind}` },
    ...(dark ? [{ key: "stars", box: [x0, top, wide, 215 - top] as Layer["box"], svg: stars(Math.round(density / 3), 9) }] : []),
    { key: "cloud", box: [0, 0, 76, 41], svg: cloud },
    { key: "rear", box: [x0, 172, wide, 170], svg: flush("back0") + flush("backf") },
    { key: "portal", box: [X - 112, 80, 224, GROUND - 80], svg: portal + frame + inside + road + `<path d="M${pts.map((p) => `${n1(p[0])} ${n1(p[1])}`).join("L")}" fill="none" stroke="${k.g4}" stroke-width="3"/>${leaves}${g.cap ?? ""}` },
    { key: "bloom", box: [X - 90, 80, 180, 246], svg: bloom },
    { key: "sprout", box: [X - 56, 212, 112, 94], svg: sprout },
    { key: "glow", box: [X - 150, 82, 300, GROUND - 82], svg: glow },
    { key: "doorL", box: leafBox(-1), svg: doorLeaf(-1, ...door) },
    { key: "doorR", box: leafBox(1), svg: doorLeaf(1, ...door) },
    ...["f", "0", "1", "2"].map((n) => ({ key: `front${n}`, box: (n === "f" ? [x0, 236, wide, GROUND - 230] : [x0, 284, wide, GROUND - 278]) as Layer["box"], svg: flush(`front${n}`) })),
  ];

  // 最下面一整排：自己的座標（寬 390、看得到 y 22～92），置中往兩邊延伸。
  const half = w / l.strip.scale / 2 + 10;
  g.strip(k, planter("strip", 2, 195 - half, 195 + half));
  const strip = ["f", "0", "1"].map((n) => ({ key: `strip${n}`, box: [195 - half, 22, half * 2, 70] as Layer["box"], svg: flush(`strip${n}`) }));
  return { layers, strip, ground: hills[2], sky: dark ? g.night : g.sky, petals: g.petals.map(k.F) };
}
