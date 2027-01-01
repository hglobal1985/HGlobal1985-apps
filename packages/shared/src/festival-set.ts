/** 節日佈景的設定（後台「節日佈景」）：每一檔用哪一款、什麼時候。讀出來一定是合法的；前台不用這一份。 */
import { isSkin, type SkinId, skinName } from "./festival.ts";
import { realDay } from "./time.ts";

/** 什麼時候。month、day 從 1 開始；week：0＝星期日；nth：5＝最後一個；before、after＝前後各多幾天。 */
export type When =
  | { how: "solar"; from: string; to: string }
  | { how: "lunar"; month: number; day: number; before: number; after: number }
  | { how: "nth"; month: number; nth: number; week: number; before: number; after: number }
  | { how: "once"; from: string; to: string };
export type How = When["how"];
export type Festival = { id: string; title: string; skin: SkinId; on: boolean; when: When };
/** known＝存的那時候內建的有哪幾檔：之後新做好的月份會自己加進來；他自己拿掉的不會又跑回來。 */
export type FestivalSettings = { list: Festival[]; known?: string[] };

export const FESTIVAL_MAX = 30;
export const FESTIVAL_TITLE = 12;
/** 前後最多各多幾天。 */
export const AROUND_MAX = 40;
/** 一個月一款，整年接在一起：代號（也是佈景的名字）、檔期名稱、從哪一天、到哪一天。 */
const YEAR: readonly (readonly [SkinId, string, string, string])[] = [
  ["xmas", "耶誕節", "12-01", "12-31"],
  ["nye", "元旦跨年", "01-01", "01-31"],
  ["cny", "賀新年", "02-01", "02-29"],
  ["sakura", "櫻花春遊", "03-01", "03-31"],
  ["kids", "兒童節快樂", "04-01", "04-30"],
  ["carnation", "溫馨五月", "05-01", "05-31"],
  ["dragonboat", "龍舟端午", "06-01", "06-30"],
  ["ocean", "夏日海洋", "07-01", "07-31"],
  ["camping", "爸爸節快樂", "08-01", "08-31"],
  ["moon", "月圓中秋", "09-01", "09-30"],
  ["national", "雙十國慶", "10-01", "10-31"],
  ["maple", "楓紅時節", "11-01", "11-30"],
];
const BUILT_IN: Festival[] = YEAR.map(([id, title, from, to]) => ({ id, title, skin: id, on: true, when: { how: "solar", from, to } }));
const KNOWN = BUILT_IN.map((x) => x.id);
export const DEFAULT_FESTIVALS: FestivalSettings = { list: BUILT_IN, known: KNOWN };
/** 還沒有記 known 以前存的（或舊的預覽版存的），那時候只有這兩檔。 */
const OLD = ["xmas", "nye"];

const MONTH_DAYS = [31, 29, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
const int = (v: unknown, lo: number, hi: number, def: number): number => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, Math.round(v))) : def);
const monthDay = (v: unknown, def: string): string => {
  const m = /^(\d\d)-(\d\d)$/.exec(typeof v === "string" ? v : "");
  return m && Number(m[2]) >= 1 && Number(m[2]) <= (MONTH_DAYS[Number(m[1]) - 1] ?? 0) ? m[0] : def;
};
function cleanWhen(v: unknown): When | null {
  const w = (v && typeof v === "object" ? v : {}) as Record<string, unknown>;
  const around = { before: int(w.before, 0, AROUND_MAX, 0), after: int(w.after, 0, AROUND_MAX, 0) };
  if (w.how === "solar") return { how: "solar", from: monthDay(w.from, "12-01"), to: monthDay(w.to, "12-31") };
  if (w.how === "lunar") return { how: "lunar", month: int(w.month, 1, 12, 1), day: int(w.day, 1, 30, 1), ...around };
  if (w.how === "nth") return { how: "nth", month: int(w.month, 1, 12, 5), nth: int(w.nth, 1, 5, 2), week: int(w.week, 0, 6, 0), ...around };
  if (w.how !== "once") return null;
  const [from, to] = [realDay(w.from), realDay(w.to)];
  return from && to ? { how: "once", from: from < to ? from : to, to: from < to ? to : from } : null;
}
export function cleanFestivals(v: unknown): FestivalSettings {
  const list = (v as { list?: unknown } | null)?.list;
  if (!Array.isArray(list)) return DEFAULT_FESTIVALS;
  const seen = new Set<string>();
  const out: Festival[] = [];
  for (const x of list as Partial<Festival>[]) {
    const when = cleanWhen(x?.when);
    const id = typeof x?.id === "string" && /^[\w-]{1,40}$/.test(x.id) ? x.id : "";
    if (!when || !id || seen.has(id) || !isSkin(x.skin) || out.length >= FESTIVAL_MAX) continue;
    seen.add(id);
    const title = typeof x.title === "string" ? [...x.title.trim()].slice(0, FESTIVAL_TITLE).join("") : "";
    out.push({ id, title: title || skinName(x.skin), skin: x.skin, on: x.on !== false, when });
  }
  const known = (v as { known?: unknown }).known;
  const had: unknown[] = Array.isArray(known) ? known : OLD;
  // 全部清空＝不要過節，不可以自己補回去。
  if (list.length) for (const x of BUILT_IN) if (!had.includes(x.id) && !seen.has(x.id) && !out.some((y) => y.skin === x.skin) && out.length < FESTIVAL_MAX) out.push(x);
  return { list: out, known: KNOWN };
}
