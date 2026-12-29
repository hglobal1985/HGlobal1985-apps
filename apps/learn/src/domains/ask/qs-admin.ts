/** 後台「問 AI › AI 出題」：每一位講師有哪些題目，找、改、加、刪，請 AI 再出幾題。開關和最少幾題走 /admin/settings/ask。 */
import { ASK_Q, type AskQ, type AskQHome, type AskQPerson, askRoom, askRules, guardWord } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { inserts, likeText, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { claudeOn } from "../ai/claude.ts";
import { AiStopped } from "../ai/gate.ts";
import { allOf, nameFor, rosterId } from "../people/who.ts";
import { groupOf, keyOf, type QRow, qsOf, qWord } from "./qs.ts";
import { costOf, isLack, makeOne, TRIES, units } from "./starts.ts";

const restOf = async (c: Ctx): Promise<string> => ((await claudeOn(c)) ? "" : "現在沒有用 Claude，暫時不能出題");
/** GET /admin/ask/qs */
export async function qsHome(c: Ctx): Promise<AskQHome> {
  const least = askRules({ ...(await c.settings("ask")), ...(c.q("least") ? { least: Number(c.q("least")) } : {}) }).least;
  const word = (c.q("q") ?? "").trim().slice(0, 40);
  const [all, rest, hits] = await Promise.all([
    units(c, least), restOf(c),
    word ? rows<Pick<QRow, "id" | "q" | "person_id">>(c.db, "SELECT id, q, person_id FROM ask_qs WHERE off = 0 AND q LIKE ? ESCAPE '\\' ORDER BY at DESC LIMIT 60", `%${likeText(word)}%`) : [],
  ]);
  const cards = await c.roster.cards([...new Set(all.map((x) => rosterId(x.who)))]);
  const by = new Map<string, AskQHome["people"][number]>();
  for (const x of all) {
    const card = cards.get(rosterId(x.who));
    const p = by.get(x.person) ?? { id: x.who.id, name: nameFor(card, x.who), avatar: card?.avatar ?? null, talks: 0, qs: 0, lack: 0 };
    by.set(x.person, { ...p, talks: p.talks + 1, qs: p.qs + x.n, lack: p.lack + Number(isLack(x, least)) });
  }
  const lack = all.filter((x) => isLack(x, least));
  return {
    people: [...by.values()].sort((a, b) => b.lack - a.lack || b.talks - a.talks), rest,
    usd: lack.reduce((n, x) => n + costOf(x.lesson), 0) / 1e6,
    lack: { talks: lack.length, qs: lack.reduce((n, x) => n + least - x.n, 0), done: all.filter((x) => x.n < least && x.tries >= TRIES).length },
    all: { talks: all.length, qs: all.reduce((n, x) => n + x.n, 0) },
    ...(word ? { found: hits.map((x) => ({ id: x.id, q: x.q, person: x.person_id, name: by.get(x.person_id)?.name ?? "" })) } : {}),
  };
}
const shown = (x: QRow): AskQ => ({ id: x.id, q: x.q, play: x.play, ai: !!x.ai && !x.edit_id, own: !x.ai, at: x.at });
/** GET /admin/ask/qs/person/:id */
export async function qsPerson(c: Ctx): Promise<AskQPerson> {
  const cat = await c.catalog();
  const who = allOf(cat, c.params["id"]!);
  const p = who[0] ?? notFound("這一位");
  const [card, items, all, { least }] = await Promise.all([c.roster.card(rosterId(p)).catch(() => null), qsOf(c, who.map((x) => x.id)), units(c), c.settings("ask")]);
  const key = keyOf(who.map((x) => x.id));
  const mine = all.filter((x) => x.person === key);
  const has = new Set(mine.map((x) => x.lesson.play));
  // 有題目、可是課下架了或不給 AI 讀的：會員看不到，後台還是列出來。
  const gone = [...new Set(items.map((x) => x.play))].filter((x) => x && !has.has(x));
  return {
    id: p.id, name: nameFor(card, p), path: askRoom(p.id), items: items.map(shown),
    talks: [
      ...mine.map((x) => ({ ...groupOf(x.lesson), qs: x.n, state: x.n >= least ? ("ok" as const) : isLack(x, least) ? ("wait" as const) : ("short" as const) })),
      ...gone.map((play) => {
        const l = cat.plays.get(play)?.[0];
        return { ...(l ? groupOf(l) : { id: play, title: "（已經拿掉的課）", sub: "" }), qs: items.filter((x) => x.play === play).length, state: "gone" as const };
      }),
    ],
  };
}
/** 檢查一題；一樣的不收。同一題刪過的可以加回來（回那一列）。 */
async function checkQ(c: Ctx, raw: unknown, ids: readonly string[], not = ""): Promise<{ q: string; word: string; old: QRow | null }> {
  const q = (typeof raw === "string" ? raw : "").replace(/\s+/g, " ").trim();
  if (q.length < ASK_Q[0]) return fail(400, "short", `題目至少 ${ASK_Q[0]} 個字`);
  if (q.length > ASK_Q[1]) return fail(400, "long", `題目最多 ${ASK_Q[1]} 個字`);
  const bad = guardWord(await c.settings("ask"), q);
  if (bad) return fail(400, "guard", `「${bad}」是敏感話題，會員問了只會拿到固定的回覆，請換一種問法`);
  const word = qWord(q);
  const old = await row<QRow>(c.db, "SELECT * FROM ask_qs INDEXED BY ask_qs_word WHERE person_id IN (SELECT value FROM json_each(?1)) AND word = ?2 AND id <> ?3 ORDER BY off", JSON.stringify(ids), word, not);
  if (old && !old.off) return fail(409, "same", "已經有一樣的題目了");
  return { q, word, old };
}
const put = (c: Ctx, x: QRow) => inserts(c.db, "ask_qs", Object.keys(x), [Object.values(x)], "OR REPLACE")[0];
type Done = { undo?: UndoInfo; n?: number };
type Back = { was: QRow | null; id: string; /** 為了改成這個題目而拿掉的那一列（以前刪過的同一題）。 */ old?: QRow | null };
async function talkOk(c: Ctx, play: unknown, ids: readonly string[]): Promise<string> {
  if (!play) return "";
  const cat = await c.catalog();
  const l = typeof play === "string" ? (cat.plays.get(play) ?? []).find((x) => x.people.some((y) => ids.includes(y.person.id))) : null;
  return l ? l.play : fail(400, "talk", "這一堂不是他講的，請重新選");
}
const saveQ = async (c: Ctx, now: QRow, label: string, back: Back): Promise<Done> => {
  const undo = undoable(c, "ask.q", label, back);
  await write(c.db, [back.old && st(c.db, "DELETE FROM ask_qs WHERE id = ?", back.old.id), put(c, now), audit(c, "ask.q", "ai", now.id, `${label}：${now.q}`.slice(0, 80)), undo.stmt]);
  return { undo: undo.undo };
};
/** POST /admin/ask/qs/person/:id {q, play?}：自己加一題，馬上看得到。 */
export async function addQ(c: Ctx): Promise<Done> {
  const ids = allOf(await c.catalog(), c.params["id"]!).map((x) => x.id);
  if (!ids.length) return notFound("這一位");
  const b = await c.body<{ q?: unknown; play?: unknown }>();
  const { q, word, old } = await checkQ(c, b.q, ids);
  const play = await talkOk(c, b.play, ids);
  const now: QRow = { id: newId("aq"), person_id: keyOf(ids), play, q, word, ai: 0, edit_id: c.me.id, off: 0, size: 0, at: c.now };
  return saveQ(c, now, "加好了", { was: null, id: now.id, old });
}
const one = async (c: Ctx): Promise<QRow> => (await row<QRow>(c.db, "SELECT * FROM ask_qs WHERE id = ? AND off = 0", c.params["id"]!)) ?? notFound("這一題");
const idsOf = async (c: Ctx, x: QRow): Promise<string[]> => [...new Set([x.person_id, ...allOf(await c.catalog(), x.person_id).map((p) => p.id)])];
/** PUT /admin/ask/qs/:id {q?, play?} */
export async function editQ(c: Ctx): Promise<Done> {
  const was = await one(c);
  const ids = await idsOf(c, was);
  const b = await c.body<{ q?: unknown; play?: unknown }>();
  const { q, word, old } = b.q === undefined ? { ...was, old: null } : await checkQ(c, b.q, ids, was.id);
  const play = b.play === undefined || b.play === was.play ? was.play : await talkOk(c, b.play, ids);
  if (q === was.q && play === was.play) return {};
  return saveQ(c, { ...was, q, word, play, edit_id: c.me.id }, "改好了", { was, id: was.id, old });
}
/** DELETE /admin/ask/qs/:id：會員馬上看不到；留一列記號，AI 才不會又出一樣的。 */
export async function dropQ(c: Ctx): Promise<Done> {
  const was = await one(c);
  return saveQ(c, { ...was, off: 1, edit_id: c.me.id }, "刪掉了", { was, id: was.id });
}
/** 復原：放回原本的樣子；新加的拿掉。 */
export async function undoQ(c: Ctx, { was, id, old }: Back): Promise<void> {
  await write(c.db, [st(c.db, "DELETE FROM ask_qs WHERE id = ?", id), was && put(c, was), old && put(c, old)]);
}
/** 按一次最多多出幾題。 */
const MORE = 5;
/** POST /admin/ask/qs/make {person, play}：請 AI 替這一堂再出幾題。他自己按的，所以總開關沒開也可以。 */
export async function makeQ(c: Ctx): Promise<Done> {
  const b = await c.body<{ person?: unknown; play?: unknown }>();
  const x = (await units(c)).find((u) => u.ids.includes(String(b.person)) && u.lesson.play === b.play) ?? fail(409, "no_text", "這一堂現在沒有可以讀的內容");
  const rest = await restOf(c);
  if (rest) return fail(429, "ai_rest", rest);
  const { least } = await c.settings("ask");
  let n = 0;
  try {
    n = await makeOne(c, x, Math.max(MORE, least - x.n));
  } catch (e) {
    return fail(502, "ai", e instanceof AiStopped ? e.message : "AI 這次沒有出成功，請再按一次");
  }
  if (!n) return fail(409, "no_more", "這一堂講到的都出過了，可以自己加");
  await write(c.db, [audit(c, "ask.make", "ai", x.person, `${x.lesson.title.slice(0, 40)}：${n} 題`)]);
  return { n };
}
