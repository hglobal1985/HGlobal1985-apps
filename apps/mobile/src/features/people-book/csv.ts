/**
 * 人名簿試算表（杜杜龍 2026-12-16）：匯出成 CSV（Excel、Google 試算表都打得開），改完再匯入。
 * 欄位用中文標題；匯入時認標題（順序不拘），也認英文欄位名。空白＝不改。只有純文字，不依賴其他模組（可單獨測試）。
 */
export const PEOPLE_COLUMNS = [
  { key: "name", label: "名字" },
  { key: "aliases", label: "其他寫法" },
  { key: "legal", label: "真實姓名" },
  { key: "title", label: "職稱" },
  { key: "rank", label: "獎銜" },
  { key: "system", label: "系統" },
  { key: "center", label: "中心" },
  { key: "plat", label: "上手白金" },
  { key: "diam", label: "上手鑽石" },
  { key: "amg", label: "會後會小組白金領導人" },
  { key: "join", label: "加入年份" },
  { key: "nonAmway", label: "非安麗" },
] as const;
export type PeopleColumn = (typeof PEOPLE_COLUMNS)[number]["key"];
export type PeopleCsvRow = Partial<Record<PeopleColumn, string>>;

const cell = (v: string) => (/[",\n\r]/.test(v) ? `"${v.replace(/"/g, '""')}"` : v);

/** 一列一個人 → CSV 文字（前面加 BOM，Excel 才不會亂碼）。 */
export function toPeopleCsv(rows: PeopleCsvRow[]): string {
  const lines = [PEOPLE_COLUMNS.map((c) => c.label).join(",")];
  for (const r of rows) lines.push(PEOPLE_COLUMNS.map((c) => cell((r[c.key] ?? "").replace(/\r\n?/g, "\n"))).join(","));
  return `﻿${lines.join("\r\n")}\r\n`;
}

/** 解析 CSV（支援引號、引號裡的逗號與換行、"" 跳脫）。 */
export function parseCsv(text: string): string[][] {
  const s = text.replace(/^﻿/, "");
  const out: string[][] = [];
  let row: string[] = [];
  let cur = "";
  let q = false;
  for (let i = 0; i < s.length; i++) {
    const ch = s[i]!;
    if (q) {
      if (ch === '"') {
        if (s[i + 1] === '"') (cur += '"'), i++;
        else q = false;
      } else cur += ch;
      continue;
    }
    if (ch === '"') q = true;
    else if (ch === ",") row.push(cur), (cur = "");
    else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && s[i + 1] === "\n") i++;
      row.push(cur);
      out.push(row);
      row = [];
      cur = "";
    } else cur += ch;
  }
  if (cur !== "" || row.length) row.push(cur), out.push(row);
  return out.filter((r) => r.some((x) => x.trim() !== ""));
}

/** CSV 文字 → 每列一個人（第一列是標題）。認不得的欄位忽略；沒有「名字」欄回 null。 */
export function readPeopleCsv(text: string): { rows: PeopleCsvRow[]; unknown: string[] } | null {
  const [head, ...body] = parseCsv(text);
  if (!head) return null;
  const norm = (v: string) => v.trim().replace(/\s+/g, "").toLowerCase();
  const map = head.map((h) => PEOPLE_COLUMNS.find((c) => norm(c.label) === norm(h) || norm(c.key) === norm(h))?.key ?? null);
  if (!map.includes("name")) return null;
  const rows = body.map((r) => {
    const o: PeopleCsvRow = {};
    map.forEach((k, i) => {
      const v = (r[i] ?? "").trim();
      if (k && v) o[k] = v;
    });
    return o;
  }).filter((o) => o.name);
  return { rows, unknown: head.filter((_, i) => !map[i] && head[i]!.trim()) };
}
