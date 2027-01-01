/** 從 LINE 等內建瀏覽器進來看到的引導頁：月光下的大門，兩邊是桂花樹。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const LEAVES = ["#3F7A5C", "#57946C", "#2F6650"];
const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-6 0C-4-20-6-34-2-56H4C5-36 7-18 7 0Z" fill="${w("#5C4234")}"/>${[[-24, -62, 21], [24, -64, 22], [-8, -88, 24], [14, -88, 21], [0, -68, 21]].map(([x, y, r], j) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f(LEAVES[(i + j) % LEAVES.length]!)}"/>`).join("")}${[[-28, -70], [-12, -96], [12, -100], [28, -74], [-4, -76], [18, -84], [-18, -58]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.800" fill="${f("#FFD56A")}"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "moon",
      seed: 45,
      sky: ["#8496D0", "#FFE6BE"],
      night: ["#0C1030", "#2C2A5E"],
      hills: ["#A9BDB4", "#7FA397", "#557F78"],
      frame: "#6A3B2E",
      door: "#B5482E",
      path: "#E4CFA4",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 2 : 0]!, 15, -7) },
      petals: ["#FFD56A", "#FFE49A", "#FFC64A"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, i % 4 ? 2 : 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2, 13),
      low: (k, i) => on(k, i % 2 ? 2 : 0, 24 + (i % 3) * 4, 14, 22),
    },
    "月圓中秋",
  ),
  petal: { path: () => "M0-4A4 4 0 1 0 .1-4Z", n: 24 },
  css: guideCss("#B5482E", "#FFD65C"),
};
