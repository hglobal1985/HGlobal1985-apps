/** 搜尋：結果的格式，和後台可以調的每一個門檻（說明文字在後台那一頁：features/admin/search/words.ts）。 */
import type { HeadKey } from "../gate.ts";
import type { AlbumShot } from "./album.ts";
import type { Tile } from "./tile.ts";

/** [預設, 最小, 最大]；開關只有預設。名稱沿用舊網站的，搬資料才接得起來。 */
const NUMBERS = {
  semanticMin: [0.62, 0.4, 0.9], semanticLimit: [100, 5, 200], lexBonus: [0.3, 0, 1], lexPenalty: [0.5, 0, 1], lexPenaltyAll: [0.08, 0, 0.5],
  phoneticMinSyllables: [2, 1, 4], synonymTypoFrom: [3, 2, 9], synonymExpandMinChars: [2, 1, 6], synonymShortBelow: [3, 2, 6], synonymShortMax: [5, 0, 30], phoneticTypoFrom: [4, 3, 9], phoneticCoverPct: [75, 40, 100], phoneticLongMinSyllables: [4, 2, 10], phoneticMaxSyllables: [40, 10, 80],
  fuzzyMaxDiff: [2, 0, 3], charsMinLen: [3, 2, 6],
  relatedBelow: [8, 1, 30], relatedMax: [30, 5, 60], relatedMinScore: [3, 1, 20], gramScore2: [3, 1, 20], gramScore3: [6, 1, 30], gramScore4: [10, 1, 40], gramCommonPct: [30, 5, 100],
  searchMemoryMinutes: [15, 1, 720],
} as const satisfies Record<string, readonly [number, number, number]>;
const SWITCHES = { semanticEnabled: true, phoneticEnabled: true, synonymPhonetic: true, phoneticFiller: true, fuzzyEnabled: true, charsEnabled: true, relatedEnabled: true, looseEnabled: true, chaptersShuffle: true, listCardsLast: true, showLocked: true } as const;
/** 意思相近搜尋要找哪幾類；每一類可以加分、排先後。 */
export const NEAR_KINDS = { course: "課程", lesson: "教材", section: "區塊", series: "系列", center: "中心", intro: "課程介紹", edm: "海報", photo: "照片" } as const;
export type NearKind = keyof typeof NEAR_KINDS;
const PRIO: Record<NearKind, number> = { series: 1, center: 2, lesson: 3, section: 4, intro: 5, edm: 6, photo: 7, course: 9 };

export type SearchNumber = keyof typeof NUMBERS;
export type SearchSwitch = keyof typeof SWITCHES;
export type SearchSetting = Record<SearchNumber, number> & Record<SearchSwitch, boolean> & {
  near: Record<NearKind, { on: boolean; boost: number; prio: number }>;
  /** 搜尋框下面的一鍵標籤。 */
  tags: string[];
};
export const searchRange = (k: SearchNumber): readonly [number, number, number] => NUMBERS[k];
export const SEARCH_NUMBERS = Object.keys(NUMBERS) as SearchNumber[];
export const SEARCH_SWITCHES = Object.keys(SWITCHES) as SearchSwitch[];
const TAGS = ["表揚大會", "淨水器", "空氣清淨機", "保養", "營養", "開場"];
const fit = (v: unknown, def: number, lo: number, hi: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : def);
export function cleanSearch(v: unknown): SearchSetting {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown> & Partial<SearchSetting>;
  const nums = Object.fromEntries(SEARCH_NUMBERS.map((k) => [k, fit(s[k], NUMBERS[k][0], NUMBERS[k][1], NUMBERS[k][2])])) as Record<SearchNumber, number>;
  const flags = Object.fromEntries(SEARCH_SWITCHES.map((k) => [k, typeof s[k] === "boolean" ? s[k] : SWITCHES[k]])) as Record<SearchSwitch, boolean>;
  const near = Object.fromEntries((Object.keys(NEAR_KINDS) as NearKind[]).map((k) => {
    const x = s.near?.[k];
    return [k, { on: typeof x?.on === "boolean" ? x.on : true, boost: fit(x?.boost, 0, 0, 0.4), prio: fit(x?.prio, PRIO[k], 1, 9) }];
  })) as SearchSetting["near"];
  const tags = Array.isArray(s.tags) ? [...new Set(s.tags.filter((t): t is string => typeof t === "string").map((t) => t.trim().slice(0, 12)).filter(Boolean))].slice(0, 20) : TAGS;
  return { ...nums, ...flags, near, tags };
}

/** 搜尋結果分成哪幾組；第一組「教材」是主要的結果。 */
export const FOUND = { lesson: "教材", course: "課程", person: "人物", series: "系列", brand: "品牌", center: "中心", recipe: "食譜", photo: "照片", file: "檔案" } as const;
export type FoundKind = keyof typeof FOUND;
export type FoundGroup = { kind: FoundKind; total: number; items: Tile[] };
export type SearchPage = {
  /** 整理過、真正拿去找的字。 */
  q: string;
  /** exact 照字面找到的；near 沒有完全符合，列的是相近的；none 什麼都沒有。 */
  how: "exact" | "near" | "none";
  groups: FoundGroup[];
  /** 剛好是一位分享者的全名：列的是他的教材。 */
  person: Tile | null;
  /** 接下來可以打的詞。 */
  terms: string[];
  /** 網址帶 &zones=1 才有（找課頁）：照找課的每一區分，一區先給幾筆；這時 groups 只有種類和數量。 */
  zones?: SearchZone[];
};
/** 找課的一區找到幾個。左邊沒有的那一區（這種身分不列）找到了也照樣給。 */
export type SearchZone = { key: HeadKey; title: string; total: number; items: Tile[]; /** 這一區找到的有哪幾種、各幾個。 */ kinds: { kind: FoundKind; total: number }[] };
/** 影片裡講到這句話：從那一秒開始播。 */
export type FoundLine = { tile: Tile; sec: number; text: string };
/** 檔案裡寫到這句話：第幾頁；file＝附件的編號，name＝檔名。 */
export type FoundText = { tile: Tile; file: string; name: string; page: number; text: string };
/** GET /search/more?q=&kind=&after=：只看一種，一頁一頁拿。 */
export type SearchMore = { items: Tile[]; next: string | null; total: number };
/** GET /search/deep?q=&n=（n＝照字面找到幾筆，記「大家在找什麼」用）：要多等一下的（意思相近、影片裡講過的話、檔案裡寫到的）。more＝還有幾筆沒列，加 &all=1 就全部給。 */
export type SearchDeep = { near: Tile[]; more: number; lines: FoundLine[]; pages: FoundText[] };
/** GET /search/photos?q=：意思相近的海報和照片（相簿裡搜尋「下午茶」，找得到寫「午茶交流會」的海報）。 */
export type SearchPhotos = { items: AlbumShot[] };
/** POST /admin/search/try { q, set }：用還沒發布的設定試找一次。 */
export type SearchTry = {
  q: string;
  how: SearchPage["how"];
  /** 照字面找到幾筆，和排在前面的那幾筆。 */
  total: number;
  hits: { kind: FoundKind; title: string }[];
  /** 照意思找最像的 20 筆；pass＝過得了門檻，會列出來。 */
  near: { kind: NearKind; title: string; score: number; pass: boolean }[];
  /** 不能照意思找的原因；可以找時是空的。 */
  note: string;
};

/** 把口頭語拿掉：「幫我找銅章會議的影片」→「銅章會議」。 */
const HEAD = ["哈囉", "嗨", "你好", "您好", "喂", "請問", "請幫我找", "請幫我搜尋", "幫我找", "幫我搜尋", "我要找", "我想找", "我要看", "我想看", "我想聽", "我要聽", "找一下", "搜尋", "有沒有"];
const TAIL = ["的影片", "的課程", "的分享", "的教材", "的課", "一下", "好嗎", "好不好", "謝謝你", "謝謝", "喔", "哦", "吧", "呢", "嗎"];
export function dropFillers(q: string): string {
  let s = q.trim();
  for (let go = true; go; ) {
    go = false;
    for (const f of HEAD) if (s.startsWith(f) && s.length > f.length) [s, go] = [s.slice(f.length).trim(), true];
    for (const f of TAIL) if (s.endsWith(f) && s.length > f.length) [s, go] = [s.slice(0, -f.length).trim(), true];
  }
  return s || q.trim();
}
