import { GARDEN_NAMES } from "./words.ts";
import type { Plants } from "./plants.ts";

/** 種一棵植物：位置、大小、內容、會不會隨風搖。回傳空字串（植物收進各自的圖層）；直接回傳的圖案＝不會動的背景。 */
export type Put = (x: number, y: number, scale: number, body: string, sway?: boolean) => string;

export type Garden = {
  key: string;
  name: string;
  seed: number;
  /** 天空漸層（白天／夜晚），上到下。 */ sky: [string, string];
  night: [string, string];
  /** 三層山丘，遠到近；最近那一層也是畫面下半部的草地。 */ hills: [string, string, string];
  /** 晚上的三層山丘；沒給就把白天的壓暗。 */ dusk?: [string, string, string];
  frame: string;
  door: string;
  path: string;
  /** 拱門爬藤上開的花（每隔幾片葉子一朵）。 */ vine: { step: number; draw: (k: Plants, i: number) => string };
  /** 飄落的花瓣。 */ petals: string[];
  /** 由遠到近：遠景、中景、門後、門前、畫面最下面一整排。 */
  far: (k: Plants, put: Put) => string;
  /** span＝左右看得到的範圍（畫面外的小花不畫，省時間）。 */ mid: (k: Plants, put: Put, span: [number, number]) => string;
  back: (k: Plants, put: Put) => string;
  front: (k: Plants, put: Put) => string;
  strip: (k: Plants, put: Put) => string;
  /** 拱門上緣再加一層（耶誕：積雪）。 */ cap?: string;
  /** 門開了以後長出來的；沒給就是小樹苗。 */ sprout?: string;
};

/**
 * 三種主題的架構完全一樣，但**各自獨立、元素不混合**（杜杜龍 2026-12-23）：綠櫻桃園只有綠櫻桃、紫錐花園只有紫錐花、白杭菊花海只有白杭菊
 * （共用的只有青草、大門、天空）。位置都在 make()，各主題只給自己的植物。
 */
export type Theme = Omit<Garden, "name" | "far" | "mid" | "back" | "front" | "strip"> & {
  /** 遠方山坡。 */ far: (k: Plants, i: number) => string;
  /** 門兩側最大的主角。 */ big: (k: Plants, i: number) => string;
  /** 山坡上一排排的小花（沒有就是整片草地）。 */ field?: (k: Plants, r: number) => string;
  /** 門後的一排（i＝第幾棵）。 */ tall: (k: Plants, i: number) => string;
  /** 門兩邊的盆栽或籃子（i＝0 左、1 右）。 */ side: (k: Plants, i: number) => string;
  /** 點綴的草；沒給就是青草。 */ grass?: (k: Plants) => string;
  /** 前排、點綴、畫面最下面一整排。 */ main: (k: Plants, i: number) => string;
  small: (k: Plants, i: number) => string;
  low: (k: Plants, i: number) => string;
};
const row = (xs: number[], draw: (x: number, i: number) => string) => xs.map(draw).join("");
const zoom = (s: number, body: string) => `<g transform="scale(${s})">${body}</g>`;
/** 畫面最下面那一排的位置：手機看得到中間 0～390，左右多種一些給平板、電腦（超出畫面的不會畫）。 */
const STRIP = Array.from({ length: 58 }, (_, i) => -450 + i * 23);

export const make = (t: Theme, name = GARDEN_NAMES.find((n) => n.key === t.key)?.label ?? ""): Garden => ({
  ...t,
  name,
  far: (k, put) => row([-420, -330, -250, -170, -20, 84, 276, 380, 520, 610, 700], (x, i) => put(x, 250, 1, t.far(k, i), false)),
  mid: (k, put, [from, to]) => {
    const rows = t.field
      ? [0, 1, 2, 3, 4, 5].map((r) => Array.from({ length: Math.ceil((to - from) / (8 + r * 2.4)) }, (_, i) => `<g transform="translate(${Math.round((from + (r % 2) * 5 + i * (8 + r * 2.4)) * 10) / 10} ${262 + r * (6 + r)})">${t.field!(k, 1.9 + r * 0.6)}</g>`).join("")).join("")
      : "";
    row([-380, -280, -180, -78, 47, 315, 440, 550, 650, 750], (x, i) => put(x, 294 + (i % 2) * 3, 1, t.big(k, i), false));
    return rows;
  },
  back: (k, put) => row([-425, -380, -335, -290, -250, -205, -160, -115, -70, -30, 10, 48, 82, 280, 314, 352, 392, 436, 480, 525, 570, 615, 660, 705, 750], (x, i) => put(x, 326, 0.98 + (i % 3) * 0.12, t.tall(k, i))),
  front: (k, put) => {
    put(93, 348, 1, t.side(k, 0), false);
    put(267, 348, 1, t.side(k, 1), false);
    row([-415, -370, -325, -280, -235, -190, -145, -100, -60, -26, 6, 32, 58, 302, 330, 356, 386, 420, 460, 505, 550, 595, 640, 685], (x, i) => put(x, 354 + (i % 3) * 6, 1, t.main(k, i)));
    row([-350, -260, -170, -80, -8, 20, 46, 72, 290, 316, 344, 372, 440, 530, 620], (x, i) => put(x, 380 + (i % 2) * 5, 1, i % 3 === 1 ? (t.grass?.(k) ?? k.grass()) : t.small(k, i)));
    return "";
  },
  strip: (k, put) => {
    row(STRIP, (x, i) => (i % 2 ? put(x, 104, 1.1, t.grass?.(k) ?? k.grass(), i % 4 === 1) : ""));
    row(STRIP, (x, i) => put(x + 6, 102 + (i % 2) * 4, 1, t.low(k, i)));
    return "";
  },
});

const PURPLES = ["#C46BC0", "#D585CD", "#AE55B0", "#CF74BE"];
const purple = (i: number) => PURPLES[((i % 4) + 4) % 4]!;

export const GARDENS: Garden[] = [
  // 一、綠櫻桃：樹上長的是綠色的櫻桃，不是紅色的。
  make({
    key: "a",
    seed: 11,
    sky: ["#BFE3F5", "#F3F8E8"],
    night: ["#071C2B", "#0F3540"],
    hills: ["#D3E8BC", "#B7DA98", "#94C87A"],
    frame: "#7B5433",
    door: "#C08A50",
    path: "#F0DDB4",
    vine: { step: 2, draw: (k) => k.cherries(0.86) },
    petals: ["#8CC63A", "#79B85A", "#A9D64F"],
    far: (k) => zoom(0.6, k.cherryTree(false)),
    big: (k) => zoom(1.12, k.cherryTree()),
    tall: (k) => k.cherryBush(),
    side: (k) => k.basket(),
    main: (k, i) => (i % 3 === 1 ? k.cherrySprig() : zoom(0.92, k.cherryBush())),
    small: (k) => zoom(0.62, k.cherrySprig()),
    low: (k, i) => (i % 4 === 3 ? k.cherrySprig() : zoom(1.3, k.cherryBush())),
  }),
  // 二、紫錐花。
  make({
    key: "b",
    seed: 23,
    sky: ["#D9E6F8", "#F8F1F4"],
    night: ["#120F2E", "#26264A"],
    hills: ["#C4DDB6", "#9CCB8A", "#84BA70"],
    frame: "#0C603C",
    door: "#2F8A5B",
    path: "#F0DDB4",
    vine: { step: 3, draw: (k, i) => `<g transform="translate(0 -4)">${zoom(0.5, k.coneHead(purple(i)))}</g>` },
    petals: ["#E3A6DD", "#CE86CB", "#F0C6EA"],
    far: (k, i) => zoom(0.3, k.coneflower(purple(i), 60)),
    big: (k, i) => zoom(1.2, k.coneflower(purple(i), 92)),
    field: (k, r) => k.coneDot(r),
    tall: (k, i) => zoom(0.9, k.coneflower(purple(i + 1), 52 + (i % 3) * 11)),
    side: (k) => k.pot(k.coneClump()),
    main: (k, i) => zoom(0.84, k.coneflower(purple(i + 1), 38 + (i % 3) * 7)),
    small: (k, i) => zoom(0.6, k.coneflower(purple(i + 2), 26)),
    low: (k, i) => zoom(i % 3 === 2 ? 0.74 : 1, k.coneflower(purple(i), 40 + (i % 3) * 7)),
  }),
  // 三、白杭菊花海。
  make({
    key: "c",
    seed: 37,
    sky: ["#A9D9F4", "#E9F5EE"],
    night: ["#0A1838", "#1B3350"],
    hills: ["#BFDDAE", "#8FC47E", "#79B469"],
    frame: "#F6F1E2",
    door: "#2F8A5B",
    path: "#EFD9A6",
    vine: { step: 2, draw: (k, i) => k.mumHead(0.62 + (i % 3) * 0.06) },
    petals: ["#FFFFFF", "#FFF8DC", "#F4F9EE"],
    far: (k) => zoom(0.34, k.mumBush()),
    big: (k) => zoom(1.35, k.mum(56)),
    field: (k, r) => k.mumDot(r),
    tall: (k, i) => (i % 2 ? k.mum(30 + (i % 3) * 6) : zoom(0.86, k.mumBush())),
    side: (k) => k.pot(k.mumBush()),
    main: (k, i) => (i % 4 === 2 ? k.mumBush() : k.mum(24 + (i % 3) * 8)),
    small: (k) => zoom(0.8, k.mum(18)),
    low: (k, i) => (i % 3 === 2 ? zoom(1.2, k.mumBush()) : zoom(1.12, k.mum(28 + (i % 3) * 8))),
  }),
];

/**
 * 這次出現哪一種花園（杜杜龍 2026-12-23「每次點擊的花園都是隨機的」）：每次打開隨機抽，不會跟上一次一樣。
 * last＝上一次的花園；dice＝0～1 的亂數。
 */
export function pickGarden(last: string | null, dice: number): string {
  const pool = GARDENS.filter((g) => g.key !== last);
  return pool[Math.min(pool.length - 1, Math.floor(dice * pool.length))]!.key;
}
