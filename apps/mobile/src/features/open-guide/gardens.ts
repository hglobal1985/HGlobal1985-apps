import type { Plants } from "./plants";

/** 種一棵植物：位置、大小、內容、會不會隨風搖。 */
export type Put = (x: number, y: number, scale: number, body: string, sway?: boolean) => string;

export type Garden = {
  key: string;
  name: string;
  seed: number;
  /** 天空漸層（白天／夜晚），上到下。 */ sky: [string, string];
  night: [string, string];
  /** 三層山丘，遠到近；最近那一層也是畫面下半部的草地。 */ hills: [string, string, string];
  frame: string;
  door: string;
  path: string;
  /** 拱門爬藤的花。 */ vine: { kind: "rose" | "daisy"; step: number; colors: string[] };
  /** 飄落的花瓣或葉子。 */ petals: string[];
  /** 由遠到近：遠景、中景、門後、門前、畫面最下面一整排。 */
  far: (k: Plants, put: Put) => string;
  mid: (k: Plants, put: Put) => string;
  back: (k: Plants, put: Put) => string;
  front: (k: Plants, put: Put) => string;
  strip: (k: Plants, put: Put) => string;
};

const row = (xs: number[], draw: (x: number, i: number) => string) => xs.map(draw).join("");
/** 畫面最下面那一排的位置：手機看得到中間 0～390，左右多種一些給平板、電腦。 */
const STRIP = Array.from({ length: 52 }, (_, i) => -390 + i * 23);

const roseGarden: Garden = {
  key: "a",
  name: "玫瑰花園",
  seed: 11,
  sky: ["#CBE8F2", "#EEF7EE"],
  night: ["#071C2B", "#0F3540"],
  hills: ["#C2E0B4", "#A5D08F", "#8CC274"],
  frame: "#0C603C",
  door: "#2F8A5B",
  path: "#F0DDB4",
  vine: { kind: "rose", step: 2, colors: ["#F06C86", "#FF9FB0", "#FFF0EC", "#E94F6E"] },
  petals: ["#F7A8B8", "#FFD0D8", "#F48BA0"],
  far: (k, put) => row([-250, -170, -20, 90, 270, 392, 520], (x, i) => put(x, 250, 0.62, i % 2 ? k.cypress() : k.blossomTree("#F4B3C4"), false)),
  mid: (k, put) =>
    put(40, 292, 0.98, k.blossomTree("#F2A3BA"), false) + put(326, 290, 1.02, k.blossomTree("#F6BCCB"), false) + put(-90, 296, 1.1, k.tree("#7DB56A"), false) + put(460, 296, 1.1, k.tree("#7DB56A"), false) + row([-200, -150, 560, 620], (x) => put(x, 296, 1, k.blossomTree("#F2A3BA"), false)),
  back: (k, put) => row([-230, -160, -95, -30, 28, 78, 282, 334, 392, 460, 530, 600], (x, i) => put(x, 322, 1.1, i % 2 ? k.roseBush("#F06C86", "#FFD3DA") : k.hydrangea(i % 4 ? "#C39BE0" : "#8FA8E8"), false)),
  front: (k, put) => {
    const c = ["#F06C86", "#FFC24B", "#FF9FB0", "#B687DA", "#F4715F"];
    return (
      put(92, 346, 0.95, k.pot(k.roseBush("#F4715F", "#FFB59E")), false) +
      put(268, 346, 0.95, k.pot(k.roseBush("#F4715F", "#FFB59E")), false) +
      row([-190, -150, -108, -66, -30, 2, 28, 52, 308, 332, 358, 390, 430, 470, 520], (x, i) => put(x, 352 + (i % 3) * 6, 1.02, k.tulip(c[i % 5]!))) +
      row([-170, -90, -10, 16, 42, 70, 290, 318, 346, 376, 450], (x, i) => put(x, 376 + (i % 2) * 6, 0.9, i % 3 === 2 ? k.grass() : k.daisy(i % 2 ? "#FFD9E0" : "#ffffff")))
    );
  },
  strip: (k, put) =>
    row(STRIP, (x, i) => (i % 5 === 0 ? put(x, 104, 1.2, k.roseBush("#F06C86", "#FFD3DA"), false) : "")) +
    row(STRIP, (x, i) => put(x + 6, 104, 0.95 + (i % 3) * 0.12, i % 5 === 1 ? k.tulip("#FFC24B") : i % 5 === 2 ? k.daisy("#ffffff") : i % 5 === 3 ? k.tulip("#B687DA") : i % 5 === 4 ? k.daisy("#FFD9E0") : k.grass())),
};

const forest: Garden = {
  key: "b",
  name: "森林小學堂",
  seed: 23,
  sky: ["#D7EEDD", "#F3F6DC"],
  night: ["#06171F", "#0C2F33"],
  hills: ["#BFDDB4", "#96C28A", "#7DB06C"],
  frame: "#6E4A2C",
  door: "#B9793F",
  path: "#E3CDA0",
  vine: { kind: "daisy", step: 3, colors: ["#FFFFFF", "#FFE48A", "#FFC9A3"] },
  petals: ["#BBD66B", "#F0C35A", "#8FC26B"],
  far: (k, put) => row([-260, -200, -140, -80, -30, 20, 66, 300, 345, 390, 440, 500, 560], (x, i) => put(x, 254 + (i % 2) * 6, 0.72, k.pine(), false)),
  mid: (k, put) =>
    put(28, 300, 1.35, k.tree("#6FAE5C"), false) + put(338, 300, 1.4, k.tree("#83B95E"), false) + put(-70, 302, 1.4, k.pine(), false) + put(430, 302, 1.5, k.pine(), false) + put(-160, 302, 1.5, k.tree("#6FAE5C"), false) + put(520, 302, 1.5, k.tree("#6FAE5C"), false),
  back: (k, put) => row([-220, -150, -90, -30, 30, 80, 280, 332, 390, 450, 520], (x, i) => put(x, 322, 1.05, k.bush(32, 34 + (i % 3) * 5, ["#3F8547", "#5B9C50", "#4A9150"][i % 3]!), false)) + put(60, 338, 1.12, k.lamp(), false) + put(300, 338, 1.12, k.lamp(), false),
  front: (k, put) =>
    [[180, 334, 30, 6], [160, 352, 26, 6], [206, 366, 30, 7]].map(([x, y, a, b]) => `<ellipse cx="${x}" cy="${y}" rx="${a}" ry="${b}" fill="#000" opacity=".09"/>`).join("") +
    row([-180, -110, -50, 6, 52, 306, 352, 410, 480], (x, i) => put(x, 350 + (i % 2) * 8, 1.02, k.fern())) +
    row([-140, -20, 32, 70, 290, 330, 384, 440], (x, i) => put(x, 366 + (i % 3) * 5, i % 2 ? 0.8 : 1.15, k.mushroom(), false)) +
    row([-160, -80, -6, 18, 50, 84, 276, 304, 346, 372, 420], (x, i) => put(x, 384, 0.85, i % 3 === 1 ? k.grass() : k.daisy(i % 3 ? "#CFE0FF" : "#ffffff"))),
  strip: (k, put) =>
    row(STRIP, (x, i) => (i % 4 === 0 ? put(x, 104, 1.3, k.fern()) : "")) +
    row(STRIP, (x, i) => (i % 4 === 2 ? put(x + 4, 104, 1 + (i % 3) * 0.2, k.mushroom(), false) : put(x + 8, 104, 0.9 + (i % 3) * 0.1, i % 4 === 1 ? k.daisy("#ffffff") : i % 4 === 3 ? k.daisy("#FFE48A") : k.grass()))),
};

const sunField: Garden = {
  key: "c",
  name: "向日葵田園",
  seed: 37,
  sky: ["#BFE3F7", "#F2F7E4"],
  night: ["#0A1838", "#1B3350"],
  hills: ["#D8E3A2", "#B9A5DB", "#9CC572"],
  frame: "#F6F1E2",
  door: "#2F8A5B",
  path: "#EFD9A6",
  vine: { kind: "daisy", step: 2, colors: ["#FFC933", "#FFFFFF", "#FFDE7A"] },
  petals: ["#FFD75E", "#CDB6EE", "#FFE9A0"],
  far: (k, put) => row([-240, -120, 10, 60, 316, 370, 480], (x, i) => put(x, 248, 0.55, i % 2 ? k.tree("#8DBB5E") : k.cypress(), false)),
  mid: (k) => [0, 1, 2].map((r) => Array.from({ length: 48 }, (_, i) => `<g transform="translate(${-300 + r * 9 + i * 20} ${284 + r * 9}) scale(${0.42 + r * 0.08})">${k.lavender()}</g>`).join("")).join(""),
  back: (k, put) => row([-250, -205, -160, -115, -70, -28, 12, 46, 80, 282, 318, 352, 392, 436, 480, 525, 570], (x, i) => put(x, 322, 1.02 + (i % 3) * 0.16, k.sunflower())) + k.fence(-300, 100) + k.fence(264, 664),
  front: (k, put) =>
    put(90, 348, 0.95, k.pot(k.hydrangea("#A98BD6")), false) +
    put(270, 348, 0.95, k.pot(k.hydrangea("#A98BD6")), false) +
    row([-200, -140, -90, -46, -8, 14, 34, 56, 306, 326, 346, 368, 410, 460], (x, i) => put(x, 354 + (i % 3) * 5, 1.05, i % 4 === 3 ? k.daisy("#ffffff") : k.lavender())) +
    row([-170, -60, 0, 26, 66, 296, 336, 362, 430], (x, i) => put(x, 382, 0.95, i % 2 ? k.grass() : i % 4 ? k.daisy("#FFD75E", "#B9762C") : k.daisy("#ffffff"))),
  strip: (k, put) =>
    row(STRIP, (x, i) => (i % 5 === 0 ? put(x, 108, 1.02, k.sunflower()) : "")) +
    row(STRIP, (x, i) => put(x + 6, 104, 1 + (i % 3) * 0.12, i % 5 === 0 ? k.grass() : i % 5 === 3 ? k.daisy("#ffffff") : i % 5 === 4 ? k.daisy("#FFD75E", "#B9762C") : k.lavender())),
};

export const GARDENS: Garden[] = [roseGarden, forest, sunField];

/**
 * 這次出現哪一種花園（杜杜龍 2026-12-23「每次點擊的花園都是隨機的」）：每次打開隨機抽，不會跟上一次一樣。
 * last＝上一次的花園；dice＝0～1 的亂數。
 */
export function pickGarden(last: string | null, dice: number): string {
  const pool = GARDENS.filter((g) => g.key !== last);
  return pool[Math.min(pool.length - 1, Math.floor(dice * pool.length))]!.key;
}
