/**
 * 刪除過帳號的人，不可以從備份裡跑回來（負責：3 後台）。
 * 名單有兩份：名冊的事件，和檔案桶 backup/gone/ 底下一個人一個小檔（資料庫整個不見也還在）。
 * 拿掉哪些東西，照每一區登記的資料表（kernel/tables.ts），和真的刪除帳號（members/apply.ts）是同一份。
 */
import type { Cell } from "../../../../../../packages/shared/src/backup-io.ts";
import type { Base } from "../../../kernel/base.ts";
import { run } from "../../../kernel/db.ts";
import { allTables } from "../../../kernel/tables.ts";
import { twDay } from "../../../shared.ts";
import { goneFromOld } from "../old-db.ts";

const LIST = "backup/gone/";

/** 刪除名單：會員編號 → 哪一天刪的。 */
export async function goneList(b: Base): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let cursor: string | undefined; ; ) {
    const page = await b.env.MEDIA.list({ prefix: LIST, limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects) out.set(o.key.slice(LIST.length + 11), o.key.slice(LIST.length, LIST.length + 10));
    if (!page.truncated || !page.cursor) return out;
    cursor = page.cursor;
  }
}
/** 有人刪除帳號：先記進名單；操作紀錄裡「對他做了什麼」寫的字會有名字，也清掉；有綁舊網站的資料庫就一起清。 */
export async function gone(b: Base, id: string): Promise<void> {
  if (!(await goneList(b)).has(id)) await b.env.MEDIA.put(`${LIST}${twDay()}_${id}`, id);
  await run(b.db, "UPDATE audit SET detail = '' WHERE kind = 'member' AND target_id = ?", id);
  await goneFromOld(b, id);
}

export type Joined = Map<string, { to: string; at: string }>;
/** 名冊記著的：誰刪除了、誰併進誰（照發生的順序；拆回去的不算）。 */
export async function sinceThen(b: Base): Promise<{ gone: Map<string, string>; into: Joined }> {
  const gone = new Map<string, string>();
  const into: Joined = new Map();
  for (let after = 0; ; ) {
    const list = await b.roster.events(after, 500);
    for (const e of list) {
      after = Math.max(after, e.seq);
      if (!e.member) continue;
      if (e.kind === "deleted") gone.set(e.member, e.at);
      if (e.kind === "merged" || e.kind === "split") into.delete(e.member);
      if (e.kind === "merged" && e.other) into.set(e.member, { to: e.other, at: e.at });
    }
    if (list.length < 500) break;
  }
  for (const [id, day] of await goneList(b)) if (!gone.has(id)) gone.set(id, `${day}T00:00:00.000Z`);
  return { gone, into };
}
/** 以前併進他們的舊帳號也算他們：比較早的備份裡還是舊的編號。 */
export function withOld(ids: Iterable<string>, into: Joined): Set<string> {
  const out = new Set(ids);
  for (const from of into.keys()) {
    let to = from;
    for (let n = 0; n < 20 && into.has(to); n++) to = into.get(to)!.to;
    if (out.has(to)) out.add(from);
  }
  return out;
}
/** 「和現在比對」用：比一次要看很多檔案，五分鐘內用同一份名單。名冊沒有回答就先不濾，真的放回去時還會再濾一次。 */
export async function goneNow(b: Base): Promise<ReadonlySet<string>> {
  const had = b.mem.note<ReadonlySet<string>>("backup.gone");
  if (had) return had;
  const all = await sinceThen(b).catch(() => null);
  if (!all) return new Set();
  const out = withOld(all.gone.keys(), all.into);
  b.mem.keep("backup.gone", out, 5 * 60_000);
  return out;
}

/** 掛在別張表底下、會跟著一起刪的：哪一欄、指到哪一張。資料庫自己會刪，備份檔要自己找；漏了測試會說。 */
export const UNDER: Record<string, { col: string; of: string }> = {
  order_events: { col: "order_id", of: "orders" },
  list_items: { col: "list_id", of: "lists" },
  list_days: { col: "list_id", of: "lists" },
  list_links: { col: "list_id", of: "lists" },
};
/** 底下掛著別的表的。 */
export const PARENTS: ReadonlySet<string> = new Set(Object.values(UNDER).map((u) => u.of));
const rulesOf = (t: string) => Object.entries(allTables()[t]?.members ?? {}).filter(([, m]) => m.gone !== "stay");
/** 這張表裡可能有他的東西（自己有會員編號的）。 */
export const touches = (t: string): boolean => t === "audit" || rulesOf(t).length > 0;

/** 登記表裡「只有這種列才算」的條件（SQL），在備份檔裡也要看得懂。 */
export function fits(when: string | undefined, of: (col: string) => Cell): boolean {
  if (!when) return true;
  const [, col, op, want] = /^(\w+) (=|<>) '([^']*)'$/.exec(when) ?? [];
  if (!col) throw new Error(`看不懂的條件：${when}`);
  return (String(of(col) ?? "") === want) === (op === "=");
}
/** 整筆拿掉的是哪幾筆（表 → 編號）：掛在底下的要跟著拿。 */
export type Lost = Record<string, string[]>;
/** 拿掉以後剩下的；本來就沒有他們的東西是 null。n＝動到幾筆。 */
export function without(t: string, cols: readonly string[], list: readonly Cell[][], who: ReadonlySet<string>, lost: Lost = {}): { rows: Cell[][]; n: number } | null {
  const rules = rulesOf(t);
  const under = UNDER[t];
  const dead = new Set(under ? lost[under.of] : []);
  const rows: Cell[][] = [];
  let n = 0;
  for (const r of list) {
    const of = (col: string): Cell => r[cols.indexOf(col)] ?? null;
    const hit = rules.filter(([col, m]) => who.has(String(of(col) ?? "")) && fits(m.when, of));
    if (hit.some(([, m]) => m.gone === "delete") || (under && dead.has(String(of(under.col))))) {
      if (PARENTS.has(t)) (lost[t] ??= []).push(String(of("id")));
      n++;
      continue;
    }
    const wipe = hit.map(([col]) => col);
    if (t === "audit" && of("kind") === "member" && who.has(String(of("target_id"))) && of("detail")) wipe.push("detail");
    if (wipe.length) n++;
    rows.push(wipe.length ? r.map((v, i) => (wipe.includes(cols[i]!) ? "" : v)) : r);
  }
  return n ? { rows, n } : null;
}
