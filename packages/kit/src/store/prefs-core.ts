/** 這支手機的個人偏好：格式和「舊版偏好怎麼帶過來」（純計算，測試看 tests/prefs.test.ts）。 */
/** 工具列最右邊那顆靜音鈕管的兩項；影片、課程、短影音自己的聲音不歸它管（那是他自己按播放的）。 */
const LOUD = ["music", "sound"] as const;
export type Loud = (typeof LOUD)[number];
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
  /** 靜音鈕恢復時要打開哪幾項：兩項都安靜之前，最後還開著的是哪些（withPatch 會記）。 */
  back: readonly Loud[];
  /**
   * 兩項都關著，是不是他自己關的。2026-12-28 有半天「每次進來先靜音」，把每個人都存成關著，分不出來：
   * 沒有這個記號的，照 back 打開一次（stage/run/head.ts 同一條規則）；之後他自己關的就記住。
   */
  awake: true;
  /** 過節時自己切回經典校園的那幾檔（shared 的 festival.ts 的 key）。 */
  away: readonly string[];
};
export const PREFS_KEY = "hg:prefs:v1";
/** 舊網站的至尊模式偏好；只讀，不刪。 */
export const OLD_ELDER_KEY = "elder-mode:v1";
/** 聲音、震動、音樂預設都開（杜杜龍第 7 題選②）。 */
export const PREFS_DEFAULT: Prefs = { mode: "auto", simple: false, size: 1, follow: true, bold: false, sound: true, buzz: true, music: true, back: LOUD, awake: true, away: [] };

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
  if (v) {
    const back = Array.isArray(v.back) ? LOUD.filter((k) => (v.back as unknown[]).includes(k)) : LOUD;
    const hushed = v.awake !== true && v.music === false && v.sound === false;
    return {
      mode: v.mode === "light" || v.mode === "dark" ? v.mode : "auto",
      simple: bool(v.simple, false),
      size: sizeOf(v.size, PREFS_DEFAULT.size),
      follow: bool(v.follow, true),
      bold: bool(v.bold, false),
      sound: hushed ? back.includes("sound") : bool(v.sound, true),
      buzz: bool(v.buzz, true),
      music: hushed ? back.includes("music") : bool(v.music, true),
      back,
      awake: true,
      away: Array.isArray(v.away) ? v.away.filter((x) => typeof x === "string") : [],
    };
  }
  const e = parse(oldElder);
  if (!e) return PREFS_DEFAULT;
  // 只有正在用至尊模式的人才帶字的大小；沒在用的人維持一般大小。
  const simple = e.on === true;
  return { ...PREFS_DEFAULT, simple, size: simple ? Math.max(1, sizeOf(e.size, 1.5)) : 1, follow: e.followSystem !== false, bold: simple && e.bold === true };
}

const loudOf = (p: Pick<Prefs, Loud>): Loud[] => LOUD.filter((k) => p[k]);
/** 改偏好。不管從設定頁還是靜音鈕，兩項都安靜的那一刻，記住剛剛還開著的是哪些，等一下才知道要恢復什麼。 */
export function withPatch(old: Prefs, patch: Partial<Prefs>): Prefs {
  const next = { ...old, ...patch };
  const was = loudOf(old);
  return was.length && !loudOf(next).length ? { ...next, back: was } : next;
}
/** 現在是不是靜音。hasMusic＝真的有背景音樂可以放（後台沒開、這台不能播時，只看按鈕的聲音）。 */
export const isMuted = (p: Pick<Prefs, Loud>, hasMusic: boolean): boolean => !p.sound && !(p.music && hasMusic);
/** 按一下靜音鈕要改成什麼。恢復只打開靜音之前還開著的；他自己在設定裡關掉的那一項不會被打開。 */
export function flipMute(p: Prefs, hasMusic: boolean): Pick<Prefs, Loud> {
  if (!isMuted(p, hasMusic)) return { music: false, sound: false };
  const next = { music: p.music || p.back.includes("music"), sound: p.sound || p.back.includes("sound") };
  // 恢復了還是一點聲音都沒有（這台沒有音樂可以放）：這一顆至少要能打開按鈕的聲音。
  return isMuted(next, hasMusic) ? { ...next, sound: true } : next;
}
