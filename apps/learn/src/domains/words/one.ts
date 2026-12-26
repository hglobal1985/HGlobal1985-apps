/** 某一支影片的標籤：看、加、拿掉、請 AI 重新讀。人動過就鎖住，AI 不再改。 */
import { cleanWord, type LessonWords, tagName, type WordBasis } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, type Stmt, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { AiFailed, AiStopped } from "../ai/gate.ts";
import { courseTags } from "../catalog/access.ts";
import type { Lesson } from "../catalog/types.ts";
import { readOne } from "./read.ts";

type Row = { word: string; src: "ai" | "me"; pos: number; quote: string; sec: number | null };
type State = { basis: WordBasis; locked: number; tries: number };
type Had = { rows: Row[]; state: State | null };

async function lessonAt(c: Ctx): Promise<Lesson> {
  const l = (await c.catalog()).lessons.get(c.params.id ?? "");
  return l?.play ? l : notFound("這支影片");
}
async function hadOf(c: Ctx, play: string): Promise<Had & { shown: LessonWords["words"] }> {
  const [list, state] = await many<[Row & { main: string; off: number }, State]>(
    c.db,
    st(c.db, "SELECT p.word, p.src, p.pos, p.quote, p.sec, COALESCE(w.into_word, p.word) main, COALESCE(m.state, w.state, 'new') = 'off' off FROM play_words p LEFT JOIN words w ON w.word = p.word LEFT JOIN words m ON m.word = w.into_word WHERE p.play_id = ? ORDER BY p.src DESC, p.pos", play),
    st(c.db, "SELECT basis, locked, tries FROM play_word_state WHERE play_id = ?", play),
  );
  const shown = new Map<string, LessonWords["words"][number]>();
  for (const r of list) if (!r.off && !shown.has(r.main)) shown.set(r.main, { word: r.main, src: r.src, quote: r.quote, sec: r.sec });
  return { rows: list.map(({ word, src, pos, quote, sec }) => ({ word, src, pos, quote, sec })), state: state[0] ?? null, shown: [...shown.values()] };
}
export async function lessonWords(c: Ctx): Promise<LessonWords> {
  const l = await lessonAt(c);
  const [cat, had] = await Promise.all([c.catalog(), hadOf(c, l.play)]);
  const own = [...courseTags(l.course), ...(l.block ? [...l.block.brands.map((b) => `brand:${b.id}`), ...l.block.cats.map((x) => `cat:${x}`)] : [])];
  const label = (k: string): string => (k.startsWith("brand:") ? (cat.brands.get(tagName(k))?.name ?? "") : k.startsWith("series:") ? (cat.series.get(tagName(k))?.title ?? "") : tagName(k));
  return {
    id: l.id, title: l.title, course: { title: l.course.title, path: l.course.path }, used: new Set((cat.plays.get(l.play) ?? [l]).map((x) => x.course.id)).size,
    tags: [...new Set(own)].map((key) => ({ key, label: label(key) })).filter((t) => t.label),
    words: had.shown, basis: had.state?.basis ?? "", locked: !!had.state?.locked,
  };
}

const lockIt = (c: Ctx, play: string, on: boolean): Stmt => st(c.db, "INSERT INTO play_word_state (play_id, locked, at) VALUES (?1, ?2, ?3) ON CONFLICT(play_id) DO UPDATE SET locked = ?2", play, on ? 1 : 0, c.now);
export async function editLessonWords(c: Ctx): Promise<LessonWords & { undo: UndoInfo }> {
  const l = await lessonAt(c);
  const b = await c.body<{ add?: string; drop?: string; locked?: boolean }>();
  const had = await hadOf(c, l.play);
  const todo: Stmt[] = [];
  let say = "";
  if (b.add !== undefined) {
    const w = cleanWord(b.add);
    if (!w) return fail(400, "bad_word", "關鍵字要 2～12 個字，不能只有數字或符號");
    say = `加上「${w}」`;
    todo.push(
      st(c.db, "INSERT INTO play_words (play_id, word, src, pos, at) VALUES (?, ?, 'me', 0, ?) ON CONFLICT(play_id, word) DO UPDATE SET src = 'me'", l.play, w, c.now),
      // 自己打的＝確定要用。
      st(c.db, "INSERT INTO words (word, state, at) VALUES (?, 'on', ?) ON CONFLICT(word) DO UPDATE SET state = 'on'", w, c.now),
      lockIt(c, l.play, true),
    );
  } else if (b.drop !== undefined) {
    const w = cleanWord(b.drop);
    say = `拿掉「${w}」`;
    todo.push(st(c.db, "DELETE FROM play_words WHERE play_id = ?1 AND (word = ?2 OR word IN (SELECT word FROM words WHERE into_word = ?2))", l.play, w), lockIt(c, l.play, true));
  } else if (typeof b.locked === "boolean") {
    say = b.locked ? "不再讓 AI 改" : "讓 AI 可以改";
    todo.push(lockIt(c, l.play, b.locked));
  } else return fail(400, "bad_input", "沒有要改的東西");
  const back = undoable(c, "words.play", say, { play: l.play, rows: had.rows, state: had.state });
  await write(c.db, [...todo, back.stmt, audit(c, "word.play", "lesson", l.id, say), bump(c.db, "catalog")]);
  c.fresh = true;
  return { ...(await lessonWords(c)), undo: back.undo };
}
export async function undoPlayWords(c: Ctx, d: { play: string } & Had): Promise<void> {
  await write(c.db, [
    st(c.db, "DELETE FROM play_words WHERE play_id = ?", d.play),
    st(c.db, "INSERT INTO play_words (play_id, word, src, pos, quote, sec, at) SELECT ?, value ->> '$.word', value ->> '$.src', value ->> '$.pos', value ->> '$.quote', value ->> '$.sec', ? FROM json_each(?)", d.play, c.now, JSON.stringify(d.rows)),
    d.state ? st(c.db, "UPDATE play_word_state SET basis = ?, locked = ?, tries = ? WHERE play_id = ?", d.state.basis, d.state.locked, d.state.tries, d.play) : st(c.db, "DELETE FROM play_word_state WHERE play_id = ?", d.play),
    bump(c.db, "catalog"),
  ]);
}
/** 一次幫很多支影片加上、拿掉關鍵字（後台「內容」勾很多個）；和一支一支改一樣，改過的 AI 不再動。 */
export async function editManyWords(c: Ctx, plays: readonly string[], add: readonly string[], drop: readonly string[]): Promise<UndoInfo> {
  const [list, on, off] = [plays, add, drop].map((x) => JSON.stringify(x));
  const [had, states] = await many<[Row & { play_id: string }, State & { play_id: string }]>(
    c.db,
    st(c.db, "SELECT play_id, word, src, pos, quote, sec FROM play_words WHERE play_id IN (SELECT value FROM json_each(?))", list),
    st(c.db, "SELECT play_id, basis, locked, tries FROM play_word_state WHERE play_id IN (SELECT value FROM json_each(?))", list),
  );
  const say = [add.length ? `加上「${add.join("、")}」` : "", drop.length ? `拿掉「${drop.join("、")}」` : ""].filter(Boolean).join("，");
  const back = undoable(c, "words.plays", say, { plays, rows: had, states });
  await write(c.db, [
    st(c.db, "INSERT INTO play_words (play_id, word, src, pos, at) SELECT p.value, w.value, 'me', 0, ?3 FROM json_each(?1) p, json_each(?2) w WHERE true ON CONFLICT(play_id, word) DO UPDATE SET src = 'me'", list, on, c.now),
    st(c.db, "INSERT INTO words (word, state, at) SELECT value, 'on', ?2 FROM json_each(?1) WHERE true ON CONFLICT(word) DO UPDATE SET state = 'on'", on, c.now),
    st(c.db, "DELETE FROM play_words WHERE play_id IN (SELECT value FROM json_each(?1)) AND word IN (SELECT value FROM json_each(?2) UNION SELECT word FROM words WHERE into_word IN (SELECT value FROM json_each(?2)))", list, off),
    st(c.db, "INSERT INTO play_word_state (play_id, locked, at) SELECT value, 1, ?2 FROM json_each(?1) WHERE true ON CONFLICT(play_id) DO UPDATE SET locked = 1", list, c.now),
    back.stmt, audit(c, "word.play", "lesson", "", `${plays.length} 支影片：${say}`), bump(c.db, "catalog"),
  ]);
  return back.undo;
}
export async function undoManyWords(c: Ctx, d: { plays: string[]; rows: (Row & { play_id: string })[]; states: (State & { play_id: string })[] }): Promise<void> {
  const list = JSON.stringify(d.plays);
  await write(c.db, [
    st(c.db, "DELETE FROM play_words WHERE play_id IN (SELECT value FROM json_each(?))", list),
    st(c.db, "INSERT INTO play_words (play_id, word, src, pos, quote, sec, at) SELECT value ->> '$.play_id', value ->> '$.word', value ->> '$.src', value ->> '$.pos', value ->> '$.quote', value ->> '$.sec', ? FROM json_each(?)", c.now, JSON.stringify(d.rows)),
    st(c.db, "DELETE FROM play_word_state WHERE play_id IN (SELECT value FROM json_each(?))", list),
    st(c.db, "INSERT INTO play_word_state (play_id, basis, locked, tries, at) SELECT value ->> '$.play_id', value ->> '$.basis', value ->> '$.locked', value ->> '$.tries', ? FROM json_each(?)", c.now, JSON.stringify(d.states)),
    bump(c.db, "catalog"),
  ]);
}
/** 重新讀一次：解開鎖、現在就問 AI（有逐字稿看逐字稿，沒有就看標題）。人加的詞留著。 */
export async function rereadLesson(c: Ctx): Promise<LessonWords & { undo: UndoInfo }> {
  const l = await lessonAt(c);
  const had = await hadOf(c, l.play);
  const back = undoable(c, "words.play", "重新讀過了", { play: l.play, rows: had.rows, state: had.state });
  await write(c.db, [lockIt(c, l.play, false), back.stmt]);
  try {
    await readOne(c, l.play, l);
  } catch (e) {
    await write(c.db, [lockIt(c, l.play, !!had.state?.locked)]);
    if (e instanceof AiStopped || e instanceof AiFailed) return fail(503, "ai", e.message);
    throw e;
  }
  await write(c.db, [bump(c.db, "catalog"), audit(c, "word.read", "lesson", l.id, "請 AI 重新讀關鍵字")]);
  c.fresh = true;
  return { ...(await lessonWords(c)), undo: back.undo };
}
