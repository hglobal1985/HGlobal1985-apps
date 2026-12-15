/**
 * 人名特殊關聯詞（杜杜龍 2026-12-15，設定 › 人名關聯規則）：自動規則（字面、同音字、錯字）判斷不到的同一個人，
 * 由超級管理員手動設定，例如「王老師 = 王儷凱 = Tracy = 王淑貞 = Tracy Wang」。
 * 一行一組，名字之間用「＝」隔開（和搜尋關聯詞同一種寫法，共用 synonyms.ts 的解析）；存在 ui_settings 的 name_aliases 一筆 JSON。
 * 打的字和同一組裡任何一個名字有關聯（名字裡有打的字、同音字、錯字，見 phonetic-search.ts 的 nameRelated），同一組其他名字都列進關聯詞，排在最前面。
 */
import type { D1Database } from "../d1.ts";

const KEY = "name_aliases";
let memo: { at: number; groups: string[][] } | null = null;

export async function loadNameAliases(db: D1Database): Promise<string[][]> {
  if (memo && Date.now() - memo.at < 60_000) return memo.groups;
  const row = await db.prepare("SELECT value FROM ui_settings WHERE key = ?").bind(KEY).first<{ value: string }>().catch(() => null);
  let groups: string[][] = [];
  try {
    const v = row ? (JSON.parse(row.value) as unknown) : [];
    if (Array.isArray(v)) groups = v.filter((g): g is string[] => Array.isArray(g) && g.every((t) => typeof t === "string"));
  } catch {
    groups = [];
  }
  memo = { at: Date.now(), groups };
  return groups;
}

export async function saveNameAliases(db: D1Database, groups: string[][]): Promise<void> {
  await db
    .prepare("INSERT INTO ui_settings (key, value, updated_at) VALUES (?, ?, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at")
    .bind(KEY, JSON.stringify(groups))
    .run();
  memo = { at: Date.now(), groups };
}

/** 打的字 q 命中的組裡「其他名字」（打的字本身不列），依設定的順序。純函式，測試直接用。 */
export async function aliasMatches(groups: string[][], q: string): Promise<string[]> {
  const raw = q.trim();
  if (!raw) return [];
  const { nameRelated } = await import("../phonetic-search.ts");
  const key = (x: string) => x.normalize("NFKC").toLowerCase().replace(/\s+/g, "");
  const out: string[] = [];
  for (const g of groups) if (g.some((t) => nameRelated(raw, t))) for (const t of g) if (key(t) !== key(raw) && !out.includes(t)) out.push(t);
  return out;
}

/** 從資料庫讀設定再比對（關聯詞建議用）。 */
export async function aliasHints(db: D1Database, q: string): Promise<string[]> {
  const groups = await loadNameAliases(db).catch(() => [] as string[][]);
  return groups.length ? aliasMatches(groups, q) : [];
}
