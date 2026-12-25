/** 搜尋關聯詞（意思一樣的一組一組）和「大家在找什麼」：後台「搜尋」。 */
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { inserts, parse, rows, st, write } from "../../kernel/db.ts";
import { fail, newId } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { addDays, twDay, uniq } from "../../shared.ts";

type Row = { id: string; words_json: string };
const read = async (b: Base): Promise<string[][]> => (await rows<Row>(b.db, "SELECT id, words_json FROM search_words ORDER BY pos, id")).map((r) => parse<string[]>(r.words_json, []));
/** 比對用的（都整理成小寫半形）。 */
export const wordGroups = (b: Base): Promise<string[][]> => b.snapshot("search-words", ["settings"], async () => (await read(b)).map((g) => g.map((w) => w.normalize("NFKC").toLowerCase())).filter((g) => g.length > 1));
const save = async (c: Ctx, groups: string[][], more: Parameters<typeof write>[1]): Promise<void> => {
  await write(c.db, [st(c.db, "DELETE FROM search_words"), ...inserts(c.db, "search_words", ["id", "words_json", "pos"], groups.map((g, i) => [newId("sw"), JSON.stringify(g), i])), bump(c.db, "settings"), ...more]);
  c.fresh = true;
};

/** GET /admin/search-words */
export const wordsPage = async (c: Ctx): Promise<{ groups: string[][] }> => ({ groups: await read(c) });
/** PUT /admin/search-words { groups }：整份換掉。每組至少兩個詞，最多三百組。 */
export async function setWords(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { groups } = await c.body<{ groups?: unknown }>();
  if (!Array.isArray(groups)) return fail(400, "bad_input", "少了關聯詞");
  const list = groups.slice(0, 300).map((g) => uniq((Array.isArray(g) ? g : []).filter((w): w is string => typeof w === "string").map((w) => w.trim().slice(0, 30)).filter(Boolean)).slice(0, 30)).filter((g) => g.length > 1);
  const back = undoable(c, "find.words", "已改關聯詞", { groups: await read(c) });
  await save(c, list, [audit(c, "search.words", "search", "words", `搜尋關聯詞 ${list.length} 組`), back.stmt]);
  return { undo: back.undo };
}
export const undos = { "find.words": (c: Ctx, d: { groups: string[][] }) => save(c, d.groups, []) };

/** GET /admin/search-log?days=30：找最多次的詞；missing＝沒有完全符合的（該補教材，或補關聯詞）。 */
export async function searchLog(c: Ctx): Promise<{ top: { q: string; n: number; found: number }[]; missing: { q: string; n: number }[] }> {
  const from = addDays(twDay(c.ms), -c.qn("days", 30, 1, 365));
  const list = await rows<{ q: string; n: number; found: number }>(c.db, "SELECT q, SUM(n) AS n, MAX(found) AS found FROM search_log WHERE day > ? GROUP BY q ORDER BY n DESC LIMIT 1000", from);
  return { top: list.slice(0, 100), missing: list.filter((x) => !x.found).slice(0, 100).map(({ q, n }) => ({ q, n })) };
}
