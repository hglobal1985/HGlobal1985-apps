/** 匯出試算表：全站都用這一支。開頭的記號讓 Excel 認得中文；內容像公式的前面加一撇，打開時才不會被當成公式執行。 */
import { twDay } from "../shared.ts";

const cell = (v: unknown): string => {
  const t = v === null || v === undefined ? "" : String(v);
  const safe = /^[=+\-@\t\r]/.test(t) ? `'${t}` : t;
  return /[",\r\n]/.test(safe) ? `"${safe.replace(/"/g, '""')}"` : safe;
};
/** name＝檔名（中文也可以，會加上今天的日期）。 */
export function csv(name: string, lines: readonly (readonly unknown[])[]): Response {
  const file = `${name.replace(/[\\/:*?"<>|\s]+/g, " ").trim().slice(0, 80)} ${twDay()}.csv`;
  return new Response(`\uFEFF${lines.map((l) => l.map(cell).join(",")).join("\r\n")}`, {
    headers: { "content-type": "text/csv; charset=utf-8", "content-disposition": `attachment; filename="list-${twDay()}.csv"; filename*=UTF-8''${encodeURIComponent(file)}`, "cache-control": "private, no-store" },
  });
}
