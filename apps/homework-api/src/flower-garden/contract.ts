/**
 * 花園（杜杜龍 2026-12-10）前後端共用的資料格式與規則。和「後花園」完全分開，可整包移除（見 docs/rules/homework-app.md「花園：移除方法」）。
 * 這個檔案不 import 任何東西：後端 routes/flower-garden.ts 與 App 的 src/flower-garden/ 都直接讀它。
 */

export type FlowerKind = "thanks" | "praise" | "big";
export const FLOWER_KINDS: FlowerKind[] = ["thanks", "praise", "big"];
export const FLOWER_KIND_LABEL: Record<FlowerKind, string> = { thanks: "謝謝", praise: "讚美", big: "大力表揚" };
export const FLOWER_KIND_NOTE: Record<FlowerKind, string> = { thanks: "謝謝他的幫忙", praise: "值得喝采的事", big: "長出向日葵或豌豆藤" };
/** 次數限制（後端一定檢查，前端只是提示）：每人每天 5 次、同一天對同一人（包括自己）1 次、大力表揚每人每週 2 次。 */
export const FLOWER_LIMITS = { perDay: 5, bigPerWeek: 2, messageMax: 80, trashDays: 30 } as const;
export const FLOWER_PUBLIC_NOTE = "所有登入的人都看得到這句話";

/** 花的品種（程式照規則決定，不用 AI）：謝謝＝雛菊／鬱金香、讚美＝玫瑰／波斯菊、大力表揚＝向日葵／豌豆藤。 */
export type FlowerSpecies = "daisy" | "tulip" | "rose" | "cosmos" | "sunflower" | "pea";
const SPECIES_OF: Record<FlowerKind, [FlowerSpecies, FlowerSpecies]> = { thanks: ["daisy", "tulip"], praise: ["rose", "cosmos"], big: ["sunflower", "pea"] };
const SPECIES_CODE: Record<FlowerSpecies, string> = { daisy: "d", tulip: "t", rose: "r", cosmos: "c", sunflower: "s", pea: "p" };
const CODE_SPECIES: Record<string, FlowerSpecies> = { d: "daisy", t: "tulip", r: "rose", c: "cosmos", s: "sunflower", p: "pea" };

/** 每個人的花圃配色（6 組，依會員編號固定）：花色跟著收花人的花圃走。 */
export const FLOWER_PALETTES: { name: string; petals: [string, string]; center: string }[] = [
  { name: "蜜桃", petals: ["#ff9e8a", "#ffc4a8"], center: "#ffd23f" },
  { name: "薰衣草", petals: ["#b79cf0", "#d9c8ff"], center: "#ffe066" },
  { name: "天空", petals: ["#7cc4f0", "#b8e2ff"], center: "#ffd23f" },
  { name: "櫻花", petals: ["#ff8fc0", "#ffc2dc"], center: "#ffe9a8" },
  { name: "檸檬", petals: ["#ffd84d", "#fff0a0"], center: "#e8833a" },
  { name: "珊瑚", petals: ["#ff7a6b", "#ffb199"], center: "#fff2b0" },
];

/** 字串雜湊（FNV-1a，32 位元）：配色與品種都用它，前後端算出來一樣。 */
export function flowerHash(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i += 1) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}
export const paletteOf = (memberId: string) => flowerHash(memberId) % FLOWER_PALETTES.length;
/** 一朵花的樣式代碼：品種一個字母＋配色一個數字，例如 "s3"＝第 4 組配色的向日葵。存進資料庫的 style。 */
export function flowerStyle(kind: FlowerKind, toMember: string, thanksId: string): string {
  const pair = SPECIES_OF[kind];
  return `${SPECIES_CODE[pair[flowerHash(thanksId) % 2]!]}${paletteOf(toMember)}`;
}
/** 花圃裡每朵花的代碼：樣式＋（送給自己就加 *）。 */
export function parseBloom(code: string): { species: FlowerSpecies; palette: number; self: boolean } {
  return { species: CODE_SPECIES[code[0] ?? "d"] ?? "daisy", palette: Math.min(FLOWER_PALETTES.length - 1, Math.max(0, Number(code[1] ?? 0) || 0)), self: code.endsWith("*") };
}
export const kindOfSpecies = (s: FlowerSpecies): FlowerKind => (s === "sunflower" || s === "pea" ? "big" : s === "rose" || s === "cosmos" ? "praise" : "thanks");

/** 台北日期與週（每天、每週次數都用台北時間算）。週＝那一週星期一的日期。 */
export const taipeiDay = (t = Date.now()) => new Date(t + 8 * 3600_000).toISOString().slice(0, 10);
export function taipeiWeek(t = Date.now()): string {
  const d = new Date(t + 8 * 3600_000);
  const back = (d.getUTCDay() + 6) % 7;
  return new Date(d.getTime() - back * 86400_000).toISOString().slice(0, 10);
}
/** 那句話：去頭尾空白、最多 80 字（以字元算，表情符號算 1 個字）。超過回傳 null。 */
export function cleanMessage(v: unknown): string | null {
  const s = typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "";
  return [...s].length > FLOWER_LIMITS.messageMax ? null : s;
}

// ───────────── API 資料格式 ─────────────
export type FlowerCourse = { id: string; title: string; status: string; mine: boolean; flowers: number; people: number };
export type FlowerCourses = { courses: FlowerCourse[]; defaultId: string | null };
export type FlowerRole = "student" | "teacher" | "manager";
export type FlowerPlot = {
  memberId: string;
  name: string;
  avatarUrl: string | null;
  role: FlowerRole;
  palette: number;
  /** 花圃裡每朵花的代碼（舊到新），見 parseBloom。 */
  blooms: string[];
  count: number;
  /** 被幾個人感謝過（不算自己）。 */
  thankers: number;
  mine: boolean;
  hidden: boolean;
  /** 我今天已經感謝過他（同一天對同一人只能 1 次）。 */
  thankedToday: boolean;
};
export type FlowerIsland = { id: string; name: string; kind: "main" | "group" | "all"; plots: FlowerPlot[] };
export type FlowerMe = {
  memberId: string;
  /** 是這門課程的成員（才能送花）。 */
  inCourse: boolean;
  /** 班主任、助教或超級管理員：可以移除這門課程裡任何一則感謝、匯出。 */
  canModerate: boolean;
  hidden: boolean;
  leftToday: number;
  bigLeft: number;
  /** 上次看過之後，別人送給我的新花。 */
  newCount: number;
};
export type FlowerGardenView = { course: { id: string; title: string; status: string }; me: FlowerMe; islands: FlowerIsland[]; total: number };
export type FlowerItem = { id: string; from: string; fromName: string; to: string; kind: FlowerKind; message: string; style: string; day: string; createdAt: string; self: boolean; canDelete: boolean };
export type FlowerPlotDetail = { plot: Omit<FlowerPlot, "blooms">; flowers: FlowerItem[] };
export type FlowerDeletedItem = { id: string; from: string; fromName: string; to: string; toName: string; kind: FlowerKind; message: string; day: string; deletedAt: string; deletedByName: string; purgeOn: string };
export type FlowerSendResult = { id: string; style: string; leftToday: number; bigLeft: number };
export type FlowerExport = { title: string; rows: string[][] };
/** 3D 花園一次讀這門課程看得到的每一朵花（範本畫面自己排花圃）。 */
export type FlowerSeed = { id: string; from: string; to: string; kind: FlowerKind; message: string; style: string; createdAt: string };
