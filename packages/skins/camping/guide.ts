/** 從 LINE 等內建瀏覽器進來看到的引導頁：星空下的大門，兩邊是松樹和小燈。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M-4 0V-16H4V0Z" fill="${w("#4A3428")}"/>${[[30, -12, -52], [24, -36, -76], [17, -60, -98]].map(([h, y, t], j) => `<path d="M0 ${t}L${h} ${y}Q0 ${y! + 8} -${h} ${y}Z" fill="${f(["#1F5A58", "#2A6E63", "#3A8472"][(i + j) % 3]!)}"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "camping",
      seed: 44,
      sky: ["#6F7FC4", "#FBD9B8"],
      night: ["#0D0F2C", "#2A2560"],
      hills: ["#8FA9A8", "#6A9188", "#46786E"],
      frame: "#7A4A30",
      door: "#D2691E",
      path: "#D9BE94",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[0]!, 15, -7) },
      petals: ["#FFE08A", "#FFD77A", "#FFF3BE"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, 0, 18, 3, 5)),
      small: (k, i) => on(k, i % 2 ? 2 : 0, 13),
      low: (k, i) => on(k, 0, 24 + (i % 3) * 4, 14, 22),
    },
    "爸爸節快樂",
  ),
  petal: { path: () => "M0-7C.6-1.400 1.400-.6 7 0C1.400 .6 .6 1.400 0 7C-.6 1.400-1.400 .6-7 0C-1.400-.6-.6-1.400 0-7Z", n: 20 },
  css: guideCss("#C4581C", "#FFD65C"),
};
