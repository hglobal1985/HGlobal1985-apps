/** 這支手機的個人偏好：格式和「舊版偏好怎麼帶過來」（純計算，測試看 tests/prefs.test.ts）。 */
export type Prefs = {
  /** 深色模式：auto＝跟著手機。 */
  mode: "auto" | "light" | "dark";
  /** 簡單畫面（取代以前的至尊模式）：字更大、只留常用的。 */
  simple: boolean;
  /** 自己調的字體倍數 0.7～2.2（沒開簡單畫面時最多用到 1.5，見 theme/fit.ts）。 */
  size: number;
  /** 跟著手機的字體大小。 */
  follow: boolean;
  /** 文字加粗。 */
  bold: boolean;
  /** 按鈕音效。 */
  sound: boolean;
  /** 震動。 */
  buzz: boolean;
  /** 背景音樂。 */
  music: boolean;
  /** 過節時自己切回經典校園的那幾檔（shared 的 festival.ts 的 key）。 */
  away: readonly string[];
};
export const PREFS_KEY = "hg:prefs:v1";
/** 舊網站的至尊模式偏好；只讀，不刪。 */
export const OLD_ELDER_KEY = "elder-mode:v1";
/** 聲音、震動、音樂預設都開（杜杜龍第 7 題選②）。 */
export const PREFS_DEFAULT: Prefs = { mode: "auto", simple: false, size: 1, follow: true, bold: false, sound: true, buzz: true, music: true, away: [] };

const bool = (v: unknown, d: boolean) => (typeof v === "boolean" ? v : d);
function parse(raw: string | null): Record<string, unknown> | null {
  if (!raw) return null;
  try {
    const v: unknown = JSON.parse(raw);
    return v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}
const sizeOf = (v: unknown, d: number) => {
  const n = Number(v);
  return Number.isFinite(n) && n > 0 ? Math.min(2.2, Math.max(0.7, Math.round(n * 10) / 10)) : d;
};

/** 讀出偏好：新的有就用新的；沒有就把舊網站的「至尊模式、字體大小」帶過來。 */
export function readPrefs(raw: string | null, oldElder: string | null): Prefs {
  const v = parse(raw);
  if (v)
    return {
      mode: v.mode === "light" || v.mode === "dark" ? v.mode : "auto",
      simple: bool(v.simple, false),
      size: sizeOf(v.size, PREFS_DEFAULT.size),
      follow: bool(v.follow, true),
      bold: bool(v.bold, false),
      sound: bool(v.sound, true),
      buzz: bool(v.buzz, true),
      music: bool(v.music, true),
      away: Array.isArray(v.away) ? v.away.filter((x) => typeof x === "string") : [],
    };
  const e = parse(oldElder);
  if (!e) return PREFS_DEFAULT;
  // 只有正在用至尊模式的人才帶字的大小；沒在用的人維持一般大小。
  const simple = e.on === true;
  return { ...PREFS_DEFAULT, simple, size: simple ? Math.max(1, sizeOf(e.size, 1.5)) : 1, follow: e.followSystem !== false, bold: simple && e.bold === true };
}
