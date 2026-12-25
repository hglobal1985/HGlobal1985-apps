/**
 * 每一張資料表都要在自己那一區登記一次（格式和會員中心 apps/id/src/tables.ts 一樣）：
 * 裡面哪幾欄是會員編號、兩個帳號合併時怎麼辦、刪除帳號時怎麼辦、哪幾欄是檔案鑰匙、備份要不要帶。
 * 漏登記，測試不會過（tests/tables.test.ts）。合併、拆回、刪除帳號都照這份表自動做，不用自己寫。
 */
import type { D1Database } from "../shared.ts";
import { type Stmt, rows, st, write } from "./db.ts";
import type { Env } from "./env.ts";

export type DbName = "db" | "watch" | "events" | "chat";
/** 合併（dropped 併進 kept）：move＝改成 kept（撞到同一筆就留 kept 的）；drop＝dropped 的那幾筆刪掉；stay＝不動（歷史紀錄）。 */
export type OnMerge = "move" | "drop" | "stay";
/** 刪除帳號：delete＝整筆刪掉；blank＝那一欄清空，其他留著；stay＝留著（只有編號，查得到做過什麼）。 */
export type OnGone = "delete" | "blank" | "stay";
export type MemberColumn = { merge: OnMerge; gone: OnGone };
export type TableRule = {
  /** 放什麼（給人看）。 */
  what: string;
  /** 在哪一個資料庫；不寫＝db（hg-learn）。 */
  db?: DbName;
  members?: Record<string, MemberColumn>;
  /** 存 R2 鑰匙的欄位：清掉沒人用的檔案時，這些都算「還在用」。 */
  files?: string[];
  /** 每週備份要不要帶；不帶的要寫原因。 */
  backup: true | { skip: string };
};
export type Tables = Record<string, TableRule>;

/** 全部的表（App 啟動時收在這裡）：備份、還原要知道有哪些表、是哪一區的。 */
export type KnownTable = TableRule & { domain: string };
let known: Record<string, KnownTable> = {};
export function knowTables(list: readonly { name: string; tables: Tables }[]): void {
  known = Object.fromEntries(list.flatMap((d) => Object.entries(d.tables).map(([t, rule]) => [t, { ...rule, domain: d.name }])));
}
export const allTables = (): Record<string, KnownTable> => known;

export const move = (gone: OnGone): MemberColumn => ({ merge: "move", gone });
export const drop = (gone: OnGone): MemberColumn => ({ merge: "drop", gone });
export const stay = (gone: OnGone = "stay"): MemberColumn => ({ merge: "stay", gone });

export const dbOf = (env: Env, name: DbName = "db"): D1Database => ({ db: env.DB, watch: env.WATCH, events: env.EVENTS, chat: env.CHAT })[name];

type Column = { name: string; pk: number };
const columns = (db: D1Database, table: string): Promise<Column[]> => rows<Column>(db, `SELECT name, pk FROM pragma_table_info('${table}')`);
/** 整列變成一份 JSON。D1 一個函式最多 32 個參數，欄位多的分幾份再合起來（空的欄位會不見，讀的時候一樣是空的）。 */
function rowJson(cols: string[]): string {
  const parts: string[] = [];
  for (let i = 0; i < cols.length; i += 15) parts.push(`json_object(${cols.slice(i, i + 15).map((c) => `'${c}', a.${c}`).join(", ")})`);
  return parts.reduce((x, y) => `json_patch(${x}, ${y})`);
}
type Job = { table: string; rule: TableRule; cols: [string, MemberColumn][] };
/** 依資料庫分組，每一組一個 batch。 */
function plan(tables: Tables, pick: (m: MemberColumn) => boolean): Map<DbName, Job[]> {
  const out = new Map<DbName, Job[]>();
  for (const [table, rule] of Object.entries(tables)) {
    const cols = Object.entries(rule.members ?? {}).filter(([, m]) => pick(m));
    if (!cols.length) continue;
    const db = rule.db ?? "db";
    out.set(db, [...(out.get(db) ?? []), { table, rule, cols }]);
  }
  return out;
}

/**
 * 把 from 的資料全部併給 to。key＝這次合併的編號，七天內可以用它拆回（splitMember）。
 * 重做一次也不會壞：已經搬過的，第二次就沒有東西可以搬。
 */
export async function mergeMember(env: Env, tables: Tables, from: string, to: string, key: string, now: string): Promise<void> {
  for (const [name, jobs] of plan(tables, (m) => m.merge !== "stay")) {
    const db = dbOf(env, name);
    const info = await Promise.all(jobs.map((j) => columns(db, j.table)));
    const list: Stmt[] = [];
    jobs.forEach(({ table, cols }, i) => {
      const all = info[i]!;
      if (!all.length) return;
      for (const [col, how] of cols) {
        // 留底：行為紀錄可以丟，不留；其他的整列先存一份。moved＝0：to 本來就有同一筆，from 的那一筆會消失。
        if (name !== "events") {
          const rest = all.filter((c) => c.pk && c.name !== col).map((c) => c.name);
          const keyed = all.some((c) => c.pk && c.name === col);
          const clash = how.merge === "drop" ? "0" : keyed ? `NOT EXISTS (SELECT 1 FROM ${table} b WHERE b.${col} = ?3${rest.map((c) => ` AND b.${c} = a.${c}`).join("")})` : "1";
          list.push(st(db, `INSERT INTO merge_rows (merge_key, tbl, col, moved, row_json, at) SELECT ?1, '${table}', '${col}', ${clash}, ${rowJson(all.map((c) => c.name))}, ?2 FROM ${table} a WHERE a.${col} = ?4 AND ?3 <> ?4`, key, now, to, from));
        }
        if (how.merge === "move") list.push(st(db, `UPDATE OR IGNORE ${table} SET ${col} = ? WHERE ${col} = ?`, to, from));
        // 撞到 to 已經有的同一筆：留 to 的，from 的刪掉。
        list.push(st(db, `DELETE FROM ${table} WHERE ${col} = ?`, from));
      }
    });
    await write(db, list);
  }
}
/** 合併錯了，拆回去：把留底的每一列放回原樣。合併之後 to 自己新增的不動。 */
export async function splitMember(env: Env, tables: Tables, key: string, to: string): Promise<number> {
  let n = 0;
  for (const [name, jobs] of plan(tables, (m) => m.merge !== "stay")) {
    if (name === "events") continue;
    const db = dbOf(env, name);
    const kept = new Set((await rows<{ tbl: string }>(db, "SELECT DISTINCT tbl FROM merge_rows WHERE merge_key = ?", key)).map((r) => r.tbl));
    const list: Stmt[] = [];
    for (const { table, cols } of jobs) {
      if (!kept.has(table)) continue;
      const all = await columns(db, table);
      const pick = (c: string) => `json_extract(m.row_json, '$.${c}')`;
      for (const [col] of cols) {
        const keyed = all.some((c) => c.pk && c.name === col);
        const rest = all.filter((c) => c.pk && c.name !== col).map((c) => c.name);
        // 會員編號是主鍵的一部分：搬過去的那一筆是新的一列，要先拿掉，再放回原本的。
        if (keyed) list.push(st(db, `DELETE FROM ${table} WHERE ${col} = ?1 AND EXISTS (SELECT 1 FROM merge_rows m WHERE m.merge_key = ?2 AND m.tbl = '${table}' AND m.col = '${col}' AND m.moved = 1${rest.map((c) => ` AND ${pick(c)} = ${table}.${c}`).join("")})`, to, key));
        list.push(st(db, `INSERT OR REPLACE INTO ${table} (${all.map((c) => c.name).join(", ")}) SELECT ${all.map((c) => pick(c.name)).join(", ")} FROM merge_rows m WHERE m.merge_key = ? AND m.tbl = '${table}' AND m.col = '${col}'`, key));
      }
    }
    list.push(st(db, "DELETE FROM merge_rows WHERE merge_key = ?", key));
    n += (await write(db, list)).reduce((a, b) => a + b, 0);
  }
  return n;
}
/** 刪除帳號：照登記的，刪掉、清空，或留著只剩編號。 */
export async function removeMember(env: Env, tables: Tables, id: string): Promise<void> {
  for (const [name, jobs] of plan(tables, (m) => m.gone !== "stay")) {
    const db = dbOf(env, name);
    await write(
      db,
      jobs.flatMap(({ table, cols }) => cols.map(([col, how]) => st(db, how.gone === "delete" ? `DELETE FROM ${table} WHERE ${col} = ?` : `UPDATE ${table} SET ${col} = '' WHERE ${col} = ?`, id))),
    );
  }
}
