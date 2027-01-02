import { type ReelTab, type ReelTopicTab, REEL_TABS, REEL_TOPIC_TABS } from "../stage.ts";
import { NAS_LIMITS, NAS_RULES, NAS_SEE, type NasRules } from "../nas.ts";
import { isDownloadWho } from "../gate-download.ts";
import { setting, shape } from "./def.ts";
import { cleanRibbons, RIBBONS } from "./ribbons.ts";

/** 短影音怎麼排（後台「短影音設定」）。每一格的白話說明在 apps/app/src/features/admin/reels-settings/rules.ts。 */
export type ReelRules = {
  /** 一支播幾秒、播幾輪就自己換下一支（0＝一直重播，要自己滑）。 */
  clipSec: number;
  loops: number;
  /** 打開時最前面放幾支「開場短影音」。 */
  openers: number;
  /** 每滑幾支插一頁（0＝不插）：課表與活動海報、為你推薦、請訪客登入。 */
  edmEvery: number;
  picksEvery: number;
  promoEvery: number;
  /** 哪些活動海報可以出現：這個月往前、往後幾個月（往後 99＝以後的都可以）、沒有日期的要不要。 */
  edmBack: number;
  edmAhead: number;
  edmUndated: boolean;
  /** 連續幾支之內，同一門課、同一個系列最多幾支；同一個系列最多連續幾支。 */
  mixWindow: number;
  maxSameCourse: number;
  maxSameSeries: number;
  maxInARow: number;
  /** 四大專區輪流出現、隨機程度（%）、每個系列機會平均的強度（%）。 */
  zoneRotate: boolean;
  randomPct: number;
  seriesBalance: number;
  /** 會員喜歡什麼：按讚、看得久加幾分；停留幾秒才算有興趣、看滿幾秒算最有興趣；不到幾秒就滑走扣幾分；幾天後影響減半。 */
  wLike: number;
  wDwell: number;
  dwellSec: number;
  fullSec: number;
  skipSec: number;
  wSkip: number;
  halfLifeDays: number;
  /** 排序：個人興趣、新內容、熱門各佔多少；新內容幾天後減半；每 100 支隨機挑幾支；看過的幾小時內排到最後。 */
  wPersonal: number;
  wFresh: number;
  freshHalfDays: number;
  wPop: number;
  explorePct: number;
  seenHours: number;
  /** 上面那一排分類的順序、要不要顯示。「推薦」一定會顯示。 */
  tabs: ReelTabRow[];
  /** 營養、美容…產品示範這八類：影片的品牌、分類、關鍵字、名稱、課程名稱裡有任何一個詞就算。 */
  topics: Record<ReelTopicTab, string[]>;
};
export type ReelTabRow = { key: ReelTab; on: boolean };
const RULES: ReelRules = {
  clipSec: 50, loops: 1, openers: 10,
  edmEvery: 8, picksEvery: 16, promoEvery: 10, edmBack: 1, edmAhead: 99, edmUndated: true,
  mixWindow: 10, maxSameCourse: 1, maxSameSeries: 2, maxInARow: 2,
  zoneRotate: true, randomPct: 60, seriesBalance: 100,
  wLike: 3, wDwell: 2, dwellSec: 5, fullSec: 30, skipSec: 1.5, wSkip: 0.5, halfLifeDays: 30,
  wPersonal: 1, wFresh: 3, freshHalfDays: 7, wPop: 0.5, explorePct: 10, seenHours: 24,
  tabs: REEL_TABS.map((key) => ({ key, on: true })),
  topics: {
    food: ["營養", "紐崔萊", "真食力", "蛋白", "益生菌", "免疫力", "健康飲食", "護肝", "魚油"],
    beauty: ["美容", "雅姿", "雅芝", "美護髮", "美髮", "身體護理", "肌膚", "護膚", "彩妝", "底妝", "抗老", "美力之星"],
    tech: ["高科技", "益之源", "淨水", "逸新", "空清", "空氣清淨", "清淨機", "電磁爐"],
    // 不寫「成功、領導、OPP」：每一場大會和週會都有，會把這一類塞滿。
    biz: ["安麗事業", "創業", "我為何做安麗", "事業機會", "事業說明", "獎金制度", "市場計畫", "被動收入", "直銷"],
    give: ["公益", "慈善", "希望工場", "追夢", "志工", "偏鄉", "弱勢", "淨灘"],
    home: ["日用品", "家庭清潔", "家事清潔", "口腔", "牙膏", "牙刷", "潔牙", "牙線", "洗衣", "洗碗", "清潔劑", "漂白"],
    cook: ["烹飪", "料理", "食譜", "鍋具", "燉炒鍋", "食用油", "醬油", "下廚", "廚房"],
    demo: ["產品示範", "示範影片", "實測", "溶解", "使用方法", "使用教學", "操作教學", "開箱"],
  },
};
/** 整理後台寫的詞：去掉空白和重複的，一類最多 60 個。 */
export const cleanTopicWords = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).flatMap((x) => (typeof x === "string" && x.trim() ? [x.trim().slice(0, 20)] : [])))].slice(0, 60);
const cleanTopics = (v: unknown): ReelRules["topics"] => {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(REEL_TOPIC_TABS.map((k) => [k, Array.isArray(s[k]) ? cleanTopicWords(s[k]) : RULES.topics[k]])) as ReelRules["topics"];
};
/** 整理分類的順序：不認得的、重複的拿掉，以後新增的補在最後面；「推薦」不能關。 */
export const cleanTabs = (v: unknown): ReelTabRow[] => {
  const had = (Array.isArray(v) ? v : []) as Partial<ReelTabRow>[];
  const keys = [...new Set([...had.flatMap((x) => REEL_TABS.find((k) => k === x?.key) ?? []), ...REEL_TABS])];
  return keys.map((key) => ({ key, on: key === "for" || had.find((x) => x?.key === key)?.on !== false }));
};
/** 前台看到的那一排。 */
export const tabsOn = (r: Pick<ReelRules, "tabs">): ReelTab[] => r.tabs.flatMap((x) => (x.on ? [x.key] : []));
/** 每一格最小、最大可以填多少（後台畫面也讀這一份）。 */
export const REEL_LIMITS: { [K in keyof ReelRules as ReelRules[K] extends number ? K : never]: [min: number, max: number] } = {
  clipSec: [10, 600], loops: [0, 10], openers: [0, 10],
  edmEvery: [0, 100], picksEvery: [0, 100], promoEvery: [0, 100], edmBack: [0, 24], edmAhead: [0, 99],
  mixWindow: [2, 50], maxSameCourse: [1, 10], maxSameSeries: [1, 10], maxInARow: [1, 20],
  randomPct: [0, 100], seriesBalance: [0, 100],
  wLike: [0, 50], wDwell: [0, 50], dwellSec: [1, 600], fullSec: [1, 3600], skipSec: [0, 60], wSkip: [0, 50], halfLifeDays: [1, 365],
  wPersonal: [0, 20], wFresh: [0, 50], freshHalfDays: [1, 365], wPop: [0, 20], explorePct: [0, 100], seenHours: [0, 720],
};
const WHOLE = ["clipSec", "loops", "openers", "edmEvery", "picksEvery", "promoEvery", "edmBack", "edmAhead", "mixWindow", "maxSameCourse", "maxSameSeries", "maxInARow"] as const;
const rules = shape(RULES, REEL_LIMITS);

/**
 * 播放頻率：專區 → 系列 → 課程 → 區塊 → 單一教材，每一層可以調幾倍；一支出現的機會＝各層相乘，任何一層是 0＝不出現。
 * 沒寫＝平常（1 倍）。專區的倍數也決定四大專區輪流時各輪到幾次。
 */
export const TUNE_LAYERS = ["zone", "series", "course", "block", "lesson"] as const;
export type TuneLayer = (typeof TUNE_LAYERS)[number];
export type ReelTune = Record<TuneLayer, Record<string, number>>;
export const TUNE_STEPS: readonly { w: number; label: string }[] = [
  { w: 0, label: "不出現" },
  { w: 0.5, label: "較少" },
  { w: 1, label: "平常" },
  { w: 2, label: "較多" },
  { w: 3, label: "很多" },
];
const NO_TUNE: ReelTune = { zone: {}, series: {}, course: {}, block: {}, lesson: {} };
function cleanTune(v: unknown): ReelTune {
  const s = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  return Object.fromEntries(
    TUNE_LAYERS.map((k) => {
      const list = s[k] && typeof s[k] === "object" ? Object.entries(s[k] as Record<string, unknown>) : [];
      const ok = list.flatMap(([id, w]): [string, number][] => (typeof w === "number" && Number.isFinite(w) && w !== 1 && id.length <= 120 ? [[id, Math.min(5, Math.max(0, Math.round(w * 100) / 100))]] : []));
      return [k, Object.fromEntries(ok.slice(0, 2000))];
    }),
  ) as ReelTune;
}

/** 學習時數：看到幾成算開始學（出現在「學習中」）、幾成算看完、幾秒回報一次。 */
export type LearnRules = { startPct: number; donePct: number; everySec: number };
const LEARN: LearnRules = { startPct: 1, donePct: 95, everySec: 60 };
export const LEARN_LIMITS: Record<keyof LearnRules, [min: number, max: number]> = { startPct: [1, 100], donePct: [50, 100], everySec: [30, 300] };

/** 「watch」這一區的設定（誰負責見 docs/new/07-分工.md）。 */
const nasRules = shape<NasRules>(NAS_RULES, NAS_LIMITS);
export const watchSettings = {
  ribbons: setting(RIBBONS, cleanRibbons, true),
  learn: setting(LEARN, shape(LEARN, LEARN_LIMITS)),
  reels: setting(RULES, (v) => {
    const r = rules(v);
    for (const k of WHOLE) r[k] = Math.round(r[k]);
    const more = v as { topics?: unknown; tabs?: unknown } | null;
    return { ...r, tabs: cleanTabs(more?.tabs), topics: cleanTopics(more?.topics) };
  }),
  /** 放微信影片的 NAS（後台「NAS 影片庫」）；全部是整數。 */
  nas: setting(NAS_RULES, (v) => {
    const r = nasRules(v);
    for (const k of Object.keys(NAS_LIMITS) as (keyof typeof NAS_LIMITS)[]) r[k] = Math.round(r[k]);
    const x = (v ?? {}) as { see?: unknown; saveWho?: unknown };
    r.see = NAS_SEE.find((o) => o.key === x.see)?.key ?? NAS_RULES.see;
    r.saveWho = isDownloadWho(x.saveWho) && x.saveWho ? x.saveWho : NAS_RULES.saveWho;
    return r;
  }),
  reel_tune: setting(NO_TUNE, cleanTune),
  /** 短影音成效的建議按過「先不要」：哪一個 → 到哪一天以前不再出現。 */
  reel_tips: setting({ no: {} as Record<string, string> }, (v) => {
    const no = (v as { no?: unknown } | null)?.no;
    return { no: Object.fromEntries(Object.entries(no && typeof no === "object" ? no : {}).filter((x): x is [string, string] => typeof x[1] === "string").slice(-100)) };
  }),
};
