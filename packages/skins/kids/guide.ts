/** 從 LINE 等內建瀏覽器進來看到的引導頁：小樂園的大門，兩邊是一串一串的氣球和小風車。 */
import { make } from "../../../apps/app/stage/guide/gardens.ts";
import type { GuideSkin } from "../../../apps/app/stage/guide/guide.ts";
import { guideCss, planted } from "../scenic/guide.ts";
import { SPEC } from "./spec.ts";

const TONES = ["#F4717F", "#FFD452", "#5FB4EC", "#7CCB86", "#A58BE0", "#FFA552"];
const TREE = (w: (c: string) => string, f: (c: string) => string, i: number, s: number): string =>
  `<g transform="scale(${s})"><path d="M0 0Q-4-30-18-56M0 0Q2-34 0-76M0 0Q5-30 19-58" stroke="${w("#8FA6B8")}" stroke-width="1.800" fill="none"/>${[[-18, -72], [19, -74], [0, -94]].map(([x, y], j) => `<path d="M${x} ${y! + 19}C${x! - 13} ${y! + 10} ${x! - 17} ${y} ${x! - 15} ${y! - 8}A16 16 0 0 1 ${x! + 15} ${y! - 8}C${x! + 17} ${y} ${x! + 13} ${y! + 10} ${x} ${y! + 19}Z" fill="${w(TONES[(i + j * 2) % 6]!)}"/><path d="M${x! - 9} ${y! - 6}q1-7 7-9" stroke="#fff" stroke-width="2.600" stroke-linecap="round" fill="none" opacity=".75"/>`).join("")}</g>`;
const on = (k: { g1: string }, n: number, w: number, y = 6, stem = 9): string => `<path d="M0 0V-${stem}" stroke="${k.g1}" stroke-width="1.800"/>${planted(SPEC.bits[n]!, w, y)}`;
export const GUIDE: GuideSkin = {
  garden: make(
    {
      key: "kids",
      seed: 48,
      sky: ["#7CC8F2", "#FFF6DC"],
      night: ["#0E1C40", "#2A3A70"],
      hills: ["#CFEBA8", "#A5DC7D", "#78C36E"],
      frame: "#F4717F",
      door: "#1F6FC4",
      path: "#F3E0B8",
      vine: { step: 2, draw: (_, i) => planted(SPEC.bits[1]!, 15, -7) },
      petals: ["#F9B6CF", "#FFE08A", "#BFE6FA", "#C9EBC4"],
      far: (k, i) => TREE(k.W, k.F, i, 0.5),
      big: (k, i) => TREE(k.W, k.F, i, 1.25),
      tall: (k, i) => (i % 3 === 1 ? k.grass() : TREE(k.W, k.F, i, 0.62)),
      side: (k) => k.pot(TREE(k.W, k.F, 1, 0.5)),
      main: (k, i) => (i % 2 ? k.grass() : on(k, 1, 18, 3, 5)),
      small: (k, i) => on(k, 1, 13),
      low: (k, i) => on(k, i % 2 ? 1 : 2, 24 + (i % 3) * 4, 14, 22),
    },
    "兒童節快樂",
  ),
  petal: { path: () => "M0-4A4 4 0 1 0 .1-4Z", n: 22 },
  css: guideCss("#1F6FC4", "#FFD24A"),
};
