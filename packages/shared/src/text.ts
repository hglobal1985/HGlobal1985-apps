/** 文字比對用的整理：全形變半形、拿掉空白、不分大小寫。名字、中心、關鍵字比對都用它。 */
export const norm = (s: string | null | undefined): string => (s ?? "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
/** 搜尋打的字 → 一個一個詞（標點、空白都算隔開）；每個詞都整理過，可以直接和 norm() 過的文字比。 */
export const wordsOf = (q: string | null | undefined): string[] => (q ?? "").normalize("NFKC").toLowerCase().split(/[\s、,，。．.！!？?；;：:「」『』“”"'（）()《》〈〉【】…]+/).filter(Boolean);
/** 「、」「,」「;」或換行隔開的一串字，拆成清單。 */
export const splitList = (s: string | null | undefined): string[] => (s ?? "").split(/[、,，;；\n]+/).map((x) => x.trim()).filter(Boolean);
export const uniq = <T,>(a: Iterable<T>): T[] => [...new Set(a)];
/** 每 n 個切成一份。 */
export const chunk = <T,>(a: readonly T[], n: number): T[][] => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, (i + 1) * n));
/** 畫在畫面上的連接點一律用半形的「･」，左右才不會空一大塊（杜杜龍 2026-12-30）。資料、分享出去的字照舊存「・」；全站的字由 kit 的 Text 和先畫的 parts.ts 換，畫面不用自己管。 */
export const thinDot = (s: string): string => (s.includes("・") ? s.replaceAll("・", "･") : s);
/** 超過就截斷並加「…」。 */
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** 1234 → 1,234；一萬以上 → 1.2萬。 */
export function count(n: number): string {
  return n >= 10_000 ? `${(Math.floor(n / 1000) / 10).toString()}萬` : n.toLocaleString("en-US");
}
/** 全站沒有繳費，金額只拿來顯示「原價」（杜杜龍 2026-12-13）。null＝手機 App 裡不出現金額，回空白。 */
export const priceText = (n: number | null): string => (n === null ? "" : n > 0 ? `原價 ${n.toLocaleString("en-US")} 元` : "免費");
/** 檔案大小：「3.2 MB」。0 是空白。 */
export const sizeText = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : "");
