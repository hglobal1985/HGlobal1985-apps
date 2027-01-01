/** 從 LINE 等內建瀏覽器進來看到的引導頁：櫻花林裡的大門，兩邊是櫻花樹和小黃花，花瓣一直飄。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const PINKS = ["#F2A6BF", "#F7B8CC", "#FBD0DE", "#EE97B4"];
const tree = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-6 0C-4-20-7-34-2-56H4C4-36 7-18 7 0Z" fill="${w("#6B4438")}"/><path d="M0-36L-20-58M1-42L22-62" stroke="${w("#6B4438")}" stroke-width="4"/>${[[-26, -64, 20], [26, -66, 21], [-8, -88, 24], [16, -90, 20], [0, -70, 20]].map(([x, y, r], j) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f(PINKS[(i + j) % 4]!)}"/>`).join("")}${[[-30, -70], [-14, -96], [10, -100], [30, -74], [-4, -76], [18, -84], [-20, -58]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.600" fill="${f("#FFF1F5")}"/>`).join("")}</g>`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "sakura",
      seed: 31,
      sky: ["#8FCBEA", "#FFF0EE"],
      night: ["#1A1030", "#43203F"],
      hills: ["#CFE3A0", "#B0D288", "#8FBF6A"],
      frame: "#7B4A3A",
      door: "#C23D6B",
      path: "#EBD7B8",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 2 : 0]!, 15, -7) },
      petals: ["#FFC9DA", "#FBB3CA", "#FFE1EA"],
      far: (k, i) => tree(k.W, k.F, i, 0.5),
      big: (k, i) => tree(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : tree(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(tree(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : planted(SPEC.bits[i % 4 ? 2 : 0]!, 17) + `<path d="M0 0V-4" stroke="${k.g1}" stroke-width="2"/>`),
      small: (k, i) => `<path d="M0 0V-9" stroke="${k.g1}" stroke-width="1.600"/>${planted(SPEC.bits[i % 2 ? 0 : 2]!, 12, 6)}`,
      low: (k, i) => `<path d="M0 0V-22" stroke="${k.g1}" stroke-width="2.400"/>${planted(SPEC.bits[i % 2 ? 2 : 0]!, 24 + (i % 3) * 4, 14)}`,
    },
    "櫻花春遊",
  ),
  petal: { path: () => "M0 7C-6 4-7-3-2.800-7L0-5L2.800-7C7-3 6 4 0 7Z", n: 22 },
  css: guideCss("#C23D6B", "#FFD65C"),
};
