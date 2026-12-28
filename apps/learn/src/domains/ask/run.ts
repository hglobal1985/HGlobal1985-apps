/**
 * 問一題：先扣次數，讀完內容再回答，核對出處，存下來；一樣的問題有人問過就用問答庫（bank.ts），不問 AI。沒有成功就把次數還給他。
 * 手機切到別的 App 會斷線，回答還是會做完，回來就看得到。
 */
import { ASK_BACK, ASK_MAX, type AskRules, type Asked, SOON, guardWord, isSuper, sameAsk, uniq, withHour } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import type { Job, JobOut } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { traditional } from "../../kernel/trad.ts";
import { undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { CLAUDE_REST, REST, ask, restOf } from "../ai/ask.ts";
import { AiStopped } from "../ai/gate.ts";
import { giveBack, keyOf, leftOf, takeUse } from "../ai/uses.ts";
import type { Attach, Lesson } from "../catalog/index.ts";
import { docsOf } from "../previews/view.ts";
import { linesOfMany } from "../speech/store.ts";
import { commit } from "../studio/bulk.ts";
import { type BankRow, type Slot, findBank, isFresh, keepBank, reuses, slotOf, stillFine, usedBank } from "./bank.ts";
import { CUT, type Row, STUCK_MS, rowsOf, userOf } from "./board.ts";
import { type Reading, evidence, fit, guess, linesToPassages, pagesToPassages, readMarks } from "./read.ts";
import { suggested } from "./starts.ts";
import { type Target, papers, targetOf } from "./target.ts";
import { ANSWER_TOKENS, type Turn, askPrompt, guarded, guide, takeMore, tidy } from "./write.ts";

/** 誰在什麼時候講的：AI 才分得清楚是誰的故事。 */
function noteOf(l: Lesson, me: string): string {
  const names = uniq(l.people.filter((p) => p.role === "speaker").map((p) => p.person.name));
  const others = me ? names.filter((n) => n !== me) : [];
  const who = me ? (others.length ? `和${others.join("、")}一起分享` : `${me}分享`) : names.length > 1 ? `${names.join("、")}一起分享` : names[0] ? `${names[0]}分享` : "";
  return [l.on ?? l.course.starts ?? "", who].filter(Boolean).join("，");
}
/** 把可以讀的每一筆都讀出來、編好號碼。只問一支影片時，連附的簡報也一起讀（papers＝讀哪幾份）。 */
export async function readAll(b: Base, lessons: readonly Lesson[], o: { papers?: (l: Lesson) => Attach[]; me?: string } = {}): Promise<Reading> {
  const [said, docs] = await Promise.all([linesOfMany(b, lessons), o.papers ? Promise.all(lessons.map((l) => docsOf(b, o.papers!(l)))) : []]);
  const passages: Reading["passages"] = [];
  lessons.forEach((l, i) => {
    passages.push(...linesToPassages(l.id, said[i]!, passages.length + 1));
    for (const d of docs[i] ?? []) passages.push(...pagesToPassages(l.id, d.file, d.pages, passages.length + 1));
  });
  return { talks: lessons.map((l) => ({ id: l.id, title: l.title, note: noteOf(l, o.me ?? "") })), passages };
}

/** 前面聊過的那一題，和它用到的教材。 */
type Past = Turn & { uses: string[] };
/** 讀、問、核對。純粹回一份結果，不碰資料庫裡的那一題。 */
export async function answerOf(b: Base, t: Pick<Target, "kind" | "name" | "lessons">, question: string, before: readonly Past[] = []): Promise<Pick<Row, "answer" | "cites_json" | "uses_json" | "more"> & { none: boolean }> {
  const reading = await readAll(b, t.lessons, { papers: t.kind === "lesson" ? papers : undefined, me: t.kind === "person" ? t.name : "" });
  if (!reading.passages.length) throw new Error("逐字稿讀不到內容");
  const { askChars } = await b.settings("ai");
  const some = fit(reading.passages, [question, ...before.map((x) => x.question)].join("\n"), askChars);
  const raw = await ask(b, { job: "ask", system: guide(t.kind, t.name), prompt: askPrompt(t.name, evidence(reading, some), before, question), maxTokens: ANSWER_TOKENS });
  // 這個模型有時候會寫出簡體字。
  const { text, more } = takeMore(tidy((await traditional())(raw)));
  const got = readMarks(guarded(text), reading.passages);
  const answer = got.text.trim();
  if (answer.length < 5) throw new Error("AI 回答是空的");
  const cites = got.cites.length || got.none ? got.cites : guess(answer, reading.passages);
  // 這一題用到哪幾筆（接著問的，前面那幾題用到的也算）：其中有一筆下架了、改成私密連結，這一題就跟著收起來。
  const uses = uniq([...(got.uses.length ? got.uses : t.lessons.map((l) => l.id)), ...before.flatMap((x) => x.uses)]);
  return { answer, cites_json: JSON.stringify(cites), uses_json: JSON.stringify(uses), more, none: got.none };
}

/** POST /ask/:kind/:id {question, follows?, again?}：again＝重問沒成功的那一題。先看問答庫有沒有，沒有才問 AI。 */
export async function askNow(c: Ctx): Promise<Asked> {
  const [t, rules] = await Promise.all([targetOf(c), c.settings("ask")]);
  const body = await c.body<{ question?: unknown; follows?: unknown; again?: unknown }>();
  const question = String(body.question ?? "").replace(/\s+/g, " ").trim();
  if (question.length < 2) return fail(400, "empty", "請先寫下想問的問題");
  if (question.length > ASK_MAX) return fail(400, "long", `問題最多 ${ASK_MAX} 個字`);
  if (!rules.on) return fail(503, "paused", rules.offWhy);
  if (t.off) return fail(403, "off", "他沒有開放大家問");
  if (t.lock) return fail(403, "locked", t.lock);
  if (!t.lessons.length) return fail(409, "no_text", SOON);
  const user = userOf(c);
  const key = keyOf(user);
  if (!c.viewer && !c.guest) return fail(401, "login", "登入以後就可以問");
  const slot = await slotOf(c, t, rules);
  const [[left], talked, rest] = await Promise.all([leftOf(c, user, [t.use]), typeof body.follows === "string" ? turns(c, t, key, body.follows) : [], restOf(c, "ask")]);
  const row: Row = { id: newId("ask"), kind: t.kind, target_id: t.id, member_id: key, follows: talked.length ? String(body.follows) : null, question, state: "work", answer: "", cites_json: "[]", uses_json: "[]", more: "", why: "", at: c.now, done_at: null, bank_id: null, how: "ai" };
  const again = st(c.db, "DELETE FROM asks WHERE id = ? AND member_id = ? AND state = 'failed'", String(body.again ?? ""), key);
  const show = async (r: Row): Promise<Asked> => {
    const [now] = await leftOf(c, user, [t.use]);
    return { row: (await rowsOf(c, t, [r], now!))[0]!, left: now! };
  };
  /** 不用問 AI 的：直接存好、給他看。 */
  const now = async (x: Partial<Row>): Promise<Asked> => {
    const r: Row = { ...row, state: "done", done_at: c.now, ...x };
    await write(c.db, [again, insert(c, r)]);
    return show(r);
  };
  const may = left!.unsure || left!.max === null || left!.max > 0; // 他的獎銜可以問：敏感話題、存好的答案才給
  if (may && guardWord(rules, question)) return now({ how: "fixed", answer: rules.fixed });

  // 有存好的就用：不問 AI。
  const had = may && reuses(rules, t.kind) ? await findBank(c, slot, question, talked.length > 0) : null;
  const saved = (x: BankRow): Partial<Row> => ({ follows: null, bank_id: x.id, answer: x.answer, cites_json: x.cites_json, uses_json: x.uses_json, more: x.more });
  if (had && isFresh(had, slot)) {
    const mine = had.first_id === key && !rules.chargeHit;
    if (rules.chargeHit) await takeUse(c, user, t.use, 1, withHour(rules.says.done, rules.hour));
    await usedBank(c, had, key, rules.gift);
    return now({ ...saved(had), how: rules.chargeHit ? "paid" : mine ? "mine" : "hit" });
  }
  const spent = left!.left !== null && left!.left < 1 && !left!.unsure && rules.chargeNew;
  if (had && rules.spentOk && (rest || spent) && stillFine(had, t)) {
    await usedBank(c, had, key, rules.gift);
    return now({ ...saved(had), how: "old" });
  }
  if (rest) return fail(429, "ai_rest", rest);

  // 建議的問題自己就說得清楚：聊到一半按的也當成新的一題，回答才能存起來給大家用。
  const alone = !talked.length || (await suggested(c, t)).has(sameAsk(question));
  const before = alone ? [] : talked;
  const r: Row = { ...row, follows: alone ? null : row.follows, how: !had ? "ai" : rules.chargeNew ? "new" : "gift" };
  // 同一個人一次問一題：連按兩下、開兩個分頁都只會有一題。
  const [, put] = await write(c.db, [again, insert(c, r, new Date(c.ms - STUCK_MS).toISOString())]);
  if (!put) return fail(409, "busy", "上一題還在回答，請等一下再問");
  let back: () => Promise<unknown> = async () => undefined;
  try {
    if (r.how !== "gift") back = await takeUse(c, user, t.use, 1, withHour(rules.says.done, rules.hour));
  } catch (e) {
    await run(c.db, "DELETE FROM asks WHERE id = ?", r.id);
    throw e;
  }
  const work = finish(c, t, r, before, back, { slot: alone && reuses(rules, t.kind) ? slot : null, rules });
  c.after(work, "問 AI");
  return show(await work);
}
/** busy＝這個時間以後還有一題在回答的話就不放。 */
const insert = (c: Ctx, r: Row, busy = "9"): Stmt =>
  st(
    c.db,
    `INSERT INTO asks (id, kind, target_id, member_id, follows, question, state, answer, cites_json, uses_json, more, at, done_at, bank_id, how) SELECT ?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12, ?13, ?14, ?15
     WHERE NOT EXISTS (SELECT 1 FROM asks WHERE member_id = ?4 AND at > ?16 AND state = 'work')`,
    r.id, r.kind, r.target_id, r.member_id, r.follows, r.question, r.state, r.answer, r.cites_json, r.uses_json, r.more, r.at, r.done_at, r.bank_id, r.how, busy,
  );
type Keep = { /** 存進問答庫的哪一格；null＝不存（接著聊的、後台關掉）。 */ slot: Slot | null; rules: AskRules };
async function finish(b: Base, t: Target, r: Row, before: readonly Past[], back: () => Promise<unknown>, { slot, rules }: Keep): Promise<Row> {
  let out: Row;
  try {
    const { none, ...said } = await answerOf(b, t, r.question, before);
    out = { ...r, state: "done", ...said, done_at: new Date().toISOString() };
    // 存不進問答庫不可以讓他拿不到回答。
    if (slot) out.bank_id = (await keepBank(b, slot, r.question, { ...said, none }, r.member_id, rules.miss).catch((e: unknown) => logError(b, "ask bank", e).then(() => ""))) || null;
  } catch (e) {
    if (!(e instanceof AiStopped)) await logError(b, "ask", e, { kind: t.kind, id: t.id });
    out = { ...r, state: "failed", why: !(e instanceof AiStopped) ? rules.says.failed : e.reason === "mode" ? CLAUDE_REST : REST, done_at: new Date().toISOString() };
  }
  // 太久沒有結果時排程已經收掉、次數也還了：不可以再還第二次。
  const got = await run(b.db, "UPDATE asks SET state = ?, answer = ?, cites_json = ?, uses_json = ?, more = ?, why = ?, done_at = ?, bank_id = ? WHERE id = ? AND state = 'work'", out.state, out.answer, out.cites_json, out.uses_json, out.more, out.why, out.done_at, out.bank_id, r.id);
  if (got && out.state === "failed") await back();
  return out;
}
/** 前面聊過的幾題（只能接著自己的問）。 */
async function turns(c: Ctx, t: Target, key: string, from: string): Promise<Past[]> {
  const out: Past[] = [];
  let id: string | null = from;
  while (id && out.length < ASK_BACK) {
    const r: Row | null = await row<Row>(c.db, "SELECT * FROM asks WHERE id = ? AND member_id = ? AND kind = ? AND state = 'done'", id, key, t.kind);
    if (!r || !t.ids.includes(r.target_id)) break;
    out.unshift({ question: r.question, answer: r.answer, uses: parse<string[]>(r.uses_json, []) });
    id = r.follows;
  }
  return out;
}

/** DELETE /ask/:id：自己問的、本人、超級管理員可以刪；五秒內可以復原。 */
export async function dropAsk(c: Ctx): Promise<{ undo: { id: string; label: string } }> {
  const r = (await row<Row>(c.db, "SELECT * FROM asks WHERE id = ?", c.params["id"]!)) ?? notFound("這一題");
  if (r.member_id !== c.me.id && !isSuper(c.me) && !(r.kind === "person" && (await targetOf(c, "person", r.target_id)).own)) return fail(403, "forbidden", "只能刪自己問的");
  const back = undoable(c, "ask.drop", "這一題刪掉了", r);
  await write(c.db, [back.stmt, st(c.db, "DELETE FROM asks WHERE id = ?", r.id)]);
  return { undo: back.undo };
}
export async function undoDrop(c: Ctx, r: Row): Promise<void> {
  await run(
    c.db, "INSERT OR IGNORE INTO asks (id, kind, target_id, member_id, follows, question, state, answer, cites_json, uses_json, more, why, at, done_at, bank_id, how) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)",
    r.id, r.kind, r.target_id, r.member_id, r.follows, r.question, r.state, r.answer, r.cites_json, r.uses_json, r.more, r.why, r.at, r.done_at, r.bank_id ?? null, r.how ?? "",
  );
}
/** PUT /ask/person/:id/off {off}：講師本人不想被問，自己關掉；關掉以後誰都不能問，自己問過的在聊天裡照樣看得到。 */
export async function setOff(c: Ctx): Promise<{ off: boolean }> {
  const t = await targetOf(c, "person");
  if (!t.own) return fail(403, "forbidden", "只有本人可以關掉");
  const { off } = await c.body<{ off?: unknown }>();
  await commit(c, [st(c.db, "UPDATE people SET ask_off = ?, updated_at = ? WHERE id IN (SELECT value FROM json_each(?))", Number(off === true), c.now, JSON.stringify(t.ids)), bump(c.db, "catalog")]);
  return { off: off === true };
}

/** 每十分鐘看一次：回答到一半中斷的收尾、把次數還給他；沒成功的留三天就好。 */
export async function sweepAsks(j: Job): Promise<JobOut> {
  const old = await rows<Row>(j.db, "SELECT * FROM asks WHERE state <> 'done' AND at < ? AND state = 'work' LIMIT 50", new Date(j.ms - STUCK_MS).toISOString());
  let n = 0;
  for (const r of old) {
    if (!(await run(j.db, "UPDATE asks SET state = 'failed', why = ?, done_at = ? WHERE id = ? AND state = 'work'", CUT, j.now, r.id))) continue;
    if (r.how !== "gift") await giveBack(j, r.member_id, r.kind === "person" ? "askPerson" : "askCourse", r.at);
    n++;
  }
  await run(j.db, "DELETE FROM asks WHERE state <> 'done' AND state = 'failed' AND at < ?", new Date(j.ms - 3 * 86_400_000).toISOString());
  if (n) return { note: `收尾 ${n} 題` };
}
