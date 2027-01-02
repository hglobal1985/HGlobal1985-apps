/** 從 LINE 等內建瀏覽器進來看到的引導頁：花園裡的大門，兩邊是開滿花的小樹和康乃馨。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const LEAVES = ["#7DB67A", "#9CCB8C", "#6BA66F"];
const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-6 0C-4-20-6-34-2-56H4C5-36 7-18 7 0Z" fill="${w("#8A6248")}"/>${[[-24, -62, 21], [24, -64, 22], [-8, -88, 24], [14, -88, 21], [0, -68, 21]].map(([x, y, r], j) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f(LEAVES[(i + j) % LEAVES.length]!)}"/>`).join("")}${[[-28, -70], [-12, -96], [12, -100], [28, -74], [-4, -76], [18, -84], [-18, -58]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.800" fill="${f("#F7A8B8")}"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "carnation",
      seed: 41,
      sky: ["#BFE4F2", "#FFF3E6"],
      night: ["#2A1730", "#4A2540"],
      hills: ["#DDE9B8", "#BBD99A", "#93C07C"],
      frame: "#8E5B48",
      door: "#C2405F",
      path: "#F0DDC2",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 2 : 0]!, 15, -7) },
      petals: ["#F9A9BC", "#FFD0DA", "#F2859E"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, i % 4 ? 2 : 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2, 13),
      low: (k, i) => on(k, i % 2 ? 2 : 0, 24 + (i % 3) * 4, 14, 22),
    },
    "溫馨五月",
  ),
  petal: { path: () => "M0 7C-6 4-7-3-2.800-7L0-5L2.800-7C7-3 6 4 0 7Z", n: 20 },
  css: guideCss("#C2405F", "#FFD9A0"),
};
