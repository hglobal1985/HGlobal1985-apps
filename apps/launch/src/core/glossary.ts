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
/**
 * 改錯字時自動加進詞庫（杜杜龍 2026-12-18）：標準寫法已經在詞庫＝只把錯字加進去（原本的分類、提示、備註都不動）；
 * 沒有＝新增一條（不勾「提示 AI」，提示字數有限，由杜杜龍自己決定）。錯字剛好是詞庫裡某個標準寫法就不收（會把對的字改掉）。
 * 回傳真的加進去的詞。
 */
export async function addGlossaryTerms(db: D1Database, terms: { wrong: string; right: string; kind: GlossaryKind }[], by: string): Promise<{ wrong: string; right: string; kind: GlossaryKind }[]> {
  const added: { wrong: string; right: string; kind: GlossaryKind }[] = [];
  for (const t of terms) {
    if ([...t.wrong].length < 2 || t.wrong === t.right) continue;
    if (await db.prepare("SELECT 1 AS x FROM tr_glossary WHERE term = ?").bind(t.wrong).first()) continue;
    const same = await db.prepare("SELECT * FROM tr_glossary WHERE term = ?").bind(t.right).first<Row>();
    if (same) {
      const aliases = toEntry(same).aliases;
      if (aliases.includes(t.wrong)) continue;
      await db.prepare("UPDATE tr_glossary SET aliases = ?, updated_by = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify([...aliases, t.wrong]), by, iso(), same.id).run();
    } else {
      await db.prepare("INSERT INTO tr_glossary (id, term, kind, aliases, hint, note, updated_by, updated_at) VALUES (?, ?, ?, ?, 0, '改錯字時自動加入', ?, ?)").bind(crypto.randomUUID(), t.right, t.kind, JSON.stringify([t.wrong]), by, iso()).run();
    }
    added.push(t);
  }
  if (added.length) clearGlossaryCache();
  return added;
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

// ---------- 會員個人專屬的關鍵字庫（杜杜龍 2026-12-20） ----------
// 上傳者改自己逐字稿時，AI 找到的詞立即進他自己的詞庫，只套用在他自己上傳的檔案（顯示時才換，原始文字不動）。
// 只有本人看得到、改得到、刪得掉（設定 › 顯示 › 我的關鍵字庫）。要進全網共用詞庫仍要杜杜龍在審核頁手動採用。
type MineRow = { id: string; sub: string; term: string; kind: string; aliases: string; note: string; updated_at: string };
const mineEntry = (r: MineRow): GlossaryEntry => ({ ...toEntry({ ...r, hint: 0 }), hint: false });
const mineCache = new Map<string, { at: number; list: GlossaryEntry[] }>();

export async function listMyGlossary(db: D1Database, sub: string, fresh = false): Promise<GlossaryEntry[]> {
  const hit = mineCache.get(sub);
  if (!fresh && hit && Date.now() - hit.at < TTL) return hit.list;
  const { results } = await db.prepare("SELECT * FROM tr_glossary_mine WHERE sub = ? ORDER BY updated_at DESC").bind(sub).all<MineRow>();
  const list = results.map(mineEntry);
  mineCache.set(sub, { at: Date.now(), list });
  if (mineCache.size > 200) mineCache.delete(mineCache.keys().next().value!);
  return list;
}
export const MY_GLOSSARY_MAX = 500;
/** 新增或修改自己的一條（id 空＝新增；標準寫法重複＝併進原本那一條）。 */
export async function saveMyGlossary(db: D1Database, sub: string, id: string, raw: unknown): Promise<GlossaryEntry> {
  const v = normalizeGlossaryInput(raw);
  if (!v.term) fail(400, "bad_request", "請填標準寫法");
  if (id && !(await db.prepare("SELECT 1 AS x FROM tr_glossary_mine WHERE id = ? AND sub = ?").bind(id, sub).first())) fail(404, "not_found", "找不到這個詞");
  const same = await db.prepare("SELECT * FROM tr_glossary_mine WHERE sub = ? AND term = ?").bind(sub, v.term).first<MineRow>();
  if (same && id && same.id !== id) fail(409, "conflict", `「${v.term}」已經在你的關鍵字庫裡了`);
  if (!id && !same) {
    const n = await db.prepare("SELECT COUNT(*) AS n FROM tr_glossary_mine WHERE sub = ?").bind(sub).first<{ n: number }>();
    if ((n?.n ?? 0) >= MY_GLOSSARY_MAX) fail(429, "too_many", `你的關鍵字庫最多 ${MY_GLOSSARY_MAX} 個詞`);
  }
  const target = id || same?.id || crypto.randomUUID();
  const aliases = !id && same ? [...new Set([...mineEntry(same).aliases, ...v.aliases])] : v.aliases;
  await db
    .prepare("INSERT INTO tr_glossary_mine (id, sub, term, kind, aliases, note, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?) ON CONFLICT(id) DO UPDATE SET term = excluded.term, kind = excluded.kind, aliases = excluded.aliases, note = excluded.note, updated_at = excluded.updated_at")
    .bind(target, sub, v.term, v.kind, JSON.stringify(aliases), v.note, iso())
    .run();
  mineCache.delete(sub);
  return mineEntry((await db.prepare("SELECT * FROM tr_glossary_mine WHERE id = ?").bind(target).first<MineRow>())!);
}
export async function deleteMyGlossary(db: D1Database, sub: string, id: string): Promise<void> {
  await db.prepare("DELETE FROM tr_glossary_mine WHERE id = ? AND sub = ?").bind(id, sub).run();
  mineCache.delete(sub);
}
/** 上傳者改錯字時學到的詞：立即進他自己的關鍵字庫（規則同 addGlossaryTerms）。回傳真的加進去的詞。 */
export async function addMyGlossaryTerms(db: D1Database, sub: string, terms: { wrong: string; right: string; kind: GlossaryKind }[]): Promise<{ wrong: string; right: string; kind: GlossaryKind }[]> {
  const added: { wrong: string; right: string; kind: GlossaryKind }[] = [];
  for (const t of terms) {
    if ([...t.wrong].length < 2 || t.wrong === t.right) continue;
    if (await db.prepare("SELECT 1 AS x FROM tr_glossary WHERE term = ?").bind(t.wrong).first()) continue;
    if (await db.prepare("SELECT 1 AS x FROM tr_glossary_mine WHERE sub = ? AND term = ?").bind(sub, t.wrong).first()) continue;
    const same = await db.prepare("SELECT * FROM tr_glossary_mine WHERE sub = ? AND term = ?").bind(sub, t.right).first<MineRow>();
    if (same) {
      const aliases = mineEntry(same).aliases;
      if (aliases.includes(t.wrong)) continue;
      await db.prepare("UPDATE tr_glossary_mine SET aliases = ?, updated_at = ? WHERE id = ?").bind(JSON.stringify([...aliases, t.wrong]), iso(), same.id).run();
    } else {
      const n = await db.prepare("SELECT COUNT(*) AS n FROM tr_glossary_mine WHERE sub = ?").bind(sub).first<{ n: number }>();
      if ((n?.n ?? 0) >= MY_GLOSSARY_MAX) break;
      await db.prepare("INSERT INTO tr_glossary_mine (id, sub, term, kind, aliases, note, updated_at) VALUES (?, ?, ?, ?, ?, '改逐字稿時自動加入', ?)").bind(crypto.randomUUID(), sub, t.right, t.kind, JSON.stringify([t.wrong]), iso()).run();
    }
    added.push(t);
  }
  if (added.length) mineCache.delete(sub);
  return added;
}
/** 某位上傳者的檔案用的修正：先套他自己的關鍵字庫，再套全網共用詞庫。讀不到就只用共用的。 */
export async function ownerGlossaryFixer(db: D1Database, sub: string | null | undefined): Promise<(text: string) => string> {
  const shared = await glossaryFixer(db);
  if (!sub) return shared;
  const rules = glossaryRules(await listMyGlossary(db, sub).catch(() => [] as GlossaryEntry[]));
  return rules.length ? (t) => shared(glossaryFix(t, rules)) : shared;
}
/** 上傳者自己的詞也放進辨識前提示（排在共用詞庫後面，總長度照共用的上限）。 */
export async function ownerGlossaryPrompt(db: D1Database, sub: string | null | undefined): Promise<string> {
  const shared = await listGlossary(db).catch(() => [] as GlossaryEntry[]);
  const mine = sub ? (await listMyGlossary(db, sub).catch(() => [] as GlossaryEntry[])).map((e) => ({ ...e, hint: true })) : [];
  return glossaryHint([...shared, ...mine]);
}
