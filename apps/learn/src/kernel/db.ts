/** 資料庫小工具。一個請求最多 3 趟來回：能放一起的就放同一個 batch（docs/new/02-伺服器.md）。 */
import type { D1Database, D1PreparedStatement, SqlValue } from "../shared.ts";

export type Stmt = D1PreparedStatement;
export const st = (db: D1Database, sql: string, ...v: SqlValue[]): Stmt => (v.length ? db.prepare(sql).bind(...v) : db.prepare(sql));
export const rows = async <T,>(db: D1Database, sql: string, ...v: SqlValue[]): Promise<T[]> => (await st(db, sql, ...v).all<T>()).results;
export const row = <T,>(db: D1Database, sql: string, ...v: SqlValue[]): Promise<T | null> => st(db, sql, ...v).first<T>();
/** 執行一句寫入，回改到幾筆。 */
export const run = async (db: D1Database, sql: string, ...v: SqlValue[]): Promise<number> => (await st(db, sql, ...v).run()).meta.changes;
/** 幾句查詢一趟拿完：const [a, b] = await many<[A, B]>(db, st(...), st(...))。 */
export async function many<T extends unknown[]>(db: D1Database, ...list: Stmt[]): Promise<{ [K in keyof T]: T[K][] }> {
  if (!list.length) return [] as unknown as { [K in keyof T]: T[K][] };
  return (await db.batch(list)).map((r) => r.results) as { [K in keyof T]: T[K][] };
}
/** 一起成功或一起不做的寫入；空的就不送。超過 100 句自動分批（分批之後就不是「一起」，大量整理才用）。 */
export async function write(db: D1Database, list: (Stmt | null | undefined | false)[]): Promise<number[]> {
  const todo = list.filter((s): s is Stmt => !!s);
  const out: number[] = [];
  for (let i = 0; i < todo.length; i += 100) out.push(...(await db.batch(todo.slice(i, i + 100))).map((r) => r.meta.changes));
  return out;
}
export const marks = (n: number): string => Array(n).fill("?").join(",");
/** 很多編號分批查（D1 一句最多 100 個參數）。 */
export async function inChunks<T, R>(list: readonly T[], size: number, fn: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const parts: T[][] = [];
  for (let i = 0; i < list.length; i += size) parts.push(list.slice(i, i + size));
  return (await Promise.all(parts.map(fn))).flat();
}
/** 很多筆新增：依欄位數自動分成每句不超過 100 個參數。how＝撞到重複時怎麼辦。 */
export function inserts(db: D1Database, table: string, cols: string[], data: SqlValue[][], how: "" | "OR IGNORE" | "OR REPLACE" = ""): Stmt[] {
  const per = Math.max(1, Math.floor(100 / cols.length));
  const out: Stmt[] = [];
  for (let i = 0; i < data.length; i += per) {
    const part = data.slice(i, i + per);
    out.push(st(db, `INSERT ${how} INTO ${table} (${cols.join(",")}) VALUES ${part.map(() => `(${marks(cols.length)})`).join(",")}`, ...part.flat()));
  }
  return out;
}
/** 部分更新：只改有給的欄位；allow＝可以改的欄位（鍵是程式裡的名字、值是資料表欄位）。沒有要改的回 null。 */
export function patch(db: D1Database, table: string, id: string, data: Record<string, unknown>, allow: Record<string, string>, extra: Record<string, SqlValue> = {}): Stmt | null {
  const set: [string, SqlValue][] = Object.entries(allow).filter(([k]) => data[k] !== undefined).map(([k, col]) => [col, data[k] as SqlValue]);
  if (!set.length) return null;
  set.push(...Object.entries(extra));
  return st(db, `UPDATE ${table} SET ${set.map(([c]) => `${c} = ?`).join(", ")} WHERE id = ?`, ...set.map(([, v]) => v), id);
}
/** 讀 JSON 欄位：壞掉或空的給預設。 */
export function parse<T>(text: unknown, fallback: T): T {
  if (typeof text !== "string" || !text) return fallback;
  try {
    return (JSON.parse(text) as T) ?? fallback;
  } catch {
    return fallback;
  }
}
/** LIKE 用的字：把 % _ \ 當成普通字（SQL 要加 ESCAPE '\\'）。D1 的比對字最多 50 個位元組，太長的只用前面那一段。 */
export function likeText(s: string): string {
  let out = "";
  let room = 48;
  for (const ch of s) {
    const x = /[\\%_]/.test(ch) ? `\\${ch}` : ch;
    room -= new TextEncoder().encode(x).length;
    if (room < 0) break;
    out += x;
  }
  return `%${out}%`;
}
