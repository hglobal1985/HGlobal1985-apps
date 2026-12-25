/**
 * 分享文字的正本：分享選單、LINE 預覽卡、LINE 自動回覆都用這一份，不可以另外拼字。
 * 可以改的字在後台「分享文字」（設定 share）；這裡只有規則和預設值。
 */

export const SHARE_TYPES = ["video", "short", "audio", "slides", "link", "article", "file", "photo"] as const;
export type ShareType = (typeof SHARE_TYPES)[number];
/** 每一種什麼時候用（後台那一頁的說明）。 */
export const SHARE_TYPE_HINT: Record<ShareType, string> = {
  video: "影片長度超過「短片分界」；寫長度",
  short: "影片長度在「短片分界」以下（含）；寫長度",
  audio: "聲音檔（mp3、m4a…）；寫長度",
  slides: "PowerPoint、Keynote、Google 簡報、Canva；讀得到頁數就寫「X頁」",
  link: "其他網址（網頁、FB、IG、iShare…）",
  article: "純文字（txt）",
  file: "其他檔案（PDF、Word、Excel、壓縮檔…）",
  photo: "照片、圖片",
};
export type ShareTexts = {
  /** 第一行；{名稱}＝「系列 - 課程 - 段落 - 教材」，沒有的略過、重複的只寫一次。 */
  line: string;
  /** 名稱中間的分隔符號（前後空白會保留）。 */
  sep: string;
  /** 完全沒有名稱時的第一行。 */
  emptyLine: string;
  /** 網址上面那一行。 */
  lead: string;
  /** 預覽卡標題後面的站名、中間的符號、最後面的小圖示。 */
  site: string;
  titleSep: string;
  titleBadge: string;
  /** 中心的預覽卡要不要寫地址、地址前面的圖示。 */
  showAddress: boolean;
  addressIcon: string;
  /** 預覽卡的說明要不要放一句學習金句；不放時用 fallback（空白＝站名）。 */
  showQuote: boolean;
  fallback: string;
  /** 沒有主辦中心的課、總部那一頁叫什麼。 */
  hq: string;
  /** 分享文字最前面的「短片4分鐘 🎞️ 」：要不要加、格式（{類型}{長度}{圖示}）、幾分鐘以下算短片、每一種的名字和圖示。 */
  typeLead: boolean;
  typeFormat: string;
  shortMax: number;
  types: Record<ShareType, { label: string; icon: string }>;
  /** 中心頁的「邀請」、LINE 上架課表或海報後的回覆；{中心}。 */
  centerLine: string;
  /** 從短影音分享；{秒數}、{名稱}。 */
  reelLine: string;
  /** 邀請人來當這一堂的審核幫手；{課程名稱}。 */
  helperLine: string;
  /** 食譜短網址的開頭（/icook/001），和以前用過的（舊網址照樣打得開）。 */
  recipePrefix: string;
  recipeAliases: string[];
  /** 分享食譜時放在最後的字：{網址}；上傳的人：{姓名} {中心}。 */
  recipeMore: string;
  recipeBy: string;
};
export const DEFAULT_SHARE: ShareTexts = {
  line: "{名稱}",
  sep: " - ",
  emptyLine: "寰宇行動大學",
  lead: "按此開啟 👉",
  site: "寰宇行動大學 🎓",
  titleSep: " | ",
  titleBadge: "🎓",
  showAddress: true,
  addressIcon: "📍",
  showQuote: true,
  fallback: "",
  hq: "寰宇總部",
  typeLead: true,
  typeFormat: "{類型}{長度} {圖示}",
  shortMax: 15,
  types: {
    video: { label: "影片", icon: "🎬" }, short: { label: "短片", icon: "🎞️" }, audio: { label: "音檔", icon: "🎧" }, slides: { label: "簡報", icon: "📊" },
    link: { label: "連結", icon: "🔗" }, article: { label: "文章", icon: "📝" }, file: { label: "檔案", icon: "🗃️" }, photo: { label: "照片", icon: "📷" },
  },
  centerLine: "{中心}活動EDM與課表",
  reelLine: "我發現這個短影音超讚，只有{秒數}秒，特別分享給你 😄",
  helperLine: "邀請你擔任「{課程名稱}」的報名審核人員。請在 24 小時內點開下方網址並登入寰宇行動大學，按「接受」後就能審核這門課的報名。",
  recipePrefix: "icook",
  recipeAliases: [],
  recipeMore: "更多食譜按這裡 👉 {網址}",
  recipeBy: "食譜上傳：{姓名} {中心}",
};
/** 食譜網址的開頭：只能小寫英文和連字號（有數字的開頭是會員編號的清單網址）。 */
export const RECIPE_PREFIX = /^[a-z](?:[a-z-]{0,18}[a-z])?$/;
export function cleanShare(v: unknown): ShareTexts {
  const s = (v && typeof v === "object" && !Array.isArray(v) ? v : {}) as Record<string, unknown>;
  const d = DEFAULT_SHARE;
  const text = (k: keyof ShareTexts, max: number, must = false): string => {
    const x = s[k];
    if (typeof x !== "string") return d[k] as string;
    return must && !x.trim() ? (d[k] as string) : x.slice(0, max);
  };
  const flag = (k: keyof ShareTexts): boolean => (typeof s[k] === "boolean" ? (s[k] as boolean) : (d[k] as boolean));
  const types = (s.types && typeof s.types === "object" ? s.types : {}) as Record<string, { label?: unknown; icon?: unknown } | undefined>;
  const prefix = typeof s.recipePrefix === "string" && RECIPE_PREFIX.test(s.recipePrefix) ? s.recipePrefix : d.recipePrefix;
  const max = Number(s.shortMax);
  return {
    line: text("line", 200, true), sep: text("sep", 10, true), emptyLine: text("emptyLine", 60, true), lead: text("lead", 60),
    site: text("site", 40, true), titleSep: text("titleSep", 10, true), titleBadge: text("titleBadge", 8),
    showAddress: flag("showAddress"), addressIcon: text("addressIcon", 8), showQuote: flag("showQuote"), fallback: text("fallback", 160), hq: text("hq", 30, true),
    typeLead: flag("typeLead"), typeFormat: text("typeFormat", 60, true), shortMax: Number.isFinite(max) && s.shortMax !== null && s.shortMax !== undefined ? Math.min(180, Math.max(1, Math.round(max))) : d.shortMax,
    types: Object.fromEntries(SHARE_TYPES.map((k) => [k, { label: typeof types[k]?.label === "string" && types[k]!.label ? String(types[k]!.label).slice(0, 12) : d.types[k].label, icon: typeof types[k]?.icon === "string" ? String(types[k]!.icon).slice(0, 8) : d.types[k].icon }])) as ShareTexts["types"],
    centerLine: text("centerLine", 200, true), reelLine: text("reelLine", 200, true), helperLine: text("helperLine", 400, true),
    recipePrefix: prefix,
    recipeAliases: [...new Set((Array.isArray(s.recipeAliases) ? s.recipeAliases : []).filter((x): x is string => typeof x === "string" && RECIPE_PREFIX.test(x) && x !== prefix))].slice(0, 50),
    recipeMore: text("recipeMore", 200), recipeBy: text("recipeBy", 200),
  };
}

/** 網址問號後面的教材分享編號：/013/5?3 → 3；沒有是 null。 */
export function shareNoOf(q: URLSearchParams): number | null {
  for (const [k, v] of q) if (v === "" && /^\d{1,6}$/.test(k)) return Number(k);
  return null;
}
/** 有字的留下，重複的只留第一個。 */
const names = (list: readonly (string | null | undefined)[]): string[] => [...new Set(list.map((x) => (x ?? "").trim()).filter(Boolean))];
/** 「未分類」不寫進分享文字。 */
export const shareSeries = (series: string | null | undefined): string => (series && series !== "未分類" ? series : "");
const say = (s: ShareTexts, first: string, url: string): string => `${first}\n\n${s.lead}\n${url}`;

/** 分享的東西是哪一種：影片、短片用長度分，傳 video 就好。 */
export type ShareMedia = { kind: Exclude<ShareType, "short">; seconds?: number | null; pages?: number | null };
/** 45 分鐘、1小時5分、2小時；不寫秒，不滿 1 分鐘算 1 分鐘。 */
export function shareLength(seconds: number): string {
  const min = Math.max(1, Math.floor(seconds / 60));
  if (min < 60) return `${min}分鐘`;
  return min % 60 ? `${Math.floor(min / 60)}小時${min % 60}分` : `${Math.floor(min / 60)}小時`;
}
/** 最前面的「短片4分鐘 🎞️ 」（後面帶一個空白）；不用加就是空字串。 */
export function shareLead(s: ShareTexts, m?: ShareMedia | null): string {
  if (!s.typeLead || !m) return "";
  const secs = Math.max(0, m.seconds ?? 0);
  const t = s.types[m.kind === "video" && secs && Math.floor(secs / 60) <= s.shortMax ? "short" : m.kind];
  const len = m.kind === "video" || m.kind === "audio" ? (secs ? shareLength(secs) : "") : m.kind === "slides" && m.pages ? `${m.pages}頁` : "";
  const out = s.typeFormat.replaceAll("{類型}", t.label).replaceAll("{長度}", len).replaceAll("{圖示}", t.icon).replace(/\s+/g, " ").trim();
  return out ? `${out} ` : "";
}
/** 檔名、網址 → 哪一種。 */
export function shareKind(name: string, isLink = false): ShareMedia["kind"] {
  const n = name.toLowerCase();
  if (isLink) return /docs\.google\.com\/presentation|canva\.com|canva\.link|\.(ppt|pptx|key|odp)(\?|#|$)/.test(n) ? "slides" : "link";
  const ext = /\.([a-z0-9]{1,8})$/.exec(n)?.[1] ?? "";
  if (/^(pptx?|ppsx?|key|odp)$/.test(ext)) return "slides";
  if (ext === "txt") return "article";
  if (/^(jpe?g|png|gif|webp|hei[cf]|avif|bmp)$/.test(ext)) return "photo";
  if (/^(mp4|mov|m4v|webm|avi|mkv|3gp)$/.test(ext)) return "video";
  if (/^(mp3|m4a|aac|wav|ogg|flac|amr|opus)$/.test(ext)) return "audio";
  return "file";
}

/** 課程、系列、清單…：名稱依「系列、課程、段落、教材」放。 */
export function shareText(s: ShareTexts, url: string, parts: readonly (string | null | undefined)[] = [], media?: ShareMedia | null): string {
  const n = names(parts);
  return say(s, shareLead(s, media) + (n.length ? s.line.replaceAll("{名稱}", n.join(s.sep)) : s.emptyLine), url);
}
/** 上台的人寫成一行：「陳小明創辦人白金、林小華」。 */
export const shareSpeakers = (list: readonly { name: string; rank?: string | null }[]): string => names(list.map((x) => (x.name.trim() ? `${x.name.trim()}${(x.rank ?? "").trim()}` : ""))).join("、");
/** 一支教材的標題：「課程 – 教材 – 上台者獎銜」。分享選單第一行和 LINE 預覽卡標題同一個；不加系列、段落、站名。 */
export const lessonLine = (course: string, lesson: string, speakers: readonly { name: string; rank?: string | null }[] = []): string => names([course, lesson, shareSpeakers(speakers)]).join(" – ");
export const lessonText = (s: ShareTexts, url: string, line: string, media?: ShareMedia | null): string => say(s, shareLead(s, media) + (line || s.emptyLine), url);
export const reelText = (s: ShareTexts, url: string, o: { seconds: number; name: string }): string => say(s, s.reelLine.replaceAll("{秒數}", String(Math.max(1, Math.round(o.seconds)))).replaceAll("{名稱}", o.name.trim()), url);
export const centerText = (s: ShareTexts, url: string, center: string): string => say(s, s.centerLine.replaceAll("{中心}", center), url);
export const helperText = (s: ShareTexts, url: string, course: string): string => say(s, s.helperLine.replaceAll("{課程名稱}", course), url);

/** 食譜的短網址：/icook/001。 */
export const recipePath = (s: Pick<ShareTexts, "recipePrefix">, no: number): string => `/${s.recipePrefix}/${String(no).padStart(3, "0")}`;
/** 分享食譜：菜名、作法全文、「更多食譜按這裡」、上傳的人。body＝已經把插圖拿掉的作法。 */
export function recipeText(s: ShareTexts, url: string, o: { title: string; body: string; by: string; center: string }): string {
  const by = o.by.trim() ? s.recipeBy.replaceAll("{姓名}", o.by.trim()).replaceAll("{暱稱}", o.by.trim()).replaceAll("{中心}", o.center.trim()).replace(/\s+/g, " ").trim() : "";
  return [o.title.trim(), o.body.trim(), s.recipeMore.replaceAll("{網址}", url).trim(), by].filter(Boolean).join("\n\n");
}

/** 預覽卡（LINE、Facebook）和瀏覽器分頁的標題：名稱 | 寰宇行動大學 🎓。 */
export function cardTitle(s: ShareTexts, name = ""): string {
  const base = name.trim() ? `${name.trim()}${s.titleSep}${s.site}` : s.site;
  return s.titleBadge && !base.includes(s.titleBadge) ? `${base} ${s.titleBadge}` : base;
}
