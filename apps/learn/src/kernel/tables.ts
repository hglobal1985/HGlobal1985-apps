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
export type MemberColumn = { merge: OnMerge; gone: OnGone; /** 刪除帳號時同一列還要清空哪幾欄（列留著，但裡面的照片不可以留）。 */ wipe?: string[]; /** 只有這種列的這一欄才是會員編號（SQL，例 "kind = 'team'"）；不寫＝全部都是。 */ when?: string };
export type TableRule = {
  /** 放什麼（給人看）。 */
  what: string;
  /** 在哪一個資料庫；不寫＝db（hg-learn）。 */
  db?: DbName;
  members?: Record<string, MemberColumn>;
  /** 哪幾欄是中心編號：會員中心把兩個中心合在一起時，這裡跟著換。值＝只有這種列才算（SQL）；全部都算就寫 ""。 */
  units?: Record<string, string>;
  /** 合併時兩邊都有同一筆，每一欄怎麼合成一筆（SQL；t＝留下的、f＝要收起來的）。沒寫的欄位照留下的那一筆。 */
  both?: Record<string, string>;
  /** 拆回來時，留下的那一筆要怎麼還原（t＝現在的、f＝當初收起來的、o＝合成以前原本的樣子）；沒寫的欄位不動。 */
  apart?: Record<string, string>;
  /** 存 R2 鑰匙的欄位：清掉沒人用的檔案時，這些都算「還在用」。 */
  files?: string[];
  /** 同上，但一欄裡放好幾個鑰匙（JSON 陣列）。 */
  fileLists?: string[];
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

/** when＝只有這種列的這一欄才是會員編號（"kind = 'channel'"）。 */
export const move = (gone: OnGone, when?: string): MemberColumn => ({ merge: "move", gone, when });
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
/** 要換編號的一欄：go＝搬過去（false＝拿掉就好）；when＝只有這種列才算。 */
type Cell = { col: string; go: boolean; when: string };
type Job = { table: string; rule: TableRule; cells: Cell[] };
/** 依資料庫分組，每一組一個 batch。 */
function plan(tables: Tables, pick: (r: TableRule) => Cell[]): Map<DbName, Job[]> {
  const out = new Map<DbName, Job[]>();
  for (const [table, rule] of Object.entries(tables)) {
    const cells = pick(rule);
    if (cells.length) out.set(rule.db ?? "db", [...(out.get(rule.db ?? "db") ?? []), { table, rule, cells }]);
  }
  return out;
}
const memberCells = (r: TableRule): Cell[] => Object.entries(r.members ?? {}).flatMap(([col, m]) => (m.merge === "stay" ? [] : [{ col, go: m.merge === "move", when: m.when ?? "" }]));
const unitCells = (r: TableRule): Cell[] => Object.entries(r.units ?? {}).map(([col, when]) => ({ col, go: true, when }));
const and = (when: string): string => (when ? ` AND ${when}` : "");
/** 這一欄是不是主鍵的一部分（是＝可能撞到同一筆）；主鍵的其他幾欄。 */
const keyOf = (all: Column[], col: string) => ({ keyed: all.some((c) => c.pk && c.name === col), rest: all.filter((c) => c.pk && c.name !== col).map((c) => c.name) });
const sets = (x: Record<string, string>): string => Object.entries(x).map(([c, sql]) => `${c} = ${sql}`).join(", ");

/** 這次合併的代號：拆回、還原備份以後要找得到同一次的留底。 */
export const mergeKey = (from: string, to: string): string => `${from}>${to}`;
/**
 * 把 from 的資料全部併給 to。key＝這次合併的編號，七天內可以用它拆回（splitMember）。
 * 重做一次也不會壞：已經搬過的，第二次就沒有東西可以搬。
 */
export const mergeMember = (env: Env, tables: Tables, from: string, to: string, key: string, now: string): Promise<void> => join(env, plan(tables, memberCells), from, to, key, now);
/** 會員中心把 from 這個中心併進 to：這裡存的中心編號全部跟著換。 */
export const mergeUnit = (env: Env, tables: Tables, from: string, to: string, key: string, now: string): Promise<void> => join(env, plan(tables, unitCells), from, to, key, now);
/** 合併錯了，拆回去：編號是主鍵的，留底的那幾列放回原樣；編號只是其中一欄的，只把編號換回來。合併之後 to 自己新增的不動。 */
export const splitMember = (env: Env, tables: Tables, key: string, to: string): Promise<number> => part(env, plan(tables, memberCells), key, to);
export const splitUnit = (env: Env, tables: Tables, key: string, to: string): Promise<number> => part(env, plan(tables, unitCells), key, to);

async function join(env: Env, jobs: Map<DbName, Job[]>, from: string, to: string, key: string, now: string): Promise<void> {
  if (from === to) return;
  for (const [name, list] of jobs) {
    const db = dbOf(env, name);
    const info = await Promise.all(list.map((j) => columns(db, j.table)));
    // 行為紀錄（events）可以丟，不留底；其他的整列先存一份。
    await whole(db, list.flatMap((j, i) => (info[i]!.length ? j.cells.map((c) => joinCell(db, j, c, info[i]!, from, to, name === "events" ? null : { key, now })) : [])));
  }
}
/** 同一欄的那幾句一定要一起成功：只做一半，下次重做時數又會加一遍。 */
async function whole(db: D1Database, groups: Stmt[][]): Promise<number> {
  let [n, now] = [0, [] as Stmt[]];
  for (const g of [...groups, null]) {
    if (now.length && (!g || now.length + g.length > 100)) {
      n += (await write(db, now)).reduce((a, b) => a + b, 0);
      now = [];
    }
    now.push(...(g ?? []));
  }
  return n;
}
function joinCell(db: D1Database, j: Job, { col, go, when }: Cell, all: Column[], from: string, to: string, keep: { key: string; now: string } | null): Stmt[] {
  const { table, rule } = j;
  const { keyed, rest } = keyOf(all, col);
  const same = (a: string, b: string) => rest.map((c) => ` AND ${a}.${c} = ${b}.${c}`).join("");
  const list: Stmt[] = [];
  // moved：1＝搬過去了；0＝to 本來就有同一筆，from 的那一筆會收起來；2＝合成一筆以前，to 原本的樣子。
  const moved = !go ? "0" : keyed ? `NOT EXISTS (SELECT 1 FROM ${table} b WHERE b.${col} = ?3${same("b", "a")})` : "1";
  const both = go && keyed && rule.both;
  const save = (what: string, where: string) => `INSERT INTO merge_rows (merge_key, tbl, col, moved, row_json, at) SELECT ?1, '${table}', '${col}', ${what}, ${rowJson(all.map((c) => c.name))}, ?2 FROM ${table} a WHERE ${where}`;
  if (keep) list.push(st(db, save(moved, `a.${col} = ?4${and(when)}`), keep.key, keep.now, to, from));
  if (keep && both) list.push(st(db, save("2", `a.${col} = ?3 AND EXISTS (SELECT 1 FROM ${table} b WHERE b.${col} = ?4${same("b", "a")})`), keep.key, keep.now, to, from));
  if (both) list.push(st(db, `UPDATE ${table} AS t SET ${sets(both)} FROM ${table} AS f WHERE t.${col} = ?1 AND f.${col} = ?2${same("f", "t")}`, to, from));
  if (go) list.push(st(db, `UPDATE OR IGNORE ${table} SET ${col} = ?1 WHERE ${col} = ?2${and(when)}`, to, from));
  // 撞到 to 已經有的同一筆：留 to 的，from 的刪掉。
  list.push(st(db, `DELETE FROM ${table} WHERE ${col} = ?1${and(when)}`, from));
  return list;
}
async function part(env: Env, jobs: Map<DbName, Job[]>, key: string, to: string): Promise<number> {
  let n = 0;
  for (const [name, list] of jobs) {
    if (name === "events") continue;
    const db = dbOf(env, name);
    const kept = new Set((await rows<{ tbl: string }>(db, "SELECT DISTINCT tbl FROM merge_rows WHERE merge_key = ?", key)).map((r) => r.tbl));
    const mine = list.filter((j) => kept.has(j.table));
    if (!mine.length) continue;
    const info = await Promise.all(mine.map((j) => columns(db, j.table)));
    // 同一張表有兩欄會員編號時倒著還原：後面那一欄留的底，是前面那一欄搬過以後的樣子。
    n += await whole(db, mine.flatMap((j, i) => [...j.cells].reverse().map((c) => partCell(db, j, c, info[i]!, key, to))));
  }
  return n;
}
function partCell(db: D1Database, { table, rule }: Job, { col, when }: Cell, all: Column[], key: string, to: string): Stmt[] {
  const { keyed, rest } = keyOf(all, col);
  const pick = (c: string) => `json_extract(m.row_json, '$.${c}')`;
  const from = `FROM merge_rows m WHERE m.merge_key = ?1 AND m.tbl = '${table}' AND m.col = '${col}'`;
  const list: Stmt[] = [];
  // 編號是主鍵的一部分：搬過去的那一筆是新的一列，要先拿掉，再放回原本的。
  if (keyed) list.push(st(db, `DELETE FROM ${table} WHERE ${col} = ?2${and(when)} AND EXISTS (SELECT 1 ${from} AND m.moved = 1${rest.map((c) => ` AND ${pick(c)} = ${table}.${c}`).join("")})`, key, to));
  const old = (moved: number) => `(SELECT ${all.map((c) => `${pick(c.name)} AS ${c.name}`).join(", ")} ${from} AND m.moved = ${moved})`;
  if (keyed && rule.apart) list.push(st(db, `UPDATE ${table} AS t SET ${sets(rule.apart)} FROM ${old(0)} AS f, ${old(2)} AS o WHERE t.${col} = ?2${rest.map((c) => ` AND f.${c} = t.${c} AND o.${c} = t.${c}`).join("")}`, key, to));
  // 編號只是其中一欄：把那一欄換回來就好。合併以後改過的（課程內容、審核結果、登出過）照現在的樣子，不可以被留底蓋回去。
  if (!keyed) list.push(st(db, `UPDATE ${table} AS t SET ${col} = o.${col} FROM ${old(1)} AS o WHERE t.${col} = ?2${rest.map((c) => ` AND t.${c} = o.${c}`).join("")}`, key, to));
  list.push(st(db, `INSERT OR ${keyed ? "REPLACE" : "IGNORE"} INTO ${table} (${all.map((c) => c.name).join(", ")}) SELECT ${all.map((c) => pick(c.name)).join(", ")} ${from} AND m.moved < 2`, key));
  list.push(st(db, `DELETE FROM merge_rows WHERE merge_key = ?1 AND tbl = '${table}' AND col = '${col}'`, key));
  return list;
}
/** 刪除帳號：照登記的，刪掉、清空，或留著只剩編號。 */
export async function removeMember(env: Env, tables: Tables, id: string): Promise<void> {
  const lists = new Map<DbName, Stmt[]>();
  for (const [table, rule] of Object.entries(tables))
    for (const [col, m] of Object.entries(rule.members ?? {})) {
      const blank = [...(m.gone === "blank" ? [col] : []), ...(m.wipe ?? [])];
      if (m.gone === "stay" && !blank.length) continue;
      const name = rule.db ?? "db";
      const where = `WHERE ${col} = ?${and(m.when ?? "")}`;
      lists.set(name, [...(lists.get(name) ?? []), st(dbOf(env, name), m.gone === "delete" ? `DELETE FROM ${table} ${where}` : `UPDATE ${table} SET ${blank.map((x) => `${x} = ''`).join(", ")} ${where}`, id)]);
    }
  for (const [name, list] of lists) await write(dbOf(env, name), list);
}
