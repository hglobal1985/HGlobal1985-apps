/** 從 LINE 等內建瀏覽器進來看到的引導頁：河邊的大門，兩邊是竹子和荷花。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})">${[-10, 2, 13].map((x, j) => `<path d="M${x} 0V-${86 + ((i + j) % 3) * 12}" stroke="${w(["#5BA468", "#77B96F", "#4A9160"][j]!)}" stroke-width="5" stroke-linecap="round"/><path d="M${x - 2.500}-24h5M${x - 2.500}-48h5M${x - 2.500}-72h5" stroke="${w("#CFE8B6")}" stroke-width="1.400"/>${[-40, -62, -84].map((y, n) => `<path d="M0 0C10-8 22-8 30 0C20 4 10 5 0 0Z" transform="translate(${x} ${y}) rotate(${n % 2 ? -28 : 200})" fill="${f("#6CBF6A")}"/>`).join("")}`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "dragonboat",
      seed: 42,
      sky: ["#8CD0E6", "#FFF1D6"],
      night: ["#0B2434", "#1C4450"],
      hills: ["#CDE6B4", "#A3D29A", "#6FB48A"],
      frame: "#7A4F34",
      door: "#0E7A6E",
      path: "#EAD9B4",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 2 : 0]!, 15, -7) },
      petals: ["#F7B3C8", "#BFE2A8", "#FFE0A0"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, i % 4 ? 2 : 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2, 13),
      low: (k, i) => on(k, i % 2 ? 2 : 0, 24 + (i % 3) * 4, 14, 22),
    },
    "龍舟端午",
  ),
  petal: { path: () => "M0 7C-6 4-7-3-2.800-7L0-5L2.800-7C7-3 6 4 0 7Z", n: 16 },
  css: guideCss("#0E7A6E", "#FFD65C"),
};
