/** 人名簿的試算表：匯出成 CSV（Excel、Google 試算表都打得開），改完再匯入。欄名和舊網站匯出的一樣，舊檔可以直接用。 */
import type { PersonRow } from "@shared/id-api.ts";

export const COLUMNS = [
  { key: "name", label: "名字" }, { key: "aliases", label: "其他寫法" }, { key: "legal_name", label: "真實姓名" }, { key: "titles", label: "傳統職業" }, { key: "rank", label: "獎銜" }, { key: "system", label: "系統" },
  { key: "center", label: "中心" }, { key: "platinum", label: "上手白金" }, { key: "diamond", label: "上手鑽石" }, { key: "meeting", label: "會後會小組白金領導人" }, { key: "since", label: "加入年份" }, { key: "non_amway", label: "無安麗會員" },
] as const;
export type Column = (typeof COLUMNS)[number]["key"];
export type BookLine = Partial<Record<Column, string>>;

const cell = (v: string): string => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);
/** 前面加 BOM，Excel 打開才不會亂碼。 */
export function toCsv(lines: readonly BookLine[]): string {
  return `\uFEFF${[COLUMNS.map((c) => c.label), ...lines.map((r) => COLUMNS.map((c) => cell(r[c.key] ?? "")))].map((r) => r.join(",")).join("\r\n")}\r\n`;
}
export const lineOfRow = (p: PersonRow): BookLine => ({
  name: p.name, aliases: (p.aliases ?? []).join("、"), titles: p.titles.join("、"), rank: p.rank ?? "", system: p.system ?? "", center: p.center ?? "", platinum: p.platinum ?? "", diamond: p.diamond ?? "", meeting: p.meeting ?? "",
  since: p.since ?? "", non_amway: p.identity === "non_amway" ? "是" : "",
});

/** 一格一格讀：引號裡可以有逗號和換行；從 Excel 直接貼上的是用 Tab 分開。 */
export function parse(text: string): string[][] {
  const s = text.replace(/^\uFEFF/, "");
  const sep = (s.split("\n", 1)[0] ?? "").includes("\t") ? "\t" : ",";
  const out: string[][] = [];
  let [row, cur, quoted]: [string[], string, boolean] = [[], "", false];
  const end = (): void => {
    row.push(cur);
    cur = "";
  };
  for (let i = 0; i < s.length; i += 1) {
    const ch = s[i]!;
    if (quoted) {
      if (ch !== '"') cur += ch;
      else if (s[i + 1] === '"') {
        cur += '"';
        i += 1;
      } else quoted = false;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) end();
    else if (ch === "\n") {
      end();
      out.push(row);
      row = [];
    } else if (ch !== "\r") cur += ch;
  }
  if (cur || row.length) {
    end();
    out.push(row);
  }
  return out.filter((r) => r.some((x) => x.trim()));
}
/** 舊檔用過的欄名也認得。 */
const OLD: Record<string, Column> = { 職稱: "titles", "職業/職稱": "titles", legal: "legal_name", title: "titles", plat: "platinum", diam: "diamond", amg: "meeting", join: "since", nonamway: "non_amway", 本名: "legal_name", 加入日期: "since", 非安麗: "non_amway", 非安麗會員: "non_amway", 會後會: "meeting" };
const key = (v: string): string => v.trim().replace(/\s+/g, "").toLowerCase();
/** 第一列是欄名，順序不拘；認不得的欄位不匯入，告訴他是哪幾欄。沒有「名字」這一欄回 null。 */
export function readBook(text: string): { lines: BookLine[]; unknown: string[] } | null {
  const [head, ...body] = parse(text);
  if (!head) return null;
  const map = head.map((h) => COLUMNS.find((c) => key(c.label) === key(h) || c.key === key(h))?.key ?? OLD[key(h)] ?? null);
  if (!map.includes("name")) return null;
  const lines = body.map((r) => Object.fromEntries(map.flatMap((k, i) => (k && r[i]?.trim() ? [[k, r[i]!.trim()]] : []))) as BookLine).filter((x) => x.name);
  return { lines, unknown: head.filter((h, i) => !map[i] && h.trim()) };
}
/** 繁體中文的 Excel 常存成 Big5：先當 UTF-8 讀，讀不通再用 Big5。 */
export function decode(bytes: ArrayBuffer): string {
  try {
    return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    return new TextDecoder("big5").decode(bytes);
  }
}
