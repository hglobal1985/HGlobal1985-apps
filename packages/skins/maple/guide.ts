/** 從 LINE 等內建瀏覽器進來看到的引導頁：楓林裡的大門，兩邊是紅紅黃黃的楓樹。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const LEAVES = ["#D2351A", "#EE7A22", "#F7B03A", "#B93A17"];
const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-6 0C-4-20-6-34-2-56H4C5-36 7-18 7 0Z" fill="${w("#6B3823")}"/>${[[-24, -62, 21], [24, -64, 22], [-8, -88, 24], [14, -88, 21], [0, -68, 21]].map(([x, y, r], j) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f(LEAVES[(i + j) % LEAVES.length]!)}"/>`).join("")}${[[-28, -70], [-12, -96], [12, -100], [28, -74], [-4, -76], [18, -84], [-18, -58]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.800" fill="${f("#FFE0A0")}"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "maple",
      seed: 47,
      sky: ["#8CC4E4", "#FFE9C4"],
      night: ["#1E1020", "#4A2224"],
      hills: ["#E9C98A", "#DDA25E", "#B9773F"],
      frame: "#6B3823",
      door: "#B93A17",
      path: "#E8CFA0",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 1 : 0]!, 15, -7) },
      petals: ["#D2351A", "#F7B03A", "#EE7A22"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, i % 4 ? 3 : 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2, 13),
      low: (k, i) => on(k, i % 2 ? 3 : 1, 24 + (i % 3) * 4, 14, 22),
    },
    "楓紅時節",
  ),
  petal: { path: () => "M0 7L-.6 2.500L-5 4L-3.600 1L-7-1.500L-3.600-2L-4-5L-1.400-3.400L0-7.500L1.400-3.400L4-5L3.600-2L7-1.500L3.600 1L5 4L.6 2.500Z", n: 22 },
  css: guideCss("#B93A17", "#FFD65C"),
};
