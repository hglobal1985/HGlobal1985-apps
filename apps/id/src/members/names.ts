/** 名字的寫法和搜尋用的拆字。改名字、換代碼的時候，都從這裡重做一次。 */
import { norm } from "../../../../packages/shared/src/text.ts";
import { type Stmt, st } from "../lib/db.ts";

/** 「林示範」→ 林示範、示範、範：打後面幾個字也找得到人。 */
export function suffixes(text: string): string[] {
  const n = [...norm(text)];
  return [...new Set(n.map((_, i) => n.slice(i).join("")))];
}

/**
 * 重做一個人的搜尋拆字：大家看得到的名字，加上現在的公開代碼（含去掉國碼的寫法）。
 * 本名只有窗口看得到，不放進來。要排在改名字、換代碼那幾句後面。
 */
export function partsWork(member: string, names: string[]): Stmt[] {
  return [
    st("DELETE FROM person_parts WHERE member_id = ?", member),
    st("INSERT OR IGNORE INTO person_parts (part, member_id) SELECT value, ? FROM json_each(?)", member, JSON.stringify([...new Set(names.flatMap(suffixes))])),
    st("INSERT OR IGNORE INTO person_parts (part, member_id) SELECT lower(code), member_id FROM person_codes WHERE member_id = ? AND now = 1", member),
    st("INSERT OR IGNORE INTO person_parts (part, member_id) SELECT lower(substr(code, 3)), member_id FROM person_codes WHERE member_id = ? AND now = 1", member),
  ];
}

export type NameKind = "name" | "legal" | "alias" | "old" | "couple";
/** 記一種寫法（已經有就換成新的原文）。 */
export const nameWork = (member: string, kind: NameKind, name: string): Stmt =>
  st("INSERT INTO person_names (norm, member_id, name, kind) VALUES (?, ?, ?, ?) ON CONFLICT (norm, member_id, kind) DO UPDATE SET name = excluded.name", norm(name), member, name, kind);
