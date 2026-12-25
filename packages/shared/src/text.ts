/** 文字比對用的整理：全形變半形、拿掉空白、不分大小寫。名字、中心、關鍵字比對都用它。 */
export const norm = (s: string | null | undefined): string => (s ?? "").normalize("NFKC").replace(/\s+/g, "").toLowerCase();
/** 「、」「,」「;」或換行隔開的一串字，拆成清單。 */
export const splitList = (s: string | null | undefined): string[] => (s ?? "").split(/[、,，;；\n]+/).map((x) => x.trim()).filter(Boolean);
export const uniq = <T,>(a: Iterable<T>): T[] => [...new Set(a)];
/** 超過就截斷並加「…」。 */
export const clip = (s: string, n: number): string => (s.length > n ? `${s.slice(0, n - 1)}…` : s);
/** 1234 → 1,234；一萬以上 → 1.2萬。 */
export function count(n: number): string {
  return n >= 10_000 ? `${(Math.floor(n / 1000) / 10).toString()}萬` : n.toLocaleString("en-US");
}
/** 檔案大小：「3.2 MB」。0 是空白。 */
export const sizeText = (n: number): string => (n >= 1024 ** 3 ? `${(n / 1024 ** 3).toFixed(1)} GB` : n >= 1024 ** 2 ? `${(n / 1024 ** 2).toFixed(1)} MB` : n > 0 ? `${Math.max(1, Math.round(n / 1024))} KB` : "");
