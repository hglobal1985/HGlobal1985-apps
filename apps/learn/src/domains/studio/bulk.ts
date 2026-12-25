/** 很多筆一句寫完：整批放在一個 JSON 參數裡（一門課有兩百多筆教材，一筆一句會超過資料庫一次能做的量）。 */
import type { D1Database, SqlValue } from "../../shared.ts";
import { type Stmt, st } from "../../kernel/db.ts";

type Row = Record<string, SqlValue | boolean>;
const pack = (cols: readonly string[], list: readonly Row[]): string => JSON.stringify(list.map((r) => cols.map((c) => r[c] ?? null)));
const pick = (i: number): string => `json_extract(j.value, '$[${i}]')`;

/** tail＝撞到重複時怎麼辦（ON CONFLICT …）；how＝OR IGNORE。 */
export function insertAll(db: D1Database, table: string, list: readonly Row[], o: { how?: "OR IGNORE"; tail?: string } = {}): Stmt | null {
  if (!list.length) return null;
  const cols = Object.keys(list[0]!);
  return st(db, `INSERT ${o.how ?? ""} INTO ${table} (${cols.join(", ")}) SELECT ${cols.map((_, i) => pick(i)).join(", ")} FROM json_each(?) j WHERE true ${o.tail ?? ""}`, pack(cols, list));
}
/** 每一筆的 id 不能改，其他有寫的欄位都換成新的。 */
export function updateAll(db: D1Database, table: string, list: readonly Row[]): Stmt | null {
  if (!list.length) return null;
  const cols = Object.keys(list[0]!);
  return st(db, `UPDATE ${table} SET ${cols.flatMap((c, i) => (c === "id" ? [] : [`${c} = ${pick(i)}`])).join(", ")} FROM json_each(?) j WHERE ${table}.id = ${pick(cols.indexOf("id"))}`, pack(cols, list));
}
export const deleteAll = (db: D1Database, table: string, col: string, ids: readonly string[]): Stmt | null =>
  ids.length ? st(db, `DELETE FROM ${table} WHERE ${col} IN (SELECT value FROM json_each(?))`, JSON.stringify(ids)) : null;
