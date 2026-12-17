/** 逐字稿詞庫的存取（杜杜龍 2026-12-17）；格式與替換規則在 contract/glossary.ts。 */
import { type GlossaryEntry, glossaryFix, glossaryHint, type GlossaryKind, GLOSSARY_KINDS, glossaryRules, normalizeGlossaryInput, parseGlossaryLines } from "../contract/glossary.ts";
import type { D1Database } from "../d1.ts";
import { fail } from "./base.ts";

type Row = { id: string; term: string; kind: string; aliases: string; hint: number; note: string; updated_at: string };
const toEntry = (r: Row): GlossaryEntry => {
  let aliases: string[] = [];
  try {
    const v = JSON.parse(r.aliases) as unknown;
    if (Array.isArray(v)) aliases = v.filter((x): x is string => typeof x === "string");
  } catch {
    /* 壞掉當成沒有錯字 */
  }
  return { id: r.id, term: r.term, kind: GLOSSARY_KINDS.includes(r.kind as GlossaryKind) ? (r.kind as GlossaryKind) : "other", aliases, hint: !!r.hint, note: r.note, updatedAt: r.updated_at };
};
const iso = () => new Date().toISOString();

/** 短暫快取（同一台伺服器 30 秒）：每次顯示逐字稿、字幕都要用到，不要每次都查。改了詞庫就清掉。 */
let cache: { at: number; list: GlossaryEntry[] } | null = null;
const TTL = 30_000;
export const clearGlossaryCache = () => void (cache = null);

export async function listGlossary(db: D1Database, fresh = false): Promise<GlossaryEntry[]> {
  if (!fresh && cache && Date.now() - cache.at < TTL) return cache.list;
  const { results } = await db.prepare("SELECT * FROM tr_glossary ORDER BY hint DESC, updated_at DESC").all<Row>();
  cache = { at: Date.now(), list: results.map(toEntry) };
  return cache.list;
}
/** 新增或修改一條（id 空＝新增）。標準寫法重複時併進原本那一條。 */
export async function saveGlossary(db: D1Database, id: string, raw: unknown, by: string): Promise<GlossaryEntry> {
  const v = normalizeGlossaryInput(raw);
  if (!v.term) fail(400, "bad_request", "請填標準寫法");
  const same = await db.prepare("SELECT * FROM tr_glossary WHERE term = ?").bind(v.term).first<Row>();
  const target = id || same?.id || crypto.randomUUID();
  if (same && same.id !== target) fail(409, "conflict", `「${v.term}」已經在詞庫裡了`);
  const aliases = !id && same ? [...new Set([...toEntry(same).aliases, ...v.aliases])] : v.aliases;
  await db
    .prepare("INSERT INTO tr_glossary (id, term, kind, aliases, hint, note, updated_by, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET term = excluded.term, kind = excluded.kind, aliases = excluded.aliases, hint = excluded.hint, note = excluded.note, updated_by = excluded.updated_by, updated_at = excluded.updated_at")
    .bind(target, v.term, v.kind, JSON.stringify(aliases), v.hint ? 1 : 0, v.note, by, iso())
    .run();
  clearGlossaryCache();
  return toEntry((await db.prepare("SELECT * FROM tr_glossary WHERE id = ?").bind(target).first<Row>())!);
}
export async function deleteGlossary(db: D1Database, id: string): Promise<void> {
  await db.prepare("DELETE FROM tr_glossary WHERE id = ?").bind(id).run();
  clearGlossaryCache();
}
/** 整批貼上（一行一個「標準寫法=錯字1、錯字2」）：已經有的詞把錯字加進去，沒有的新增。回傳處理了幾條。 */
export async function importGlossary(db: D1Database, text: string, kind: unknown, by: string): Promise<number> {
  const lines = parseGlossaryLines(text).slice(0, 500);
  for (const l of lines) await saveGlossary(db, "", { term: l.term, aliases: l.aliases, kind }, by);
  return lines.length;
}

/** 顯示逐字稿、字幕時用的「換成標準寫法」函式。詞庫讀不到（表還沒建…）就原樣回傳，不可以讓逐字稿打不開。 */
export async function glossaryFixer(db: D1Database): Promise<(text: string) => string> {
  const list = await listGlossary(db).catch(() => [] as GlossaryEntry[]);
  const rules = glossaryRules(list);
  return rules.length ? (t) => glossaryFix(t, rules) : (t) => t;
}
/** 給 Whisper 的詞庫提示（沒有就空字串）。 */
export const glossaryPrompt = async (db: D1Database): Promise<string> => glossaryHint(await listGlossary(db).catch(() => [] as GlossaryEntry[]));
