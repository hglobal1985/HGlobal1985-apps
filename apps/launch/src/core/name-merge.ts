/**
 * 名字不同寫法的合併建議與對照（杜杜龍 2026-12-13 選 C：系統自動找＋杜杜龍逐一審核，比照夫妻配對）。
 * 種類：上手白金、上手鑽石、會後會小組白金領導人。合併本身寫在會員中心（協助窗口的寫法別名）；
 * 這裡只記「不是同一人」的排除，以及「寫法 → 保留的名字」的對照（name_aliases），讓審核人員規則也認得合併過的寫法。
 */
import type { D1Database } from "../d1.ts";
import { nearNorm } from "./upline-hints.ts";
import { nameVariant } from "../phonetic-search.ts";
import type { NameMergeSuggestion } from "../contract.ts";

export const MERGE_TYPES = ["upline_platinum", "upline_diamond", "after_meeting_group"] as const;
export type MergeType = (typeof MERGE_TYPES)[number];
export const isMergeType = (t: unknown): t is MergeType => typeof t === "string" && (MERGE_TYPES as readonly string[]).includes(t);
export const mergePairKey = (type: string, a: string, b: string) => `${type}|${[nearNorm(a), nearNorm(b)].sort().join("|")}`;

type Group = { name: string; aliases: string[]; memberCount: number };

/** 兩組之間只要有任一寫法是「同一個名字的不同寫法」（nameVariant：只差空白全半形、同音字、3 字以上錯／多／少一字；杜杜龍 2026-12-15 統一規則）就列入建議；人數多的當保留。 */
export function findMergePairs(type: string, groups: Group[], rejected: Set<string>): NameMergeSuggestion[] {
  const gs = groups.filter((g) => g.name.trim()).map((g) => ({ g, forms: [...new Set([g.name, ...g.aliases].map(nearNorm))].filter((x) => [...x].length >= 2) }));
  const out: NameMergeSuggestion[] = [];
  for (let i = 0; i < gs.length; i++) {
    for (let j = i + 1; j < gs.length; j++) {
      const a = gs[i]!;
      const b = gs[j]!;
      if (!a.forms.some((x) => b.forms.some((y) => x === y || nameVariant(x, y)))) continue;
      const key = mergePairKey(type, a.g.name, b.g.name);
      if (rejected.has(key)) continue;
      const [keep, drop] = a.g.memberCount >= b.g.memberCount ? [a.g, b.g] : [b.g, a.g];
      out.push({ key, keep: { name: keep.name, count: keep.memberCount, aliases: keep.aliases }, drop: { name: drop.name, count: drop.memberCount, aliases: drop.aliases } });
    }
  }
  return out.sort((x, y) => y.keep.count + y.drop.count - (x.keep.count + x.drop.count)).slice(0, 200);
}

/** 用會員中心目前的群組（含別名）整份更新這個種類的對照。 */
export async function syncAliases(db: D1Database, type: MergeType, groups: Group[]): Promise<void> {
  const stmts = [db.prepare("DELETE FROM name_aliases WHERE type = ?").bind(type)];
  for (const g of groups) for (const a of g.aliases) if (nearNorm(a) !== nearNorm(g.name)) stmts.push(db.prepare("INSERT OR REPLACE INTO name_aliases (type, alias_norm, canonical) VALUES (?, ?, ?)").bind(type, nearNorm(a), g.name));
  await db.batch(stmts);
}

/** 合併／拆開後立即更新對照（不用等下次打開建議頁）。 */
export async function noteAliasChange(db: D1Database, type: string, action: "merge" | "split", from: string[], to: string | undefined): Promise<void> {
  if (!isMergeType(type)) return;
  const stmts = from.map((f) =>
    action === "merge" && to && nearNorm(f) !== nearNorm(to)
      ? db.prepare("INSERT OR REPLACE INTO name_aliases (type, alias_norm, canonical) VALUES (?, ?, ?)").bind(type, nearNorm(f), to)
      : db.prepare("DELETE FROM name_aliases WHERE type = ? AND alias_norm = ?").bind(type, nearNorm(f)),
  );
  // 被併進來的那一組原本若是別人的保留名字，指向它的別名也改指向新的保留名字
  if (action === "merge" && to) for (const f of from) stmts.push(db.prepare("UPDATE name_aliases SET canonical = ? WHERE type = ? AND canonical = ?").bind(to, type, f));
  if (stmts.length) await db.batch(stmts);
}

/** 審核人員規則用：寫法（正規化）→ 保留的名字（正規化）。 */
export async function aliasMap(db: D1Database): Promise<Map<string, string>> {
  const rows = (await db.prepare("SELECT type, alias_norm, canonical FROM name_aliases").all<{ type: string; alias_norm: string; canonical: string }>().catch(() => ({ results: [] as { type: string; alias_norm: string; canonical: string }[] }))).results;
  return new Map(rows.map((r) => [`${r.type}|${r.alias_norm}`, nearNorm(r.canonical)]));
}
