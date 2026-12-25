/** 很多筆一句寫完：整批放在一個 JSON 參數裡（一門課有兩百多筆教材，一筆一句會超過資料庫一次能做的量）。 */
import type { D1Database, SqlValue } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import { type Stmt, st } from "../../kernel/db.ts";
import { type VersionRow, versionsStmt } from "../../kernel/versions.ts";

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
/** 一起寫（要嘛全部成功、要嘛全部沒改），順便把新的版本號帶回來：同一個請求接著讀目錄，看到的就是剛改好的。 */
export async function commit(b: Base & { forget?: () => void }, list: readonly (Stmt | null | false | undefined)[]): Promise<number[]> {
  const res = await b.db.batch<VersionRow>([...list.filter((x): x is Stmt => !!x), versionsStmt(b.db)]);
  b.tookVersions(res.at(-1)!.results);
  b.fresh = true;
  b.forget?.();
  return res.slice(0, -1).map((r) => r.meta.changes ?? 0);
}
