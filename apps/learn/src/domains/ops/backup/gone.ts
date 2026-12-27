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
/** 永久清除以後又回來用的人，同樣一個人一個小檔。 */
const BACK = "backup/back/";

/** 刪除名單：會員編號 → 哪一天刪的（刪了好幾次的算最後一次）。 */
export const goneList = (b: Base): Promise<Map<string, string>> => listed(b, LIST);
async function listed(b: Base, prefix: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  for (let cursor: string | undefined; ; ) {
    const page = await b.env.MEDIA.list({ prefix, limit: 1000, ...(cursor ? { cursor } : {}) });
    for (const o of page.objects) out.set(o.key.slice(prefix.length + 11), o.key.slice(prefix.length, prefix.length + 10));
    if (!page.truncated || !page.cursor) return out;
    cursor = page.cursor;
  }
}
/** 有人刪除帳號：先記進名單；操作紀錄裡「對他做了什麼」寫的字會有名字，也清掉；有綁舊網站的資料庫就一起清。 */
export async function gone(b: Base, id: string): Promise<void> {
  const [had, back] = await Promise.all([goneList(b), listed(b, BACK)]);
  if (!had.has(id) || (back.get(id) ?? "") >= had.get(id)!) await b.env.MEDIA.put(`${LIST}${twDay()}_${id}`, id);
  await run(b.db, "UPDATE audit SET detail = '' WHERE kind = 'member' AND target_id = ?", id);
  await goneFromOld(b, id);
}

/** 他回來了。已經永久清除過的才要記：他以後新的資料，不可以再照刪除名單拿掉。 */
export async function back(b: Base, id: string): Promise<void> {
  if ((await goneList(b)).has(id)) await b.env.MEDIA.put(`${BACK}${twDay()}_${id}`, id);
}

export type Joined = Map<string, { to: string; at: string }>;
/**
 * 名冊記著的（照發生的順序；拆回去的不算）。
 * gone＝永久清除了、into＝誰併進誰、away＝刪除了但還在可以回來的期限內、again＝永久清除以後又回來用的（什麼時候清除的）、back＝什麼時候回來的。
 */
export type Since = { gone: Map<string, string>; into: Joined; away: Map<string, string>; again: Map<string, string>; back: Map<string, { at: string; bare: boolean }> };
export async function sinceThen(b: Base): Promise<Since> {
  const [away, again, back] = [new Map<string, string>(), new Map<string, string>(), new Map<string, { at: string; bare: boolean }>()];
  const gone = new Map<string, string>();
  const into: Joined = new Map();
  for (let after = 0; ; ) {
    const list = await b.roster.events(after, 500);
    for (const e of list) {
      after = Math.max(after, e.seq);
      if (!e.member) continue;
      if (e.kind === "off" && e.other === "leave") away.set(e.member, e.at);
      if (e.kind === "deleted") {
        gone.set(e.member, e.at);
        for (const m of [away, again, back]) m.delete(e.member);
      }
      if (e.kind === "on" && (e.other === "back" || e.other === "bare")) {
        const was = gone.get(e.member);
        if (was) again.set(e.member, was);
        gone.delete(e.member);
        away.delete(e.member);
        back.set(e.member, { at: e.at, bare: e.other === "bare" });
      }
      if (e.kind === "merged" || e.kind === "split") into.delete(e.member);
      if (e.kind === "merged" && e.other) into.set(e.member, { to: e.other, at: e.at });
    }
    if (list.length < 500) break;
  }
  // 名冊的事件只留九十天，更早的看檔案桶的名單
  const [list, came] = await Promise.all([goneList(b), listed(b, BACK)]);
  for (const [id, day] of list) {
    if (gone.has(id) || again.has(id)) continue;
    if (back.has(id) || (came.get(id) ?? "") >= day) again.set(id, `${day}T23:59:59.000Z`);
    else gone.set(id, `${day}T00:00:00.000Z`);
  }
  return { gone, into, away, again, back };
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
const rulesOf = (t: string) => Object.entries(allTables()[t]?.members ?? {}).filter(([, m]) => m.gone !== "stay" || m.wipe);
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
    const wipe = hit.flatMap(([col, m]) => [...(m.gone === "blank" ? [col] : []), ...(m.wipe ?? [])]);
    if (t === "audit" && of("kind") === "member" && who.has(String(of("target_id"))) && of("detail")) wipe.push("detail");
    if (wipe.length) n++;
    rows.push(wipe.length ? r.map((v, i) => (wipe.includes(cols[i]!) ? "" : v)) : r);
  }
  return n ? { rows, n } : null;
}
