/**
 * 專有名詞的詞庫：全站一份（只有總部能改），會員自己的另外一份（只用在他自己上傳的檔案）。
 * 只在顯示、搜尋時換字，存著的逐字稿不動：加一個詞，以前轉好的全部跟著變。
 */
import { SPEECH_WORD, type SpeechTerm, type SpeechWord, type SpeechWordSaved, uniq } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { type Fixer, cleanWordInput, makeFixer, parseWordLines } from "./words.ts";

type Row = { id: string; owner_id: string; term: string; kind: SpeechWord["kind"]; wrongs_json: string; hint: number; note: string; by_id: string; created_at: string; updated_at: string };
const toWord = (r: Row): SpeechWord => ({ id: r.id, term: r.term, kind: r.kind, wrongs: parse<string[]>(r.wrongs_json, []), hint: r.hint === 1, note: r.note, at: r.updated_at });
const all = (b: Base, owner: string): Promise<Row[]> => rows<Row>(b.db, "SELECT * FROM glossary WHERE owner_id = ? ORDER BY updated_at DESC, term LIMIT ?", owner, owner ? SPEECH_WORD.mine : SPEECH_WORD.all);

/** 全站的詞；改過詞庫就換新，平常不花資料庫。 */
export const siteWords = async (b: Base): Promise<SpeechWord[]> => b.snapshot("speech-words", ["speech"], async () => (await all(b, "")).map(toWord));
export const myWords = async (b: Base, owner: string): Promise<SpeechWord[]> => (await all(b, owner)).map(toWord);

const fixers = new WeakMap<object, Fixer>();
/** 換成正確寫法。owner＝這份逐字稿是誰的檔案：他自己的詞排前面。 */
export async function fixerFor(b: Base, owner = ""): Promise<Fixer> {
  const [site, mine] = await Promise.all([siteWords(b), owner ? myWords(b, owner) : []]);
  if (mine.length) return makeFixer([...mine, ...site]);
  let f = fixers.get(site);
  if (!f) fixers.set(site, (f = makeFixer(site)));
  return f;
}

const put = (b: Base, r: Row): Stmt =>
  st(b.db, "INSERT OR REPLACE INTO glossary (id, owner_id, term, kind, wrongs_json, hint, note, by_id, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", r.id, r.owner_id, r.term, r.kind, r.wrongs_json, r.hint, r.note, r.by_id, r.created_at, r.updated_at);
/** 全站的詞改了，每個人看到的逐字稿、字幕都要跟著換。 */
const changed = (b: Base, owner: string): Stmt | null => (owner ? null : bump(b.db, "speech"));

/** 加一個詞，或改一個（id）。正確寫法已經有了＝把錯字併進去，不會多一條一樣的。 */
export async function saveWord(c: Ctx, owner: string, id: string | null): Promise<SpeechWordSaved> {
  const w = cleanWordInput(await c.body());
  if ([...w.term].length < 2) return fail(400, "short", "正確寫法至少要兩個字");
  const bad = w.wrongs.find((x) => [...x].length < 2);
  if (bad) return fail(400, "short", `「${bad}」只有一個字，會把別的句子也改掉，請寫長一點`);
  const [old, same, n] = await Promise.all([
    id ? row<Row>(c.db, "SELECT * FROM glossary WHERE id = ? AND owner_id = ?", id, owner) : null,
    row<Row>(c.db, "SELECT * FROM glossary WHERE owner_id = ? AND term = ?", owner, w.term),
    row<{ n: number }>(c.db, "SELECT COUNT(*) AS n FROM glossary WHERE owner_id = ?", owner),
  ]);
  if (id && !old) return notFound("這個詞");
  if (id && same && same.id !== id) return fail(409, "same", `「${w.term}」已經有了，請直接改那一條`);
  const max = owner ? SPEECH_WORD.mine : SPEECH_WORD.all;
  if (!id && !same && (n?.n ?? 0) >= max) return fail(400, "full", `最多 ${max} 個詞，請先刪掉一些用不到的`);
  const into = old ?? same;
  const wrongs = (old ? w.wrongs : uniq([...parse<string[]>(same?.wrongs_json ?? null, []), ...w.wrongs])).slice(0, SPEECH_WORD.wrongs);
  const next: Row = {
    id: into?.id ?? newId("w"), owner_id: owner, term: w.term, kind: w.kind, wrongs_json: JSON.stringify(wrongs), hint: w.hint ? 1 : 0, note: w.note || (old ? "" : (same?.note ?? "")),
    by_id: c.me.id, created_at: into?.created_at ?? c.now, updated_at: c.now,
  };
  const { stmt, undo } = undoable(c, "speech.word", into ? `已改好「${w.term}」` : `已加進「${w.term}」`, { owner, back: into ? [into] : [], drop: into ? [] : [next.id] });
  await write(c.db, [put(c, next), stmt, owner ? null : audit(c, into ? "glossary.edit" : "glossary.add", "glossary", next.id, `${w.term}：${wrongs.join("、")}`), changed(c, owner)]);
  c.fresh = true;
  return { word: toWord(next), undo };
}
export async function dropWord(c: Ctx, owner: string): Promise<{ undo: UndoInfo }> {
  const r = await row<Row>(c.db, "SELECT * FROM glossary WHERE id = ? AND owner_id = ?", c.params["word"], owner);
  if (!r) return notFound("這個詞");
  const { stmt, undo } = undoable(c, "speech.word", `已刪除「${r.term}」`, { owner, back: [r], drop: [] });
  await write(c.db, [st(c.db, "DELETE FROM glossary WHERE id = ?", r.id), stmt, owner ? null : audit(c, "glossary.remove", "glossary", r.id, r.term), changed(c, owner)]);
  return { undo };
}
export async function undoWord(c: Ctx, d: { owner: string; back: Row[]; drop: string[] }): Promise<void> {
  await write(c.db, [...d.drop.map((id) => st(c.db, "DELETE FROM glossary WHERE id = ?", id)), ...d.back.map((r) => put(c, r)), changed(c, d.owner)]);
}
/** 整批貼上：一行一個「正確寫法=錯字1、錯字2」。已經有的把錯字併進去。 */
export async function pasteWords(c: Ctx): Promise<{ added: number; changed: number; skipped: string[]; undo: UndoInfo }> {
  const b = await c.body<{ text?: unknown; kind?: unknown; hint?: unknown }>();
  const list = parseWordLines(typeof b.text === "string" ? b.text : "");
  if (!list.length) return fail(400, "empty", "沒有讀到任何詞，請一行寫一個，例如「紐崔萊=紐吹來、牛催來」");
  const skipped = list.filter((x) => [...x.term].length < 2).map((x) => x.term);
  const good = list.filter((x) => [...x.term].length >= 2);
  const had = new Map((await all(c, "")).map((r) => [r.term, r]));
  if (had.size + good.filter((x) => !had.has(x.term)).length > SPEECH_WORD.all) return fail(400, "full", `最多 ${SPEECH_WORD.all} 個詞`);
  const next = good.map((x): Row => {
    const old = had.get(x.term);
    const w = cleanWordInput({ term: x.term, kind: old?.kind ?? b.kind, wrongs: uniq([...parse<string[]>(old?.wrongs_json ?? null, []), ...x.wrongs]).filter((y) => [...y].length >= 2), hint: old ? old.hint === 1 : b.hint === true, note: old?.note ?? "" });
    return { id: old?.id ?? newId("w"), owner_id: "", term: w.term, kind: w.kind, wrongs_json: JSON.stringify(w.wrongs), hint: w.hint ? 1 : 0, note: w.note, by_id: c.me.id, created_at: old?.created_at ?? c.now, updated_at: c.now };
  });
  const back = good.flatMap((x) => had.get(x.term) ?? []);
  const { stmt, undo } = undoable(c, "speech.word", `已放進 ${next.length} 個詞`, { owner: "", back, drop: next.filter((r) => !had.has(r.term)).map((r) => r.id) });
  await write(c.db, [...next.map((r) => put(c, r)), stmt, audit(c, "glossary.paste", "glossary", "", `${next.length} 個詞`), changed(c, "")]);
  return { added: next.length - back.length, changed: back.length, skipped, undo };
}
/** 貼一段文字，看詞庫會改成什麼樣子。 */
export async function tryWords(c: Ctx): Promise<{ after: string; hits: number }> {
  const text = String((await c.body<{ text?: unknown }>()).text ?? "").slice(0, 3000);
  const after = (await fixerFor(c))(text);
  let hits = 0;
  for (const w of await siteWords(c)) for (const x of w.wrongs) hits += text.toLowerCase().split(x.toLowerCase()).length - 1;
  return { after, hits: after === text ? 0 : hits };
}

/** 自動加的詞的備註；復原時認得出來。 */
const AUTO = "改錯字時自動加的";
/**
 * 改錯字時找到的詞放進詞庫：正確寫法已經有就只多一個錯字，不動它原本的分類和備註。
 * 錯字剛好是別人的正確寫法就不收，免得把對的改成錯的。回真的加進去的。
 */
export async function learnTerms(b: Base, owner: string, terms: readonly SpeechTerm[], by: string): Promise<SpeechTerm[]> {
  if (!terms.length) return [];
  const had = await all(b, owner);
  const right = new Set([...had, ...(owner ? await all(b, "") : [])].map((r) => r.term.toLowerCase()));
  const byTerm = new Map(had.map((r) => [r.term, { ...r }]));
  const added: SpeechTerm[] = [];
  for (const t of terms) {
    if (right.has(t.wrong.toLowerCase())) continue;
    const old = byTerm.get(t.right);
    const wrongs = parse<string[]>(old?.wrongs_json ?? null, []);
    if (wrongs.some((x) => x.toLowerCase() === t.wrong.toLowerCase()) || wrongs.length >= SPEECH_WORD.wrongs || (!old && byTerm.size >= (owner ? SPEECH_WORD.mine : SPEECH_WORD.all))) continue;
    byTerm.set(t.right, {
      ...(old ?? { id: newId("w"), owner_id: owner, term: t.right, kind: t.kind, hint: 0, note: AUTO, by_id: by, created_at: b.now }),
      wrongs_json: JSON.stringify([...wrongs, t.wrong]), updated_at: b.now,
    } as Row);
    added.push(t);
  }
  const touched = [...new Set(added.map((t) => t.right))].map((t) => byTerm.get(t)!);
  if (touched.length) await write(b.db, [...touched.map((r) => put(b, r)), changed(b, owner)]);
  return added;
}
/** 復原改錯字：那一次自動放進去的錯字拿出來；整條都是那一次加的就整條拿掉。 */
export async function unlearnTerms(b: Base, owner: string, terms: readonly SpeechTerm[]): Promise<void> {
  if (!terms.length) return;
  const byTerm = new Map((await all(b, owner)).map((r) => [r.term, { ...r }]));
  for (const t of terms) {
    const r = byTerm.get(t.right);
    if (r) r.wrongs_json = JSON.stringify(parse<string[]>(r.wrongs_json, []).filter((x) => x !== t.wrong));
  }
  const touched = uniq(terms.map((t) => t.right)).flatMap((x) => byTerm.get(x) ?? []);
  await write(b.db, [...touched.map((r) => (r.wrongs_json === "[]" && r.note === AUTO ? st(b.db, "DELETE FROM glossary WHERE id = ?", r.id) : put(b, r))), changed(b, owner)]);
}
