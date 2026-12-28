/**
 * 每一次改會員資料都走這裡：同一個動作同一個批號，舊值、新值都留著，可以整批退回去。
 * 用法：const w = new Work(c, "me.save", who); w.set(…); w.tell(…); await w.save();
 * 電話、生日、信箱用 secret()，紀錄留在保險箱；其他都在名冊的 changes。
 */
import type { SqlValue } from "../../../../packages/shared/src/cloud.ts";
import type { Ctx } from "../env.ts";
import { newUuid } from "./crypto.ts";
import { batch, both, event, eventsFor, row, rows, type Stmt, st } from "./db.ts";
import { fail } from "./errors.ts";
import { doneLabel, type What } from "./what.ts";

export type Row = Record<string, SqlValue>;
/** 通知的內容。group＝同一件事的代號：App 那邊還沒看的那一則會被換成新的，不會一直疊。 */
export type Tell = { title: string; body?: string; link?: string; group?: string };
/** 誰做的（null＝系統）、從哪一款 App。again＝以前做過、還原備份以後照樣再做一次：不再通知，也不看期限。quiet＝一次改很多位：不發通知。 */
export type Who = { by: string | null; app: string | null; again?: true; quiet?: true };
export type Logged = { m: string | null; t: string; k: string; o: string | null; n: string | null };

const keys = (r: Row): string[] => Object.keys(r);
const where = (key: Row): { sql: string; args: SqlValue[] } => ({ sql: keys(key).map((k) => `${k} = ?`).join(" AND "), args: Object.values(key) });
/** 值一樣就不用寫。 */
const same = (a: SqlValue | undefined, b: SqlValue | undefined): boolean => (a ?? null) === (b ?? null);
/** 「剛剛有人改過」：條件不成立時，讓整批都不做（json 看不懂 changed 這個字就會出錯，資料庫會整批退回）。 */
const guard = (sql: string, ...args: SqlValue[]): Stmt => st(`SELECT json(CASE WHEN EXISTS (${sql}) THEN '1' ELSE 'changed' END)`, ...args);

export class Work {
  readonly c: Ctx;
  readonly what: What;
  readonly who: Who;
  readonly batch: string;
  private checks: Stmt[] = [];
  private roster: Stmt[] = [];
  private derived: Stmt[] = [];
  private vault: Stmt[] = [];
  private logs: Logged[] = [];
  private touched = new Map<string, Set<string>>();
  private last: Stmt[] = [];

  /** batch：同一個動作要分兩次存時，第二次接著用同一個批號，按復原才會一起退。 */
  constructor(c: Ctx, what: What, who: Who, batch = newUuid(c.now.getTime())) {
    this.c = c;
    this.what = what;
    this.who = who;
    this.batch = batch;
  }
  /** 改一筆已經有的資料。now＝手上那一份，改完會跟著變，後面的步驟才看得到新的值。 */
  set(member: string | null, tbl: string, key: Row, now: Row, patch: Row): boolean {
    const cols = keys(patch).filter((k) => !same(now[k], patch[k]));
    if (!cols.length) return false;
    // 沒有先讀出舊的值，復原時會把那一欄寫成空的：寫程式時就要擋下來
    const missing = cols.find((k) => now[k] === undefined);
    if (missing) throw new Error(`改 ${tbl}.${missing} 以前沒有先讀舊的值`);
    const pick = (r: Row): Row => Object.fromEntries(cols.map((k) => [k, r[k] ?? null]));
    const w = where(key);
    this.roster.push(st(`UPDATE ${tbl} SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE ${w.sql}`, ...cols.map((k) => patch[k] ?? null), ...w.args));
    this.log(member, tbl, key, pick(now), pick(patch));
    Object.assign(now, pick(patch));
    return true;
  }
  /** 好幾筆同樣的改法一句做完（紀錄還是一筆一筆留，才能一筆一筆復原）。list＝每一筆現在的樣子；who＝那一筆算誰的。 */
  setAll<T extends object>(tbl: string, key: string, list: readonly T[], patch: Row, who: (x: T) => string | null): number {
    const cols = keys(patch);
    const hit = (list as readonly (T & Row)[]).filter((x) => cols.some((k) => !same(x[k], patch[k])));
    if (!hit.length) return 0;
    this.roster.push(st(`UPDATE ${tbl} SET ${cols.map((k) => `${k} = ?`).join(", ")} WHERE ${key} IN (SELECT value FROM json_each(?))`, ...cols.map((k) => patch[k] ?? null), JSON.stringify(hit.map((x) => x[key]))));
    for (const x of hit) this.log(who(x), tbl, { [key]: x[key]! }, Object.fromEntries(cols.map((k) => [k, x[k] ?? null])), patch);
    return hit.length;
  }
  /** 新增一筆（key 和 more 合起來是完整的一筆）。 */
  add(member: string | null, tbl: string, key: Row, more: Row = {}): void {
    const all = { ...key, ...more };
    this.roster.push(st(`INSERT OR REPLACE INTO ${tbl} (${keys(all).join(", ")}) VALUES (${keys(all).map(() => "?").join(", ")})`, ...Object.values(all)));
    this.log(member, tbl, key, null, all);
  }
  /** 刪掉一筆；now 要是完整的一筆，復原時照著放回去。 */
  drop(member: string | null, tbl: string, key: Row, now: Row): void {
    const w = where(key);
    this.roster.push(st(`DELETE FROM ${tbl} WHERE ${w.sql}`, ...w.args));
    this.log(member, tbl, key, now, null);
  }
  /** 有就改、沒有就新增、給 null 就刪掉。 */
  put(member: string | null, tbl: string, key: Row, now: Row | null | undefined, next: Row | null): void {
    if (now && next) this.set(member, tbl, key, now, next);
    else if (next) this.add(member, tbl, key, next);
    else if (now) this.drop(member, tbl, key, now);
  }
  private log(member: string | null, tbl: string, key: Row, before: Row | null, after: Row | null): void {
    this.logs.push({ m: member, t: tbl, k: JSON.stringify(key), o: before && JSON.stringify(before), n: after && JSON.stringify(after) });
  }
  /** 只記「做了什麼」，沒有可以退回的資料。 */
  note(member: string | null, detail: Record<string, unknown> = {}): void {
    this.logs.push({ m: member, t: "", k: "{}", o: null, n: JSON.stringify(detail) });
  }
  /** 算得出來的資料（搜尋拆字、公開代碼…）：不留紀錄，復原時重算。排在資料改好以後。 */
  derive(...list: Stmt[]): void {
    this.derived.push(...list);
  }
  /** 要跟著一起成功的其他寫入。 */
  also(...list: Stmt[]): void {
    this.roster.push(...list);
  }
  alsoVault(...list: Stmt[]): void {
    this.vault.push(...list);
  }
  /** 一定要還是這個樣子才可以做；不是的話整批都不做，請他重新打開。 */
  must(sql: string, ...args: SqlValue[]): void {
    this.checks.push(guard(sql, ...args));
  }
  /** 電話、生日、聯絡信箱。 */
  secret(member: string, key: string, before: string | null, after: string | null): boolean {
    if (before === after) return false;
    const { c, who } = this;
    this.vault.push(
      after === null
        ? st("DELETE FROM private_values WHERE member_id = ? AND key = ?", member, key)
        : st("INSERT INTO private_values (member_id, key, value, updated_at, app) VALUES (?, ?, ?, ?, ?) ON CONFLICT (member_id, key) DO UPDATE SET value = excluded.value, updated_at = excluded.updated_at, app = excluded.app", member, key, after, c.at, who.app),
      st("INSERT INTO private_changes (batch, member_id, key, old, new, by_id, at) VALUES (?, ?, ?, ?, ?, ?, ?)", this.batch, member, key, before, after, who.by, c.at),
    );
    return true;
  }
  /** 這個人的名片變了：版本加一，告訴每一款 App。fields＝改了哪幾欄（舊接法要列出來）。 */
  touch(member: string, ...fields: string[]): void {
    const set = this.touched.get(member) ?? new Set<string>();
    for (const f of fields) set.add(f);
    this.touched.set(member, set);
  }
  /** 其他事件（role、unit、off、on…），排在資料寫好以後。 */
  tellApps(kind: string, member: string | null, other: string | null = null): void {
    this.last.push(event(this.c, kind, member, other));
  }
  /**
   * 發通知（行動大學每分鐘來拿，和它自己的通知放在一起）。same＝同一件事的代號，發過就不再發。
   * 晚十秒才讓 App 拿走：五秒內按了復原，通知就不會出去。
   */
  tell(member: string, type: string, n: Tell, sameThing: string | null = null): void {
    if (member === this.who.by || this.who.again || this.who.quiet) return;
    this.c.news.add("soon");
    this.last.push(
      st("INSERT OR IGNORE INTO notices (member_id, type, payload_json, same, batch, at) VALUES (?, ?, ?, ?, ?, ?)", member, type, JSON.stringify(n), sameThing, this.batch, this.c.at),
      event(this.c, "notice", member),
    );
  }
  /** 這件事處理好了：App 把大家手上還沒看的那一則（同一個 group）標成看過，不用再看。 */
  settled(group: string): void {
    this.c.news.add("soon");
    this.last.push(st("INSERT INTO notices (member_id, type, payload_json, batch, at) VALUES ('', 'done', ?, ?, ?)", JSON.stringify({ group }), this.batch, this.c.at));
  }
  /** 把另一份排好的接在後面，一起寫（一次改很多位：每一位先各排各的，不行的那一位才拿得掉）。 */
  join(x: Work): void {
    this.checks.push(...x.checks);
    this.roster.push(...x.roster);
    this.derived.push(...x.derived);
    this.vault.push(...x.vault);
    this.logs.push(...x.logs);
    this.last.push(...x.last);
    for (const [member, fields] of x.touched) this.touch(member, ...fields);
  }
  /** 合併帳號要自己安排兩個資料庫怎麼寫，把目前排好的拿走。 */
  get parts(): { work: Stmt[]; derived: Stmt[]; logs: Logged[]; last: Stmt[] } {
    return { work: this.roster, derived: this.derived, logs: this.logs, last: this.last };
  }
  get changed(): boolean {
    return this.logs.length + this.vault.length + this.roster.length > 0;
  }
  get members(): string[] {
    return [...this.touched.keys()];
  }
  /** 換中心：總編輯自動收回（杜杜龍 2026-12-28）。記在同一批，改中心那一下按復原會一起回來。 */
  private async takeBackChief(): Promise<void> {
    const moved = this.logs.flatMap((x) => {
      if (x.t !== "persons" || !x.n) return [];
      const to = JSON.parse(x.n) as Row;
      return to.unit === undefined || same(to.unit, (JSON.parse(x.o ?? "{}") as Row).unit) ? [] : [{ id: (JSON.parse(x.k) as { id: string }).id, unit: to.unit }];
    });
    if (!moved.length) return;
    const held = await rows<{ member_id: string; unit: string; at: string; by_id: string | null }>(this.c.roster, "SELECT member_id, unit, at, by_id FROM roles WHERE role = 'chief' AND member_id IN (SELECT value FROM json_each(?))", JSON.stringify(moved.map((x) => x.id)));
    for (const r of held) {
      if (moved.some((x) => x.id === r.member_id && same(x.unit, r.unit))) continue;
      this.drop(r.member_id, "roles", { member_id: r.member_id, role: "chief", unit: r.unit }, { at: r.at, by_id: r.by_id, member_id: r.member_id, role: "chief", unit: r.unit });
      this.touch(r.member_id);
      this.tellApps("role", r.member_id);
    }
  }
  /** 全部一起寫。沒有任何改變就不寫。回批號（畫面的「復原」用）和改到哪些人（App 清掉手上的名片）。 */
  async save(): Promise<{ batch: string | null; members: string[] }> {
    if (!this.changed) return { batch: null, members: [] };
    await this.takeBackChief();
    const { c, who } = this;
    // 保險箱會先寫好，名冊那一批就不能再說「不行」：有保險箱的資料時，先單獨檢查一次
    const early = this.checks.length > 0 && this.vault.length > 0;
    const roster: Stmt[] = [...(early ? [] : this.checks), ...this.roster, ...this.derived];
    if (this.logs.length)
      roster.push(
        st(
          `INSERT INTO changes (batch, what, member_id, tbl, row_json, old_json, new_json, by_id, app, at)
           SELECT ?, ?, json_extract(x.value, '$.m'), json_extract(x.value, '$.t'), json_extract(x.value, '$.k'), json_extract(x.value, '$.o'), json_extract(x.value, '$.n'), ?, ?, ? FROM json_each(?) x ORDER BY x.key`,
          this.batch, this.what, who.by, who.app, c.at, JSON.stringify(this.logs),
        ),
      );
    const alike = new Map<string, string[]>();
    for (const [m, fields] of this.touched) alike.set([...fields].join(","), [...(alike.get([...fields].join(",")) ?? []), m]);
    for (const [fields, members] of alike) roster.push(...cardsChanged(c, members, fields ? fields.split(",") : [], who.app));
    roster.push(...this.last);
    try {
      if (early) await batch(c.roster, this.checks);
      await both(c, this.what, this.vault, roster);
    } catch (e) {
      if (/malformed JSON/i.test((e as Error).message)) return fail(409, "changed", "剛剛有人改過這筆資料，請重新打開再試一次");
      throw e;
    }
    // 紀錄留在保險箱的（電話、生日）也用同一個批號退；本人十分鐘內按得到
    if (who.by && canUndo(this.what)) c.did.undo = { id: `id.batch:${this.batch}`, label: doneLabel(this.what) };
    return { batch: this.batch, members: this.members };
  }
}

/** 名片變了要做的事：版本加一、寫事件、舊接法的 App 排一筆通知（登記要看這幾欄的才排）。同樣幾欄的可以一次給好幾個人。 */
export function cardsChanged(c: Ctx, members: readonly string[], fields: string[], app: string | null): Stmt[] {
  const ids = JSON.stringify(members);
  const list: Stmt[] = [st("UPDATE persons SET ver = ver + 1, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))", c.at, ids), eventsFor(c, "card", members, fields.join(",") || null)];
  if (fields.length) list.push(...hookWork(c, ids, fields, app));
  return list;
}
/** 舊接法的通知（繳作業在用）：只排給「這個人用過、開著通知、登記要看這幾欄」的 App。一分鐘內還沒送出去的會合成一筆。 */
function hookWork(c: Ctx, ids: string, fields: string[], app: string | null): Stmt[] {
  const want = JSON.stringify(fields);
  const due = new Date(c.now.getTime() + 60_000).toISOString();
  const waiting = "type = 'member.profile_changed' AND state = 'waiting' AND tries = 0";
  return [
    st(
      `UPDATE hooks SET fields_json = (SELECT json_group_array(value) FROM (SELECT value FROM json_each(hooks.fields_json) UNION SELECT f.value FROM json_each(?) f WHERE f.value IN (SELECT v.value FROM apps a, json_each(a.fields_json) v WHERE a.id = hooks.app)))
       WHERE member_id IN (SELECT value FROM json_each(?)) AND ${waiting}`,
      want, ids,
    ),
    st(
      `INSERT INTO hooks (id, app, member_id, type, fields_json, state, next_at, created_at)
       SELECT 'evt_' || lower(hex(randomblob(16))), x.id, x.member_id, 'member.profile_changed', x.mine, 'waiting', ?, ? FROM (
         SELECT a.id, m.member_id, (SELECT json_group_array(f.value) FROM json_each(?) f WHERE f.value IN (SELECT value FROM json_each(a.fields_json))) AS mine
         FROM json_each(?) w JOIN app_members m ON m.member_id = w.value JOIN apps a ON a.id = m.app WHERE a.hook_on = 1 AND a.state <> 'off' AND a.id <> ?) x
       WHERE x.mine <> '[]' AND NOT EXISTS (SELECT 1 FROM hooks h WHERE h.member_id = x.member_id AND h.app = x.id AND h.${waiting.replaceAll(" AND ", " AND h.")})`,
      due, c.at, want, ids, app ?? "",
    ),
  ];
}

/** 資料庫自己算的欄位：放回去的時候不能寫。 */
const COMPUTED: Record<string, string[]> = { persons: ["kind", "display"] };
/** 有自己的復原做法、或沒辦法復原的動作（登入已經收掉、資料已經刪掉）。 */
const NO_UNDO = /^(login\.|member\.new|key\.|claim\.|me\.(gone|export|notice)|person\.(off|on|gone|signout|founder)$|merge|split|undo|move|app\.(key|drop))/;
export const canUndo = (what: string): boolean => !NO_UNDO.test(what);
export type Undone = { what: string; back: number; kept: number; members: string[] };
type Old = { id: number; what: string; member_id: string | null; tbl: string; row_json: string; old_json: string | null; new_json: string | null; undone_at: string | null; by_id: string | null; at: string };

/** 這一批改了什麼。 */
export const batchRows = (c: Ctx, id: string): Promise<Old[]> => rows<Old>(c.roster, "SELECT id, what, member_id, tbl, row_json, old_json, new_json, undone_at, by_id, at FROM changes WHERE batch = ? ORDER BY id DESC", id);

/** 一次退幾筆：很多位一起改的那一種分好幾段退，每一段都記下退到哪裡，中途斷了再按一次會接著退。 */
const PART = 300;
/**
 * 整批退回去：只退「現在的值還是那一批改的」，後來又有人改過的留著。
 * 回退了幾筆、留著幾筆、動到哪些人；算得出來的資料（拆字、代碼）由呼叫的人重算。
 * member＝只退這一位的（批次修改）。
 */
export async function undo(c: Ctx, id: string, who: Who, member: string | null = null): Promise<Undone> {
  const list = (await batchRows(c, id)).filter((x) => !member || x.member_id === member);
  const first = list[0] ?? fail(404, "not_found", "找不到這一次的改變");
  const left = list.filter((x) => !x.undone_at);
  if (!left.length) return fail(409, "undone", "這一次已經復原過了");
  if (!canUndo(first.what)) return fail(409, "no_undo", "這個動作不能復原");
  let n = 0;
  for (let i = 0; i < left.length; i += PART) {
    const part = left.slice(i, i + PART);
    const work = backAll(part.filter((x) => x.tbl));
    const done = await batch(c.roster, [
      ...work,
      st("UPDATE changes SET undone_at = ?, undone_by = ? WHERE id IN (SELECT value FROM json_each(?))", c.at, who.by, JSON.stringify(part.map((x) => x.id))),
      ...(i + PART < left.length ? [] : [unsaid(id, member), st("INSERT INTO changes (batch, what, member_id, tbl, new_json, by_id, app, at) VALUES (?, 'undo', ?, '', ?, ?, ?, ?)", newUuid(c.now.getTime()), first.member_id, JSON.stringify({ batch: id, what: first.what }), who.by, who.app, c.at)]),
    ]);
    n += done.slice(0, work.length).reduce((sum, r) => sum + (r.meta.changes ?? 0), 0);
  }
  const secrets = member ? [] : await undoSecrets(c, id);
  // 上次退到一半的那幾位也算在裡面：他們的名片還沒換新
  const members = [...new Set([...list.map((x) => x.member_id), ...secrets].filter((x): x is string => !!x))];
  return { what: first.what, back: n + secrets.length, kept: Math.max(0, left.filter((x) => x.tbl).length - n), members };
}
/** 還沒送出去的通知收回來（只退一位的，只收他那幾則）。 */
const unsaid = (id: string, member: string | null): Stmt =>
  member ? st("DELETE FROM notices WHERE batch = ? AND read_at IS NULL AND (member_id = ? OR payload_json = ?)", id, member, JSON.stringify({ group: `review:${member}` })) : st("DELETE FROM notices WHERE batch = ? AND read_at IS NULL", id);
type Step = { tbl: string; row_json: string; old_json: string | null; new_json: string | null };
const parse = (j: string | null): Row | null => (j ? (JSON.parse(j) as Row) : null);
/** 一筆退回去：現在的值還是那一次改的才退。 */
function back(x: Step): Stmt {
  const [key, before, after] = [parse(x.row_json)!, parse(x.old_json), parse(x.new_json)];
  const w = where(key);
  if (!after) {
    const all = Object.fromEntries(Object.entries({ ...before, ...key }).filter(([k]) => !COMPUTED[x.tbl]?.includes(k)));
    return st(`INSERT OR IGNORE INTO ${x.tbl} (${keys(all).join(", ")}) VALUES (${keys(all).map(() => "?").join(", ")})`, ...Object.values(all));
  }
  const still = keys(after).filter((k) => !(k in key));
  const cond = [w.sql, ...still.map((k) => `${k} IS ?`)].join(" AND ");
  const args = [...w.args, ...still.map((k) => after[k] ?? null)];
  if (!before) return st(`DELETE FROM ${x.tbl} WHERE ${cond}`, ...args);
  return st(`UPDATE ${x.tbl} SET ${keys(before).map((k) => `${k} = ?`).join(", ")} WHERE ${cond}`, ...Object.values(before), ...args);
}
/** 好幾筆一起退。同一張表、同樣改法的（例如一個中心一百多人一起改）合成一句。 */
export function backAll(list: Step[]): Stmt[] {
  const out: Stmt[] = [];
  const groups = new Map<string, { x: Step; col: string; ids: SqlValue[] }>();
  for (const x of list) {
    const key = parse(x.row_json)!;
    const cols = keys(key);
    if (cols.length !== 1 || !x.old_json || !x.new_json) {
      out.push(back(x));
      continue;
    }
    const alike = JSON.stringify([x.tbl, cols[0], x.old_json, x.new_json]);
    const g = groups.get(alike) ?? { x, col: cols[0]!, ids: [] };
    if (!g.ids.length) groups.set(alike, g);
    g.ids.push(key[cols[0]!]!);
  }
  for (const { x, col, ids } of groups.values()) {
    if (ids.length === 1) {
      out.push(back({ ...x, row_json: JSON.stringify({ [col]: ids[0]! }) }));
      continue;
    }
    const [before, after] = [parse(x.old_json)!, parse(x.new_json)!];
    out.push(st(`UPDATE ${x.tbl} SET ${keys(before).map((k) => `${k} = ?`).join(", ")} WHERE ${col} IN (SELECT value FROM json_each(?)) AND ${keys(after).map((k) => `${k} IS ?`).join(" AND ")}`, ...Object.values(before), JSON.stringify(ids), ...Object.values(after)));
  }
  return out;
}
async function undoSecrets(c: Ctx, id: string): Promise<string[]> {
  const list = await rows<{ member_id: string; key: string; old: string | null; new: string | null }>(c.vault, "SELECT member_id, key, old, new FROM private_changes WHERE batch = ? AND undone_at IS NULL ORDER BY id DESC", id);
  if (!list.length) return [];
  await batch(c.vault, [
    ...list.flatMap((x) =>
      x.old === null
        ? [st("DELETE FROM private_values WHERE member_id = ? AND key = ? AND value IS ?", x.member_id, x.key, x.new)]
        : x.new === null
          ? [st("INSERT OR IGNORE INTO private_values (member_id, key, value, updated_at) VALUES (?, ?, ?, ?)", x.member_id, x.key, x.old, c.at)]
          : [st("UPDATE private_values SET value = ?, updated_at = ? WHERE member_id = ? AND key = ? AND value IS ?", x.old, c.at, x.member_id, x.key, x.new)],
    ),
    st("UPDATE private_changes SET undone_at = ? WHERE batch = ?", c.at, id),
  ]);
  return list.map((x) => x.member_id);
}
/** 這個人最近一天自己做過幾次這件事（例如改會員編號一天最多三次）。 */
export async function timesToday(c: Ctx, member: string, what: What): Promise<number> {
  const since = new Date(c.now.getTime() - 86_400_000).toISOString();
  return (await row<{ n: number }>(c.roster, "SELECT COUNT(DISTINCT batch) AS n FROM changes WHERE member_id = ? AND what = ? AND by_id = ? AND at > ? AND undone_at IS NULL", member, what, member, since))?.n ?? 0;
}
