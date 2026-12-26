/** 後台「課程檔案下載」共用的：網址、分頁、一個檔案寫成一兩行字。 */
import { type DepotFile, type DepotTag, depotType, type DepotType } from "@shared/depot.ts";
import { extsOf, FILE_KINDS, type FileKind, fileKind } from "@shared/links.ts";
import { bytesText } from "@shared/locker.ts";
import { clock } from "@shared/time.ts";

export const DEPOT_API = "/admin/depot";
/** 改完以後要重新讀的：後台這一頁、前台檔案庫、「今天」。 */
export const TOUCHED = [DEPOT_API, "/depot", "/locker/bin", "/today", "/admin/today"] as const;
export const TABS = ["all", "tags", "twins", "log"] as const;
export type Tab = (typeof TABS)[number];
export const tabOf = (v: unknown): Tab => (TABS as readonly unknown[]).includes(v) ? (v as Tab) : "all";
export const KIND_WORD: Record<DepotTag["kind"], string> = { brand: "品牌", cat: "分類" };

/** 在哪裡看這個檔案：課程裡的到那一堂，直接放進來的到檔案頁。 */
export const pathOf = (f: DepotFile): string => f.lesson?.path ?? `/f/${f.id}`;
export const whereOf = (f: DepotFile): string => (f.lesson ? `《${f.lesson.course}》${f.lesson.title === f.lesson.course ? "" : f.lesson.title}` : "直接放進來的");
/** 「PDF・12 頁・3.2 MB」 */
export const factsOf = (f: Pick<DepotFile, "kind" | "seconds" | "size" | "pages">): string => [fileKind(f.kind).label, f.seconds ? clock(f.seconds) : "", f.pages ? `${f.pages} 頁` : "", f.size ? bytesText(f.size) : ""].filter(Boolean).join("・");
export const times = (n: number): string => n.toLocaleString("en-US");

/** 每一類可以放哪些：副檔名（沒有副檔名的是連結，寫名稱）。表在 packages/shared/src/links.ts，改了這裡自己會跟著變。 */
export function formats(type: Exclude<DepotType, "all">): { exts: string[]; links: string[] } {
  const kinds = (Object.keys(FILE_KINDS) as FileKind[]).filter((k) => k !== "audio" && depotType(k) === type);
  const isFile = (k: FileKind) => extsOf([k]).length > 0;
  return { exts: extsOf(kinds).map((x) => `.${x}`), links: kinds.filter((k) => !isFile(k) && k !== "file").map((k) => FILE_KINDS[k].label) };
}
/** 標籤的圖示只留一個表情符號：一次貼進來好幾個時用最後一個，打字的不算。 */
export function emojiOf(text: string): string {
  const all = [...new Intl.Segmenter("zh-Hant", { granularity: "grapheme" }).segment(text)].map((x) => x.segment);
  return all.filter((x) => /\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(x)).at(-1) ?? "";
}
/** 短網址邊打邊整理：大寫變小寫、空白變減號，不能用的字拿掉。 */
export const slugOf = (text: string): string => text.toLowerCase().replace(/[\s_]+/g, "-").replace(/[^a-z0-9-]/g, "").slice(0, 30);
/** 常用的圖示：電腦上不好打表情符號，直接點。 */
export const EMOJIS = ["🌿", "💊", "🧴", "💄", "🧼", "🍳", "🥗", "🏠", "🚰", "📚", "🎤", "🎬", "🎁", "🏆", "⭐", "🔥", "📈", "🤝", "👪", "❤️", "☀️", "🌙", "🚗", "📷"] as const;
