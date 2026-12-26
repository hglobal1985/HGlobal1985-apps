/** 網址的小工具（純計算，測試看 tests/data.test.ts）。 */

/** 補上固定的開頭：`/centers/1` → `/api/v3/centers/1`；已經寫 /api/ 的（圖片、舊網址）不動。 */
export const fullPath = (path: string): string => (/^(https?:)?\/\//.test(path) || path.startsWith("/api/") ? path : `/api/v3${path.startsWith("/") ? path : `/${path}`}`);

/** 換頁用的站內路徑：開頭只留一條斜線。兩條斜線開頭的，瀏覽器會當成別的網站。 */
export const onSite = (path: string): string => path.replace(/^\/[/\\]+/, "/");

/** `refresh("/centers")` 要重抓哪些：完全一樣、底下的（/centers/1）、帶參數的（/centers?q=）。不會誤抓 /centers-map。 */
export function underPath(path: string, prefix: string): boolean {
  if (!path.startsWith(prefix)) return false;
  if (prefix.endsWith("/") || prefix.includes("?")) return true;
  const next = path[prefix.length];
  return next === undefined || next === "/" || next === "?";
}

/** 組網址參數：空的、沒給的自動略過。 */
export function withQuery(path: string, params: Record<string, string | number | boolean | null | undefined>): string {
  const q = Object.entries(params)
    .filter(([, v]) => v !== undefined && v !== null && v !== "" && v !== false)
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(v === true ? "1" : String(v))}`)
    .join("&");
  return q ? `${path}${path.includes("?") ? "&" : "?"}${q}` : path;
}
