/** 資料庫小工具，還有「兩個資料庫一起改」的做法。 */
import type { D1Database, D1PreparedStatement, D1Result, SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { Ctx } from "../env.ts";
import { newUuid } from "./crypto.ts";
import { safeText } from "./safe.ts";
import type { What } from "./what.ts";

/** 一句 SQL 和它的值：可以先存進待辦，之後再做。 */
export type Stmt = { sql: string; args: SqlValue[] };
export const st = (sql: string, ...args: SqlValue[]): Stmt => ({ sql, args });
export const bind = (db: D1Database, s: Stmt): D1PreparedStatement => db.prepare(s.sql).bind(...s.args);

export const row = <T>(db: D1Database, sql: string, ...args: SqlValue[]): Promise<T | null> => db.prepare(sql).bind(...args).first<T>();
export const rows = async <T>(db: D1Database, sql: string, ...args: SqlValue[]): Promise<T[]> => (await db.prepare(sql).bind(...args).all<T>()).results;
/** 一起成功、一起失敗。 */
export const batch = (db: D1Database, list: Stmt[]): Promise<D1Result<unknown>[]> => (list.length ? db.batch<unknown>(list.map((s) => bind(db, s))) : Promise.resolve([]));
/** n 個問號。 */
export const marks = (n: number): string => Array(n).fill("?").join(",");
/** D1 一句最多 100 個參數：一長串編號分批做。 */
export async function inChunks<T, R>(list: readonly T[], size: number, fn: (part: T[]) => Promise<R[]>): Promise<R[]> {
  const out: R[] = [];
  for (let i = 0; i < list.length; i += size) out.push(...(await fn(list.slice(i, i + size))));
  return out;
}

/** 名冊那一半還沒寫進去：排程一分鐘內會接著做完，不是失敗。message＝在做哪一件事。 */
export class Unfinished extends Error {}

/**
 * 保險箱和名冊一起改。兩個資料庫沒辦法「一起成功或一起失敗」，所以：
 * ①保險箱這邊一次寫好，同一批放一張待辦（名冊要做哪幾句） ②做名冊，同一批留下「做過了」的記號
 * ③把待辦刪掉。中間斷在哪一步，排程（drainOutbox）都能接著做完，而且不會做兩次。
 */
export async function both(c: Ctx, what: string, vault: Stmt[], roster: Stmt[]): Promise<void> {
  if (!roster.length) return void (await batch(c.vault, vault));
  if (!vault.length) return void (await batch(c.roster, roster));
  const id = newUuid(c.now.getTime());
  await batch(c.vault, [...vault, st("INSERT INTO outbox (id, what, work_json, at) VALUES (?, ?, ?, ?)", id, what, JSON.stringify(roster), c.at)]);
  try {
    // 多半只是一時忙：馬上再試一次，還是不行才交給排程
    await applyWork(c, id, roster).catch(() => applyWork(c, id, roster));
  } catch (e) {
    console.error(`名冊還沒寫進去，排程會接著做（${what}）：`, safeText((e as Error).message));
    throw new Unfinished(what);
  }
  c.after(batch(c.vault, [st("DELETE FROM outbox WHERE id = ?", id)]));
}
async function applyWork(c: Ctx, id: string, work: Stmt[]): Promise<void> {
  try {
    await batch(c.roster, [st("INSERT INTO applied (id, at) VALUES (?, ?)", id, c.at), ...work]);
  } catch (e) {
    // 記號已經在了＝上一次其實有做完，只是來不及回報
    if (!/UNIQUE constraint failed: applied\.id/i.test((e as Error).message)) throw e;
  }
}

/** 排程：把中斷的待辦做完。回做完幾件、還卡著幾件。 */
export async function drainOutbox(c: Ctx, limit = 50): Promise<{ done: number; stuck: number }> {
  const before = new Date(c.now.getTime() - 5000).toISOString();
  const list = await rows<{ id: string; what: string; work_json: string }>(c.vault, "SELECT id, what, work_json FROM outbox WHERE at <= ? ORDER BY at LIMIT ?", before, limit);
  let done = 0;
  for (const x of list) {
    try {
      await applyWork(c, x.id, JSON.parse(x.work_json) as Stmt[]);
      await batch(c.vault, [st("DELETE FROM outbox WHERE id = ?", x.id)]);
      done++;
    } catch (e) {
      await batch(c.vault, [st("UPDATE outbox SET tries = tries + 1, error = ? WHERE id = ?", (e as Error).message.slice(0, 200), x.id)]);
    }
  }
  return { done, stuck: list.length - done };
}

/** 這幾種 App 要馬上跟著做，不能等下一分鐘：搬資料，還有被登出、停用的人正開著的聊天要斷線。 */
const HEAVY = new Set(["merged", "split", "deleted", "unit", "signout", "off", "on"]);
const newsOf = (c: Ctx, kind: string): typeof st => (HEAVY.has(kind) && c.news.add("now"), st);
/**
 * 寫一筆給 App 讀的事件。號碼取「上一號加一」和「現在的毫秒」比較大的：
 * 就算有一天資料庫倒回昨天，新的號碼也一定比 App 讀過的大，不會漏讀。
 */
export const event = (c: Ctx, kind: string, member: string | null, other: string | null = null): Stmt =>
  newsOf(c, kind)("INSERT INTO events (seq, kind, member_id, other, at) VALUES (MAX(COALESCE((SELECT MAX(seq) FROM events), 0) + 1, ?), ?, ?, ?, ?)", c.now.getTime(), kind, member, other, c.at);
/** 同一種事件一次寫好幾個人。 */
export const eventsFor = (c: Ctx, kind: string, members: readonly string[], other: string | null = null): Stmt =>
  newsOf(c, kind)("INSERT INTO events (seq, kind, member_id, other, at) SELECT MAX(COALESCE((SELECT MAX(seq) FROM events), 0) + 1, ?) + x.key, ?, x.value, ?, ? FROM json_each(?) x", c.now.getTime(), kind, other, c.at, JSON.stringify(members));
/** 只記「誰做了什麼」，沒有改到可以復原的資料（登入、加登入方式…）。 */
export const note = (c: Ctx, what: What, member: string | null, by: string | null, app: string | null, detail?: Record<string, unknown>): Stmt =>
  st("INSERT INTO changes (batch, what, member_id, tbl, new_json, by_id, app, at) VALUES (?, ?, ?, '', ?, ?, ?, ?)", newUuid(c.now.getTime()), what, member, detail ? JSON.stringify(detail) : null, by, app, c.at);
