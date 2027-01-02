/** 從 LINE 等內建瀏覽器進來看到的引導頁：沙灘上的大門，兩邊是椰子樹、貝殼和海星。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-5 0C0-26-6-50 4-76H10C2-50 8-24 6 0Z" fill="${w("#A8784C")}"/>${[-150, -115, -70, -25, 15, 40].map((a, j) => `<path d="M0 0C16-16 38-12 46 6C32-2 14 0 0 4Z" transform="translate(7 -76) rotate(${a + 20})" fill="${f(["#3E9E6B", "#57B57C", "#2F8459"][(i + j) % 3]!)}"/>`).join("")}<circle cx="4" cy="-73" r="4.500" fill="${w("#8A5A34")}"/><circle cx="12" cy="-72" r="4.500" fill="${w("#9C6A40")}"/></g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "ocean",
      seed: 43,
      sky: ["#7CC9F0", "#FFF5DC"],
      night: ["#081C38", "#14406A"],
      hills: ["#BFE9E4", "#8AD3D6", "#F3DEAE"],
      frame: "#FFFFFF",
      door: "#1478B4",
      path: "#F7E6BF",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[i % 2 ? 2 : 0]!, 15, -7) },
      petals: ["#BFE8F7", "#FFFFFF", "#9ADBEF"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, i % 4 ? 2 : 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2, 13),
      low: (k, i) => on(k, i % 2 ? 2 : 0, 24 + (i % 3) * 4, 14, 22),
    },
    "夏日海洋",
  ),
  petal: { path: () => "M0-4A4 4 0 1 0 .1-4Z", n: 22 },
  css: guideCss("#1478B4", "#FFD65C"),
};
