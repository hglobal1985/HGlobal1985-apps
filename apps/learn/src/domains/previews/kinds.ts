/** 這種檔案的封面和字要怎麼做。只看副檔名；沒有副檔名的看內容類型。 */
import { extOfName } from "../../shared.ts";

/** 在雲端瀏覽器裡照原本的排版畫第一頁：和站內打開來看的是同一套顯示程式。 */
const PAGE: Record<string, "pptx" | "docx" | "pdf" | "text"> = { pptx: "pptx", ppsx: "pptx", docx: "docx", pdf: "pdf", ai: "pdf", txt: "text", md: "text", csv: "text" };
/** 轉檔服務（LibreOffice）讀得懂的。 */
const OFFICE = new Set(["ppt", "pps", "pot", "pptx", "ppsx", "doc", "dot", "docx", "xls", "xlsx", "rtf", "odp", "odt", "ods"]);
/** 蘋果的文件：檔案裡附了第一頁的圖。 */
const APPLE = new Set(["key", "pages", "numbers"]);
const VIDEO = new Set(["mp4", "m4v", "mov", "webm", "mkv", "avi", "wmv", "mpg", "mpeg", "3gp"]);
const IMAGE = new Set(["jpg", "jpeg", "png", "webp", "gif", "heic", "heif", "avif"]);
const TYPES: Record<string, string> = {
  "application/pdf": "pdf", "application/msword": "doc", "application/vnd.ms-powerpoint": "ppt", "application/vnd.ms-excel": "xls", "application/rtf": "rtf",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
  "application/vnd.openxmlformats-officedocument.presentationml.presentation": "pptx", "application/vnd.openxmlformats-officedocument.presentationml.slideshow": "ppsx",
  "text/plain": "txt", "text/csv": "csv", "text/markdown": "md",
};
const known = (e: string): boolean => Object.hasOwn(PAGE, e) || OFFICE.has(e) || APPLE.has(e) || VIDEO.has(e) || IMAGE.has(e);
/** 認不得的（壓縮檔、聲音…）回空白＝不用做。 */
export function extFor(key: string, type: string): string {
  const e = extOfName(key);
  if (known(e)) return e;
  const mime = type.split(";")[0]!.trim().toLowerCase();
  const by = TYPES[mime] ?? (mime.startsWith("video/") ? "mp4" : mime.startsWith("image/") ? (mime.slice(6) === "jpeg" ? "jpg" : mime.slice(6)) : "");
  return known(by) ? by : "";
}
export type Way = "page" | "office" | "apple" | "video" | "image";
/** 大檔案用雲端瀏覽器會來不及畫，先請轉檔服務。 */
const PAGE_MAX = 30 * 1024 * 1024;
/**
 * 做封面的先後：雲端瀏覽器（最像原本的樣子）和轉檔服務，一種不行下次換另一種；其他的只有一種方法。
 * tried＝已經失敗幾次；browser、box＝現在能不能用雲端瀏覽器、轉檔服務。回 null＝現在沒有辦法做，之後再說。
 */
export function wayOf(ext: string, bytes: number, tried: number, browser = true, box = true): Way | null {
  if (VIDEO.has(ext)) return "video";
  if (IMAGE.has(ext)) return "image";
  if (APPLE.has(ext)) return "apple";
  const [page, office] = [Object.hasOwn(PAGE, ext) && browser, OFFICE.has(ext) && box];
  if (page && office) return (bytes <= PAGE_MAX) === (tried % 2 === 0) ? "page" : "office";
  return page ? "page" : office ? "office" : null;
}
export const pageKind = (ext: string): "pptx" | "docx" | "pdf" | "text" | null => PAGE[ext] ?? null;
export const plainText = (ext: string): boolean => PAGE[ext] === "text";
/** 每一頁的字：PDF 和 Office 請轉檔服務讀（它要的副檔名）；純文字自己讀。空白＝沒有字可以讀。 */
export const readsAs = (ext: string): string => (ext === "ai" ? "pdf" : ext === "pdf" || OFFICE.has(ext) ? ext : plainText(ext) ? "txt" : "");
/** 會用到雲端瀏覽器、轉檔服務的（要算今天用了幾次）。 */
export const PAGE_EXTS = Object.keys(PAGE);
export const OFFICE_EXTS = [...OFFICE, "pdf", "ai"];
/** 有字可以讀的。 */
export const TEXT_EXTS = [...new Set([...PAGE_EXTS, ...OFFICE_EXTS])];
/** 簡報每一頁的字，不用轉檔服務也讀得出來（slides.ts）；舊的 .ppt 不是壓縮檔，不行。 */
export const isSlides = (ext: string): boolean => ext === "pptx" || ext === "ppsx";
/** 雲端瀏覽器、轉檔服務關著的時候，哪幾種檔案要等：先不拿出來做，才不會擋到做得了的。 */
export const waitsFor = (what: "cover" | "text", browser: boolean, box: boolean): string[] =>
  what === "text" ? (box ? [] : OFFICE_EXTS.filter((e) => !isSlides(e))) : TEXT_EXTS.filter((e) => !wayOf(e, 0, 0, browser, box));
