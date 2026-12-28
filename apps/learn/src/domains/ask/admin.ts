/** 後台「問 AI」：今天問了幾題、等你處理的，和問答庫（看、改、固定、重新回答、刪除）。設定走 /admin/settings/ask。 */
import { ANSWER_MAX, type AskHome, type BankFilter, type BankItem, askRoom, norm, twDay } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { inserts, likeText, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { restOf } from "../ai/ask.ts";
import type { Lesson } from "../catalog/index.ts";
import { lessonPath } from "../social/talk.ts";
import { allOf, nameFor, rosterId } from "../people/who.ts";
import { readySet } from "../speech/store.ts";
import { type BankRow, isFilter, isFresh, saidOf, spread } from "./bank.ts";
import { answerOf } from "./run.ts";
import { type How, allIn, allSaid, canRead, howOf, inRoom, onePerPlay } from "./target.ts";

/** 問的是誰、哪一堂，和現在總共讀哪幾筆（不看是誰在問）。整個下架、刪掉了就是 null。 */
type Now = { name: string; path: string; lessons: Lesson[] };
async function nowOf(c: Ctx, x: Pick<BankRow, "kind" | "target_id">, how: How): Promise<Now | null> {
  const [cat, ready] = await Promise.all([c.catalog(), readySet(c)]);
  if (x.kind === "person") {
    const who = allOf(cat, x.target_id);
    if (!who[0]) return null;
    const card = await c.roster.card(rosterId(who[0])).catch(() => null);
    return { name: nameFor(card, who[0]), path: askRoom(who[0].id, true), lessons: onePerPlay(allSaid(ready, who, how)) };
  }
  if (x.kind === "course") {
    const course = cat.courses.get(x.target_id);
    return course ? { name: course.title, path: course.path, lessons: inRoom(allIn(ready, course, how)) } : null;
  }
  const l = (cat.plays.get(x.target_id) ?? [])[0];
  return l ? { name: l.title, path: lessonPath(l), lessons: !how.skip.has(l.play) && (await canRead(c, ready, l)) ? [l] : [] } : null;
}
/** 一批問答 → 給後台看的樣子，順便算哪幾題「講師有新內容」。 */
async function itemsOf(c: Ctx, list: readonly BankRow[]): Promise<BankItem[]> {
  const [how, { typo }] = await Promise.all([howOf(c), c.settings("ask")]);
  const seen = new Map<string, Promise<{ now: Now | null; said: string }>>();
  const at = (x: BankRow) => {
    const key = `${x.kind}/${x.target_id}`;
    const had = seen.get(key);
    if (had) return had;
    const got = nowOf(c, x, how).then(async (now) => ({ now, said: now ? await saidOf(c, now.lessons, typo) : "" }));
    seen.set(key, got);
    return got;
  };
  return Promise.all(list.map(async (x): Promise<BankItem> => {
    const { now, said } = await at(x);
    return {
      id: x.id, kind: x.kind as BankItem["kind"], name: now?.name ?? "（已經拿掉了）", path: now?.path ?? "", question: x.question, answer: x.answer, add: x.add_text, hits: x.hits, good: x.good, bad: x.bad,
      // 依權限分開存的，每個人讀到的不一樣，這裡算不出來：下一個人問的時候自己會看。
      pinned: !!x.pinned, fresh: !x.scope && !isFresh({ pinned: 0, said: x.said }, { kind: x.kind, target: x.target_id, scope: "", said }), none: x.none === 1, apart: !!x.scope, at: x.updated_at,
    };
  }));
}
/** 固定的答案，講師後來又有新內容的：一定要人看過才換，所以列出來。 */
const stale = async (c: Ctx): Promise<BankItem[]> =>
  (await itemsOf(c, await rows<BankRow>(c.db, "SELECT * FROM ask_bank INDEXED BY ask_bank_pinned WHERE pinned = 1 ORDER BY updated_at DESC LIMIT 300"))).filter((x) => x.fresh);

/** GET /admin/ask/home */
export async function askHome(c: Ctx): Promise<AskHome> {
  const day = new Date(`${twDay(c.ms)}T00:00:00+08:00`).toISOString();
  const [rest, n, bad, none, fresh] = await Promise.all([
    restOf(c, "ask"),
    row<{ all: number; free: number; ai: number }>(c.db, "SELECT COUNT(*) AS \"all\", COALESCE(SUM(how IN ('hit', 'mine', 'old', 'fixed', 'gift')), 0) AS free, COALESCE(SUM(how IN ('ai', 'new', 'gift', '')), 0) AS ai FROM asks INDEXED BY asks_at WHERE at >= ? AND state = 'done'", day),
    row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM ask_bank INDEXED BY ask_bank_bad WHERE bad > 0"),
    row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM ask_bank INDEXED BY ask_bank_none WHERE none = 1"),
    stale(c),
  ]);
  return { rest, today: { all: n?.all ?? 0, free: n?.free ?? 0, ai: n?.ai ?? 0 }, todo: { fresh: fresh.length, bad: bad?.n ?? 0, none: none?.n ?? 0 } };
}

const PAGE = 30;
const LIST: Record<Exclude<BankFilter, "fresh">, string> = {
  hot: "SELECT * FROM ask_bank INDEXED BY ask_bank_top ORDER BY hits DESC",
  bad: "SELECT * FROM ask_bank INDEXED BY ask_bank_bad WHERE bad > 0 ORDER BY bad DESC",
  none: "SELECT * FROM ask_bank INDEXED BY ask_bank_none WHERE none = 1 ORDER BY updated_at DESC",
};
/** GET /admin/ask/bank?f=&q=&from= ：q 找問題、講師、課名。 */
export async function bankList(c: Ctx): Promise<{ items: BankItem[]; next: number | null }> {
  const f = c.q("f");
  const by: BankFilter = isFilter(f) ? f : "hot";
  const from = Math.max(0, Math.min(5000, Math.trunc(Number(c.q("from")) || 0)));
  const q = (c.q("q") ?? "").trim().slice(0, 40);
  if (by === "fresh") {
    const all = (await stale(c)).filter((x) => norm(`${x.name} ${x.question}`).includes(norm(q)));
    return { items: all.slice(from, from + PAGE), next: all.length > from + PAGE ? from + PAGE : null };
  }
  const got = q ? await search(c, q, by, from) : await rows<BankRow>(c.db, `${LIST[by]} LIMIT ${PAGE + 1} OFFSET ?`, from);
  return { items: await itemsOf(c, got.slice(0, PAGE)), next: got.length > PAGE ? from + PAGE : null };
}
async function search(c: Ctx, q: string, by: Exclude<BankFilter, "fresh">, from: number): Promise<BankRow[]> {
  const cat = await c.catalog();
  const has = (x: string): boolean => norm(x).includes(norm(q));
  const ids = [...[...cat.people.values()].filter((p) => has(p.name)).map((p) => p.id), ...cat.list.filter((x) => has(x.title)).map((x) => x.id)].slice(0, 500);
  const only = by === "bad" ? " AND bad > 0" : by === "none" ? " AND none = 1" : "";
  return rows<BankRow>(c.db, `SELECT * FROM ask_bank WHERE (question LIKE ?1 ESCAPE '\\' OR target_id IN (SELECT value FROM json_each(?2)))${only} ORDER BY hits DESC LIMIT ${PAGE + 1} OFFSET ?3`, `%${likeText(q)}%`, JSON.stringify(ids), from);
}

const one = async (c: Ctx): Promise<BankRow> => (await row<BankRow>(c.db, "SELECT * FROM ask_bank WHERE id = ?", c.params["id"]!)) ?? notFound("這一題");
type Done = { item: BankItem | null; undo?: UndoInfo; say?: string };
const say = (x: BankRow): string => x.question.slice(0, 60);
/** PUT /admin/ask/bank/:id {answer?, add?, pin?, seen?}：自己改過的答案就固定住，講師有新內容也不會自動換掉。 */
export async function editBank(c: Ctx): Promise<Done> {
  const was = await one(c);
  const b = await c.body<{ answer?: unknown; pin?: unknown; seen?: unknown }>();
  const now = { ...was, edit_id: c.me.id, updated_at: c.now };
  let label = "";
  if (typeof b.answer === "string" && b.answer.trim() !== was.answer) {
    now.answer = b.answer.trim();
    if (now.answer.length < 2) return fail(400, "empty", "請寫下答案");
    if (now.answer.length > ANSWER_MAX) return fail(400, "long", `答案最多 ${ANSWER_MAX} 個字`);
    Object.assign(now, { pinned: 1, none: now.none ? 2 : 0, bad: 0 });
    label = "答案改好了，已經固定";
  }
  if (typeof b.pin === "boolean" && Number(b.pin) !== now.pinned) {
    now.pinned = Number(b.pin);
    label ||= b.pin ? "已經固定" : "不固定了";
  }
  // 看過了，沒問題：講師有新內容、沒幫助、沒講到這三種都不再提醒。
  if (b.seen === true) {
    const [x] = await itemsOf(c, [was]);
    if (x!.fresh) now.said = await freshSaid(c, was);
    Object.assign(now, { bad: 0, none: now.none ? 2 : 0 });
    label ||= "好，不再提醒";
  }
  if (!label) return { item: (await itemsOf(c, [was]))[0]! };
  const back = undoable(c, "ask.bank", label, was);
  await write(c.db, [put(c, now), spread(c, now.id, now), audit(c, "ask.edit", "ai", was.id, say(was)), back.stmt]);
  return { item: (await itemsOf(c, [now]))[0]!, undo: back.undo };
}
async function freshSaid(c: Ctx, x: BankRow): Promise<string> {
  const [how, { typo }] = await Promise.all([howOf(c), c.settings("ask")]);
  return saidOf(c, (await nowOf(c, x, how))?.lessons ?? [], typo);
}
const put = (c: Ctx, x: BankRow) => inserts(c.db, "ask_bank", Object.keys(x), [Object.values(x)], "OR REPLACE")[0];
/** POST /admin/ask/bank/:id/again：請 AI 再回答一次。依權限分開存的，留給下一個問的人重新回答。 */
export async function bankAgain(c: Ctx): Promise<Done> {
  const was = await one(c);
  const at = was.scope ? null : await nowOf(c, was, await howOf(c));
  if (!was.scope && !at?.lessons.length) return fail(409, "no_text", "現在沒有可以讀的內容，沒辦法重新回答");
  let now: BankRow = { ...was, said: "", pinned: 0, edit_id: c.me.id, updated_at: c.now };
  if (at) {
    const rest = await restOf(c, "ask");
    if (rest) return fail(429, "ai_rest", rest);
    const { none, ...x } = await answerOf(c, { kind: was.kind as BankItem["kind"], name: at.name, lessons: at.lessons }, was.question);
    now = { ...now, ...x, none: Number(none), said: await freshSaid(c, was), good: 0, bad: 0 };
  }
  const label = at ? "重新回答好了" : "下一位問的時候，會重新回答";
  const back = undoable(c, "ask.bank", label, was);
  await write(c.db, [put(c, now), at && spread(c, now.id, now), audit(c, "ask.again", "ai", was.id, say(was)), back.stmt]);
  return { item: (await itemsOf(c, [now]))[0]!, undo: back.undo };
}
/** DELETE /admin/ask/bank/:id：刪掉以後，問過的人自己還看得到，大家問過的就不列了；下一位問會重新回答。 */
export async function dropBank(c: Ctx): Promise<Done> {
  const was = await one(c);
  const back = undoable(c, "ask.bank", "這一題刪掉了", was);
  await write(c.db, [st(c.db, "DELETE FROM ask_bank WHERE id = ?", was.id), audit(c, "ask.drop", "ai", was.id, say(was)), back.stmt]);
  return { item: null, undo: back.undo };
}
/** 復原：整筆放回去，問過的人看到的也換回來。 */
export async function undoBank(c: Ctx, was: BankRow): Promise<void> {
  await write(c.db, [put(c, was), spread(c, was.id, was)]);
}
