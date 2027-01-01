/** 從 LINE 等內建瀏覽器進來看到的引導頁：張燈結綵的大門，兩邊是綠樹和氣球，彩帶一直飄。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const LEAVES = ["#4E9F5A", "#6BB86C", "#3E8A50"];
const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-6 0C-4-20-6-34-2-56H4C5-36 7-18 7 0Z" fill="${w("#8A6248")}"/>${[[-24, -62, 21], [24, -64, 22], [-8, -88, 24], [14, -88, 21], [0, -68, 21]].map(([x, y, r], j) => `<circle cx="${x}" cy="${y}" r="${r}" fill="${f(LEAVES[(i + j) % LEAVES.length]!)}"/>`).join("")}${[[-28, -70], [-12, -96], [12, -100], [28, -74], [-4, -76], [18, -84], [-18, -58]].map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.800" fill="${f("#F8C437")}"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "national",
      seed: 46,
      sky: ["#6FB9EC", "#FFF3DC"],
      night: ["#1A1030", "#3A1A34"],
      hills: ["#CFE6AE", "#A9D394", "#7FBC78"],
      frame: "#C81E34",
      door: "#BE1B30",
      path: "#EAD3B0",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 1 : 0]!, 15, -7) },
      petals: ["#E0263A", "#F8C437", "#3F78E0", "#FFFFFF"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, 0, 18, 3, 5)),
      small: (k, i) => on(k, 0, 13),
      low: (k, i) => on(k, i % 2 ? 3 : 1, 24 + (i % 3) * 4, 14, 22),
    },
    "雙十國慶",
  ),
  petal: { path: () => "M-3-5H3V5H-3Z", n: 26 },
  css: guideCss("#BE1B30", "#F8C437"),
};
