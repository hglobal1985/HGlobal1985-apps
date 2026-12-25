/** 關鍵字字典：留用、不要、併成同一個、拆開、全部留用。每一步都可以復原。 */
import { cleanWord, type TopicDoc, type WordLesson, type WordRow, type WordsPage, type WordState } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { many, rows, run, st, write } from "../../kernel/db.ts";
import { fail } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { loadSetting, saveSetting } from "../../kernel/setting.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { toRead, TRIES, wordPlays } from "./plays.ts";

type Dict = { word: string; state: WordState; into_word: string | null };
const dictOf = (c: Ctx): Promise<Dict[]> => rows<Dict>(c.db, "SELECT word, state, into_word FROM words");

export async function wordsPage(c: Ctx): Promise<WordsPage> {
  const [cat, read, [dict, quotes]] = await Promise.all([
    c.catalog(),
    toRead(c),
    many<[Dict, { play_id: string; word: string; quote: string }]>(
      c.db,
      st(c.db, "SELECT word, state, into_word FROM words"),
      // 每個詞拿一句當例子就好。
      st(c.db, "SELECT word, MIN(play_id) play_id, quote FROM play_words WHERE quote <> '' GROUP BY word"),
    ),
  ]);
  const plays = wordPlays(cat);
  const mainOf = new Map(dict.map((d) => [d.word, d.into_word ?? d.word]));
  const quoteOf = new Map(quotes.map((q) => [mainOf.get(q.word) ?? q.word, q]));
  const use = new Map<string, { n: number; first: string }>();
  for (const [play, l] of plays)
    for (const w of l.words) {
      const had = use.get(w);
      if (had) had.n++;
      else use.set(w, { n: 1, first: play });
    }
  const list = dict.filter((d) => !d.into_word).map((d): WordRow => {
    const q = quoteOf.get(d.word);
    const l = plays.get(q?.play_id ?? "") ?? plays.get(use.get(d.word)?.first ?? "");
    return { word: d.word, state: d.state, n: use.get(d.word)?.n ?? 0, also: dict.filter((x) => x.into_word === d.word).map((x) => x.word), eg: l ? { lesson: l.id, title: l.title, quote: plays.has(q?.play_id ?? "") ? q!.quote : "" } : null };
  });
  // 沒有任何影片在用、也沒有人決定過的不列（影片換過、重新讀過就會剩下這種）。
  return { rows: list.filter((r) => r.n || r.state !== "new").sort((a, b) => b.n - a.n || a.word.localeCompare(b.word, "zh-Hant")), read: { all: plays.size, left: read.todo.length, tr: read.tr, stuck: read.stuck.length } };
}

/** 有這個詞的影片。 */
export async function wordLessons(c: Ctx): Promise<{ items: WordLesson[] }> {
  const w = cleanWord(c.q("word"));
  const items = [...wordPlays(await c.catalog()).values()].filter((l) => l.words.includes(w));
  return { items: items.slice(0, 200).map((l) => ({ id: l.id, title: l.title, course: l.course.title })) };
}

type Undo = { rows: Dict[]; gone: string[]; /** 併詞時一起換掉的內容種類標籤。 */ topics?: { from: string; to: string; ids: string[] } } | { all: string };
export async function decideWord(c: Ctx): Promise<{ undo: UndoInfo }> {
  const b = await c.body<{ act?: string; word?: string; to?: string }>();
  if (b.act === "all") {
    const back = undoable(c, "words", "全部留用了", { all: c.now } satisfies Undo);
    await write(c.db, [st(c.db, "UPDATE words SET state = 'on', at = ? WHERE state = 'new' AND into_word IS NULL", c.now), back.stmt, audit(c, "word.all", "word", "", "還沒看過的詞全部留用")]);
    return { undo: back.undo };
  }
  const w = cleanWord(b.word);
  if (!w) return fail(400, "bad_word", "關鍵字要 2～12 個字，不能只有數字或符號");
  const dict = new Map((await dictOf(c)).map((d) => [d.word, d]));
  const next: Dict[] = [];
  let say = "";
  let topics: { from: string; to: string; ids: string[] } | undefined;
  if (b.act === "on" || b.act === "off") {
    next.push({ word: w, state: b.act, into_word: null });
    say = b.act === "on" ? `留用「${w}」` : `不要「${w}」`;
  } else if (b.act === "split") {
    if (!dict.get(w)?.into_word) return fail(400, "bad_word", "這個詞本來就是自己一個");
    next.push({ word: w, state: "on", into_word: null });
    say = `把「${w}」從「${dict.get(w)!.into_word}」拆開`;
  } else if (b.act === "into") {
    const t = cleanWord(b.to);
    if (!t) return fail(400, "bad_word", "關鍵字要 2～12 個字，不能只有數字或符號");
    const main = dict.get(t)?.into_word ?? t;
    // 要改用的寫法本來是併進自己的：把它換成主要的，自己變成別種寫法。
    const head = main === w ? t : main;
    if (head === w) return fail(400, "same", "這兩個已經是同一個詞了");
    next.push({ word: head, state: "on", into_word: null }, { word: w, state: "on", into_word: head });
    for (const d of dict.values()) if (d.into_word === w && d.word !== head) next.push({ ...d, into_word: head });
    say = `「${w}」併成「${head}」`;
    const { value } = await loadSetting(c, "topics");
    const ids = value.groups.filter((g) => g.tags.includes(`kw:${w}`)).map((g) => g.id);
    if (ids.length) topics = { from: `kw:${w}`, to: `kw:${head}`, ids };
  } else return fail(400, "bad_act", "不認得這個動作");
  const had = next.flatMap((x) => dict.get(x.word) ?? []);
  const back = undoable(c, "words", say, { rows: had, gone: next.filter((x) => !dict.has(x.word)).map((x) => x.word), topics } satisfies Undo);
  await write(c.db, [putDict(c, next), back.stmt, audit(c, `word.${b.act}`, "word", w, say), bump(c.db, "catalog")]);
  if (topics) await swapTag(c, topics.ids, topics.from, topics.to, `${say}，內容種類跟著換`);
  return { undo: back.undo };
}
const putDict = (c: Ctx, list: Dict[]) =>
  st(c.db, "INSERT INTO words (word, state, into_word, at) SELECT value ->> '$.word', value ->> '$.state', value ->> '$.into_word', ? FROM json_each(?) WHERE true ON CONFLICT(word) DO UPDATE SET state = excluded.state, into_word = excluded.into_word, at = excluded.at", c.now, JSON.stringify(list));
/** 內容種類（三種身分那一頁）用到這個詞的，跟著換成併過去的那一個。 */
async function swapTag(c: Ctx, ids: string[], from: string, to: string, say: string): Promise<void> {
  const { value } = await loadSetting(c, "topics");
  const groups: TopicDoc["groups"] = value.groups.map((g) => (ids.includes(g.id) ? { ...g, tags: [...new Set(g.tags.map((t) => (t === from ? to : t)))] } : g));
  await saveSetting(c, "topics", { groups }, undefined, say);
}
export async function undoWords(c: Ctx, d: Undo): Promise<void> {
  if ("all" in d) return void (await run(c.db, "UPDATE words SET state = 'new' WHERE state = 'on' AND at = ? AND into_word IS NULL", d.all));
  await write(c.db, [d.rows.length ? putDict(c, d.rows) : null, d.gone.length ? st(c.db, "DELETE FROM words WHERE word IN (SELECT value FROM json_each(?))", JSON.stringify(d.gone)) : null, audit(c, "word.undo", "word", d.rows[0]?.word ?? "", "復原剛剛的關鍵字"), bump(c.db, "catalog")]);
  if (d.topics) await swapTag(c, d.topics.ids, d.topics.to, d.topics.from, "復原內容種類的關鍵字");
}

/** 現在就讀：讀不出來的也再給一次機會。 */
export async function readNow(c: Ctx): Promise<{ n: number }> {
  const r = await toRead(c);
  if (r.stuck.length) await write(c.db, [st(c.db, "UPDATE play_word_state SET tries = 0 WHERE basis = '' AND tries >= ?", TRIES), bump(c.db, "catalog")]);
  const n = r.todo.length + r.stuck.length;
  if (n) await enqueue(c, { kind: "words.read", key: "words.read" });
  return { n };
}
