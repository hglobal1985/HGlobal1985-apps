/** 後台：打字提示的詞庫（改名、合併、刪除、排順序）和「欄位」（順序、名稱、說明、自己加的欄位）。 */
import type { Ctx } from "../env.ts";
import { cardsChanged, type Row, type Who, Work } from "../lib/changes.ts";
import { randomToken } from "../lib/crypto.ts";
import { row, rows } from "../lib/db.ts";
import { fail } from "../lib/errors.ts";
import { cleanText, must } from "./check.ts";
import { BLOCK, BLOCKS, FIELDS, fieldBook, forgetFields, ORDERED } from "./fields.ts";
import { isPool, ORDERED_POOLS, type Pool, POOLS, termNorm } from "./terms.ts";

type Done = { batch: string | null; members: string[] };
type TermRow = { pool: string; norm: string; term: string; uses: number; pos: number; created_at: string; updated_at: string };
const COLS = "pool, norm, term, uses, pos, created_at, updated_at";

export async function termList(c: Ctx, pool: unknown): Promise<{ pools: { key: Pool; label: string; n: number; ordered: boolean }[]; list: { term: string; uses: number }[] }> {
  const counts = await rows<{ pool: string; n: number }>(c.roster, "SELECT pool, COUNT(*) AS n FROM terms GROUP BY pool");
  const list = isPool(pool) ? await rows<{ term: string; uses: number }>(c.roster, `SELECT term, uses FROM terms WHERE pool = ? ORDER BY ${ORDERED_POOLS.includes(pool) ? "pos, uses DESC, term" : "uses DESC, term"} LIMIT 3000`, pool) : [];
  return { pools: (Object.keys(POOLS) as Pool[]).map((key) => ({ key, label: POOLS[key], n: counts.find((x) => x.pool === key)?.n ?? 0, ordered: ORDERED_POOLS.includes(key) })), list };
}
const mustPool = (v: unknown): Pool => (isPool(v) ? v : fail(404, "not_found", "沒有這個詞庫"));
const clean = (v: unknown): string => (must("詞", "term", cleanText(v ?? "", 100)) as string | null) ?? fail(422, "invalid_field", "請輸入文字", { field: "term", reason: "required" });
const termAt = (c: Ctx, pool: Pool, term: string): Promise<TermRow | null> => row<TermRow>(c.roster, `SELECT ${COLS} FROM terms WHERE pool = ? AND norm = ?`, pool, termNorm(term));

/** 新增，或把 from 改名成 to；to 本來就有就是合併。用到這個詞的會員一起改。 */
export async function termSave(c: Ctx, v: { pool: unknown; from: unknown; to: unknown }, who: Who): Promise<Done> {
  const pool = mustPool(v.pool);
  const to = clean(v.to);
  const had = await termAt(c, pool, to);
  const w = new Work(c, "term.save", who);
  const froms = (Array.isArray(v.from) ? v.from : v.from ? [v.from] : []).slice(0, 50).map(clean);
  let uses = had?.uses ?? 0;
  for (const text of new Set(froms)) {
    const old = await termAt(c, pool, text);
    if (!old) continue;
    if (old.norm !== termNorm(to)) {
      uses += old.uses;
      w.drop(null, "terms", { pool, norm: old.norm }, rest(old));
    }
    await replaceEverywhere(w, pool, old.term, to);
  }
  if (had) w.set(null, "terms", { pool, norm: had.norm }, had as unknown as Row, { term: to, uses, updated_at: c.at });
  else w.add(null, "terms", { pool, norm: termNorm(to) }, { term: to, uses, pos: await lastPos(c, pool), created_at: c.at, updated_at: c.at });
  return w.save();
}
const rest = ({ pool: _p, norm: _n, ...x }: TermRow): Row => x;
const lastPos = async (c: Ctx, pool: Pool): Promise<number> => (ORDERED_POOLS.includes(pool) ? ((await row<{ n: number | null }>(c.roster, "SELECT MAX(pos) AS n FROM terms WHERE pool = ?", pool))?.n ?? 0) + 1 : 0);

/** 會員已經存的值：單一文字整個換，標籤（興趣、職稱）換其中一個。 */
async function replaceEverywhere(w: Work, pool: Pool, from: string, to: string): Promise<void> {
  if (from === to) return;
  const change = (list: string[]): string[] => [...new Set(list.map((x) => (termNorm(x) === termNorm(from) ? to : x)))];
  const touched: string[] = [];
  for (const f of FIELDS.filter((x) => x.pool === pool)) {
    if (f.col === "titles_json") {
      const people = await rows<{ id: string; titles_json: string }>(w.c.roster, "SELECT id, titles_json FROM persons INDEXED BY persons_titled WHERE titles_json <> '[]' AND state <> 'gone' AND instr(titles_json, ?) > 0", JSON.stringify(from));
      for (const p of people) if (w.set(p.id, "persons", { id: p.id }, p, { titles_json: JSON.stringify(change(JSON.parse(p.titles_json) as string[])) })) touched.push(p.id);
      continue;
    }
    if (f.where !== "value") continue;
    const values = await rows<{ member_id: string; value_json: string }>(w.c.roster, "SELECT member_id, value_json FROM field_values WHERE key = ? AND instr(value_json, ?) > 0", f.key, JSON.stringify(from).slice(1, -1));
    for (const x of values) {
      const now = JSON.parse(x.value_json) as unknown;
      const next = Array.isArray(now) ? change(now as string[]) : typeof now === "string" && termNorm(now) === termNorm(from) ? to : now;
      if (w.set(x.member_id, "field_values", { member_id: x.member_id, key: f.key }, { value_json: x.value_json }, { value_json: JSON.stringify(next) })) touched.push(x.member_id);
    }
  }
  for (const id of touched) w.touch(id, pool === "job_title" ? "job_title" : "profile");
}
/** 從詞庫刪掉；會員已經填的字不動。 */
export async function termDrop(c: Ctx, poolRaw: unknown, terms: string[], who: Who): Promise<Done> {
  const pool = mustPool(poolRaw);
  const w = new Work(c, "term.save", who);
  for (const t of terms) {
    const old = await termAt(c, pool, t);
    if (old) w.drop(null, "terms", { pool, norm: old.norm }, rest(old));
  }
  return w.save();
}
export async function termOrder(c: Ctx, poolRaw: unknown, terms: string[], who: Who): Promise<Done> {
  const pool = mustPool(poolRaw);
  const all = await rows<TermRow>(c.roster, `SELECT ${COLS} FROM terms WHERE pool = ?`, pool);
  const at = new Map(terms.map((t, i) => [termNorm(t), i + 1]));
  const w = new Work(c, "term.save", who);
  for (const t of all) if (at.has(t.norm)) w.set(null, "terms", { pool, norm: t.norm }, t as unknown as Row, { pos: at.get(t.norm)! });
  return w.save();
}

type FieldRow = { key: string; grp: string; pos: number | null; label: string | null; help: string | null; type: string | null; options_json: string | null; max_len: number | null; custom: number; active: number; shown: number | null; updated_at: string; by_id: string | null };
const FIELD_COLS = "key, grp, pos, label, help, type, options_json, max_len, custom, active, shown, updated_at, by_id";
const fieldAt = (c: Ctx, key: string): Promise<FieldRow | null> => row<FieldRow>(c.roster, `SELECT ${FIELD_COLS} FROM fields WHERE key = ?`, key);
const TYPES = ["text", "textarea", "select", "tags", "date", "url"];
/** 這幾欄程式要用，不能收起來。 */
const KEEP = ["legal_name", "education_system", "education_center", "rank"];

/** 所有欄位（含收起來的、自己加的），加上有多少人填。 */
export async function fieldAdmin(c: Ctx) {
  const [book, used] = await Promise.all([fieldBook(c), rows<{ key: string; n: number }>(c.roster, "SELECT key, COUNT(*) AS n FROM field_values GROUP BY key")]);
  return {
    blocks: book.blocks,
    fields: book.list.map((f) => ({ key: f.key, group: f.group, label: f.label, help: f.help ?? null, type: f.type, custom: !!f.custom, active: f.active !== false, keep: KEEP.includes(f.key), shown: f.shown, fixed: !!f.fixed, options: f.options ?? null, max: f.max ?? null, used: used.find((x) => x.key === f.key)?.n ?? null })),
    types: TYPES,
  };
}
/** 改名稱、說明、收起來；或新增一個自己的欄位（key 不給）。 */
export async function fieldSave(c: Ctx, v: Record<string, unknown>, who: Who): Promise<Done & { key: string }> {
  const built = FIELDS.find((f) => f.key === v.key);
  const now = typeof v.key === "string" ? await fieldAt(c, v.key) : null;
  if (v.key && !built && now?.custom !== 1) return fail(404, "not_found", "找不到這個欄位");
  const text = (key: string, max: number): string | null => must(key === "label" ? "名稱" : "說明", key, cleanText(v[key] ?? "", max)) as string | null;
  const label = v.label === undefined ? (now?.label ?? null) : text("label", 30);
  if (!built && !label) return fail(422, "invalid_field", "欄位要有名稱", { field: "label", reason: "required" });
  const active = v.active === undefined ? (now?.active ?? 1) : v.active ? 1 : 0;
  if (!active && built && KEEP.includes(built.key)) return fail(409, "needed", `「${built.label}」是必要的欄位，不能收起來`);
  const type = built ? null : TYPES.includes(v.type as string) ? (v.type as string) : (now?.type ?? "text");
  const options = built ? null : v.options === undefined ? (now?.options_json ?? null) : optionsOf(v.options);
  if (type === "select" && !options) return fail(422, "invalid_field", "選單至少要有一個選項", { field: "options", reason: "required" });
  const key = built?.key ?? now?.key ?? `x_${randomToken().replace(/[^a-zA-Z0-9]/g, "").slice(0, 8).toLowerCase()}`;
  const w = new Work(c, "field.save", who);
  const next: Row = {
    grp: built?.group ?? "custom", pos: now?.pos ?? null, label: built && label === built.label ? null : label, help: v.help === undefined ? (now?.help ?? null) : text("help", 200), type, options_json: options,
    max_len: built ? null : Math.min(2000, Math.max(1, Number(v.max) || now?.max_len || 200)), custom: built ? 0 : 1, active, shown: built ? null : v.shown === undefined ? (now?.shown ?? 0) : v.shown ? 1 : 0, updated_at: c.at, by_id: who.by,
  };
  w.put(null, "fields", { key }, now as unknown as Row | null, next);
  const r = await w.save();
  forgetFields(c.roster);
  return { ...r, key };
}
function optionsOf(raw: unknown): string | null {
  const list = (Array.isArray(raw) ? raw : []).map((x) => String(x && typeof x === "object" ? ((x as { label?: unknown }).label ?? "") : x).trim().slice(0, 50)).filter(Boolean);
  const all = [...new Set(list)].slice(0, 100);
  return all.length ? JSON.stringify(all.map((x) => ({ value: x, label: x }))) : null;
}
/** 排順序：group＝blocks（大區塊）或其中一組；keys＝那一組全部的欄位照新的順序；null＝還原成原本的。 */
export async function fieldOrder(c: Ctx, group: unknown, keys: string[] | null, who: Who): Promise<Done> {
  if (!(ORDERED as readonly string[]).includes(group as string)) return fail(422, "invalid_field", "這一組的順序固定，不能改");
  const book = await fieldBook(c);
  const mine = group === "blocks" ? BLOCKS.map((b) => BLOCK + b.key) : book.list.filter((f) => f.group === group).map((f) => f.key);
  const want = keys?.map((k) => (group === "blocks" ? BLOCK + k : k)) ?? null;
  if (want && (want.length !== mine.length || new Set(want).size !== want.length || want.some((k) => !mine.includes(k)))) return fail(422, "invalid_field", "這一組的欄位清單不完整或有重複，請重新整理再排一次");
  const saved = new Map((await rows<FieldRow>(c.roster, `SELECT ${FIELD_COLS} FROM fields`)).map((x) => [x.key, x]));
  const w = new Work(c, "field.save", who);
  for (const key of mine) {
    const now = saved.get(key);
    const pos = want ? (want.indexOf(key) + 1) * 10 : null;
    if (now) w.set(null, "fields", { key }, now as unknown as Row, { pos, updated_at: c.at, by_id: who.by });
    else if (pos !== null) w.add(null, "fields", { key }, { grp: String(group), pos, label: null, help: null, type: null, options_json: null, max_len: null, custom: 0, active: 1, shown: null, updated_at: c.at, by_id: who.by });
  }
  const r = await w.save();
  forgetFields(c.roster);
  return r;
}
