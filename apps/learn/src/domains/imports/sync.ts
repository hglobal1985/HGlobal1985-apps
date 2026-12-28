/**
 * 一份設好的匯入：讀來源 → 把新的加進卡裡 → 記下結果。手動按「現在檢查」和自動檢查走同一條路。
 * - 原本的教材不會被移動、不會被刪；清單裡拿掉的影片，網站上照樣留著。
 * - 刪掉過的不會再加回來（sync_items 記得）；重複的影片照樣加，另外列給杜杜龍決定（dups.ts）。
 * - 自動加入的不通知訂閱的人；結果寫在這一份設定上，連續三次讀不到才提醒。
 */
import { type FoundItem, strays, type StudioDoc, type SyncBatch, type SyncKind, type SyncMark, type SyncRow, type SyncRule, type SyncTaken, type Unit, addDays, cleanSync, iso, putInto, lessonFrom, settledTypes, syncNames, takeIn, twDay, twWeekday, wanted } from "../../shared.ts";
import { seriesOf } from "../catalog/where.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, parse, row, rows, run, st, write } from "../../kernel/db.ts";
import { HttpError, newId, notFound } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { logError } from "../../kernel/log.ts";
import { unitsList } from "../../kernel/org.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { loadCourse } from "../studio/load.ts";
import { type Change, publish } from "../studio/publish.ts";
import { copyOf } from "../studio/view.ts";
import { readSource } from "./read.ts";

export type Raw = {
  id: string; kind: SyncKind; ref: string; url: string; label: string; course_id: string; block_id: string; rule_json: string; every: number; weekday: number | null; pos: number;
  next_at: string | null; last_at: string | null; last_added: number; last_total: number; last_note: string; fails: number; by_id: string; created_at: string; ver: string;
};
/** 連續幾次讀不到才提醒。 */
export const BAD = 3;

export const rawOf = async (b: Base, id: string): Promise<Raw> => (await row<Raw>(b.db, "SELECT * FROM syncs WHERE id = ?", id)) ?? notFound("這一份匯入設定");
export const knownOf = async (b: Base, course: string): Promise<Map<string, SyncMark>> =>
  new Map((await rows<SyncMark>(b.db, "SELECT ref, lesson_id AS lesson, name FROM sync_items WHERE course_id = ?", course)).map((r) => [r.ref, r]));
export const marksStmt = (b: Base, course: string, sync: string, marks: readonly SyncMark[]): Stmt | null =>
  marks.length
    ? st(
        b.db,
        `INSERT INTO sync_items (course_id, ref, sync_id, lesson_id, name, at) SELECT ?1, v ->> 'ref', ?2, v ->> 'lesson', v ->> 'name', ?3 FROM (SELECT value v FROM json_each(?4)) WHERE true
         ON CONFLICT(course_id, ref) DO UPDATE SET sync_id = excluded.sync_id, lesson_id = excluded.lesson_id, name = excluded.name, at = excluded.at`,
        course, sync, b.now, JSON.stringify(marks),
      )
    : null;

/**
 * 這一份自己加的：同一次發布的教材，建立時間一模一樣，就是「一次」。
 * 設這一份以前就在卡裡的（有人自己放的，剛好清單裡也有）不算；從舊網站搬來的沒有時間，也不算。
 */
const OWN = "FROM sync_items i JOIN syncs s ON s.id = i.sync_id JOIN lessons l ON l.id = i.lesson_id WHERE i.sync_id IN (SELECT value FROM json_each(?)) AND l.created_at <> '' AND l.created_at >= strftime('%Y-%m-%dT%H:%M:%fZ', s.created_at, '-10 minutes')";
/** 卡片上最多列幾次。 */
const BATCHES = 12;
async function batchesOf(b: Base, ids: readonly string[]): Promise<Map<string, SyncBatch[]>> {
  const out = new Map<string, SyncBatch[]>();
  for (const { sync, ...x } of await rows<SyncBatch & { sync: string }>(b.db, `SELECT i.sync_id AS sync, l.created_at AS at, COUNT(*) AS n, MIN(l.title) AS first ${OWN} GROUP BY 1, 2 ORDER BY 2 DESC`, JSON.stringify(ids))) out.set(sync, [...(out.get(sync) ?? []), x]);
  return new Map([...out].map(([k, v]) => [k, v.slice(0, BATCHES)]));
}
export type OwnMark = SyncMark & { lesson: string; course: string; made: string };
export const ownOf = (b: Base, id: string): Promise<OwnMark[]> => rows<OwnMark>(b.db, `SELECT i.ref, i.lesson_id AS lesson, i.name, l.course_id AS course, l.created_at AS made ${OWN}`, JSON.stringify([id]));

/** 給畫面看的樣子。 */
export async function rowsOf(b: Base, list: readonly Raw[]): Promise<SyncRow[]> {
  const cat = await b.catalog();
  const gone = new Map(
    (await rows<{ sync_id: string; n: number }>(b.db, "SELECT i.sync_id, COUNT(*) n FROM sync_items i WHERE i.sync_id IN (SELECT value FROM json_each(?)) AND i.lesson_id IS NOT NULL AND NOT EXISTS (SELECT 1 FROM lessons l WHERE l.id = i.lesson_id) GROUP BY i.sync_id", JSON.stringify(list.map((r) => r.id)))).map((r) => [r.sync_id, r.n]),
  );
  const adds = await batchesOf(b, list.map((r) => r.id));
  return list.map((r): SyncRow => {
    const c = cat.courses.get(r.course_id);
    const bl = r.block_id ? cat.blocks.get(r.block_id) : null;
    return {
      id: r.id, kind: r.kind, url: r.url, label: r.label, course: c ? { id: c.id, title: c.title, path: c.path } : null, block: bl ? { id: bl.id, title: bl.title || "沒有名稱的區塊" } : null, rule: cleanSync(parse(r.rule_json, {})), every: r.every, weekday: r.weekday, nextAt: r.next_at,
      last: r.last_at ? { at: r.last_at, ok: !r.fails, added: r.last_added, total: r.last_total, note: r.last_note } : null, gone: gone.get(r.id) ?? 0, batches: adds.get(r.id) ?? [], ver: r.ver,
    };
  });
}

/** 下一次自動檢查：幾天後（指定星期幾就等到那一天），台灣時間凌晨 2 點到 6 點，每一份錯開。 */
export function nextRun(every: number, weekday: number | null, id: string, now = Date.now()): string | null {
  if (every < 1) return null;
  const today = twDay(now);
  let day = addDays(today, every);
  if (weekday !== null && every >= 7) for (let i = every - 6; i <= every; i++) if (twWeekday(Date.parse(`${addDays(today, i)}T04:00:00Z`)) === weekday) day = addDays(today, i);
  const minute = [...id].reduce((n, ch) => (n * 31 + ch.charCodeAt(0)) >>> 0, 7) % 240;
  return iso(Date.parse(`${day}T02:00:00+08:00`) + minute * 60_000);
}

export type Ran = { name: string; added: number; total: number; note: string; undo: UndoInfo | null; courses: string[]; /** 檔案類型剛定下來：存回去，以後就照這幾種。 */ rule?: SyncRule };
const listed = (titles: readonly string[]): string => `${titles.slice(0, 8).map((t) => `「${t}」`).join("")}${titles.length > 8 ? `…等 ${titles.length} 筆` : ""}`;

async function fillCard(c: Ctx, r: Raw, asked: SyncRule, known: Map<string, SyncMark>): Promise<Ran> {
  const src = await readSource(c, r, r.course_id, known);
  const files = src.items.some((x) => x.what);
  let rule = asked;
  let got: SyncTaken | null = null;
  let noBlock = false;
  const extra: Stmt[] = [];
  const make: Change["make"] = (cur) => {
    // 沒有存過檔案類型的：先定下來再加，不可以每一種都加。
    if (files && !asked.types.length) rule = { ...asked, types: settledTypes(src.items, cur!.doc, known) };
    got = takeIn(cur!.doc, src.items, rule, r.block_id, known);
    noBlock = !!r.block_id && !cur!.doc.blocks[r.block_id];
    extra.splice(0, extra.length, ...[marksStmt(c, r.course_id, r.id, got.marks)].filter((x): x is Stmt => !!x));
    return { doc: got.doc };
  };
  const out = await publish(c, [{ id: r.course_id, as: "server", quiet: true, note: `從「${r.label || src.name || "匯入"}」加入`, make }], "已加入", extra);
  if (!out.done[0]!.changed) await write(c.db, extra);
  const { added, renamed } = got as unknown as SyncTaken;
  const other = files ? src.items.filter((x) => !x.what || !rule.types.includes(x.what)).length : 0;
  const note = [added.length ? listed(added.map((l) => l.title)) : "", renamed ? `${renamed} 筆照新的規則改了名稱` : "", other ? `另外 ${other} 個不是打勾的檔案類型，沒有加` : "", noBlock ? "原本指定的區塊已經不在，放在卡片最上面" : "", src.note].filter(Boolean).join("。");
  return { name: src.name, added: added.length, total: src.items.length, note, undo: out.undo, courses: [r.course_id], ...(rule === asked ? {} : { rule }) };
}
/** 這一份加的裡面，不是打勾那幾種檔案的。 */
export async function straysOf(c: Ctx, r: Raw): Promise<OwnMark[]> {
  const own = new Map((await ownOf(c, r.id)).map((m) => [m.ref, m]));
  const src = own.size ? await readSource(c, r, r.course_id, own) : null;
  return strays(src?.items ?? [], cleanSync(parse(r.rule_json, {})).types, new Set(own.keys())).map((x) => own.get(x.ref)!);
}
/**
 * 把這幾筆教材拿掉（每張卡各留一版「舊版本」；檔案進回收桶 30 天）。
 * forget＝加過的紀錄也一起拿掉：以後再勾那一種檔案才加得回來。沒有的話和自己刪掉的一樣，不會再加。
 */
export async function takeOut(c: Ctx, id: string, marks: readonly OwnMark[], note: string, forget: boolean): Promise<{ n: number; list: { course: string; ver: number }[] }> {
  const by = new Map<string, OwnMark[]>();
  for (const m of marks) by.set(m.course, [...(by.get(m.course) ?? []), m]);
  if (!by.size) return { n: 0, list: [] };
  const left = new Map<string, number>();
  const { done } = await publish(c, [...by].map(([course, list]): Change => {
    const ids = new Set(list.map((m) => m.lesson));
    return {
      id: course, as: "server", quiet: true, note,
      make: (cur) => {
        const keep = Object.entries(cur!.doc.lessons).filter(([k]) => !ids.has(k));
        left.set(course, Object.keys(cur!.doc.lessons).length - keep.length);
        return { doc: { ...cur!.doc, order: cur!.doc.order.filter((k) => !ids.has(k)), lessons: Object.fromEntries(keep) } };
      },
    };
  }), "已拿掉", forget ? [st(c.db, "DELETE FROM sync_items WHERE sync_id = ? AND ref IN (SELECT value FROM json_each(?))", id, JSON.stringify(marks.map((x) => x.ref)))] : []);
  return { n: [...left.values()].reduce((a, x) => a + x, 0), list: done.filter((d) => d.changed).map((d) => ({ course: d.id, ver: d.ver })) };
}
export async function trimSync(c: Ctx, id: string): Promise<number> {
  return (await takeOut(c, id, await straysOf(c, await rawOf(c, id)), "拿掉不是打勾的檔案類型", true)).n;
}

/** 標題裡寫的是哪個中心：去掉「中心」和結尾的數字來比，剛好一個才算；都沒有再比後兩個字。 */
export function centerIn(title: string, units: readonly Unit[]): Unit | null {
  const t = title.replace(/\s+/g, "");
  const list = units.filter((u) => u.kind === "center" && u.active).map((u) => ({ u, core: u.name.replace(/\s*\d+\s*$/, "").replace(/中心$/, "").replace(/\s+/g, "") }));
  const only = (hits: typeof list) => (hits.length === 1 ? hits[0]!.u : null);
  const full = list.filter((x) => x.core.length >= 2 && t.includes(x.core));
  const most = Math.max(...full.map((x) => x.core.length));
  return full.length ? only(full.filter((x) => x.core.length === most)) : only(list.filter((x) => x.core.length >= 3 && t.includes(x.core.slice(-2))));
}
/** 每個月一門課：放進同系列「名稱＋2026年12月」那一門；還沒有就照這張卡（示範）開一門直接上架。一次最多處理 12 個月。 */
async function fillMonths(c: Ctx, r: Raw, rule: SyncRule, known: Map<string, SyncMark>): Promise<Ran> {
  const src = await readSource(c, r, r.course_id, known);
  const [cat, tpl, units] = [await c.catalog(), await loadCourse(c, r.course_id), await unitsList(c)];
  const model = cat.courses.get(r.course_id);
  if (!tpl || tpl.trashed || !model) return notFound("示範的那門課");
  const mates = model.series?.courses.filter((x) => x.status !== "archived") ?? [model];
  const have = new Set(mates.flatMap((x) => x.lessons.flatMap((l) => l.media?.id ?? [])));
  const head = model.title.replace(/\s*\d{4}\s*年.*$/, "").trim() || seriesOf(model)?.name || model.title;
  const months = new Map<string, FoundItem[]>();
  for (const x of wanted(src.items, rule)) if (!known.has(x.ref) && !have.has(x.ref)) months.set(x.on?.slice(0, 7) ?? "", [...(months.get(x.on?.slice(0, 7) ?? "") ?? []), x]);
  const list = [...months].sort((x, y) => x[0].localeCompare(y[0]));
  const lines: string[] = [];
  let added = 0;
  const courses: string[] = [];
  for (const [month, items] of list.slice(0, 12)) {
    const title = month ? `${head}${month.slice(0, 4)}年${Number(month.slice(5))}月` : head;
    const old = mates.find((x) => x.title === title);
    const extra: Stmt[] = [];
    const make: Change["make"] = (cur) => {
      const unit = centerIn(items.map((x) => x.title).join(" "), units);
      const copied = copyOf(tpl.doc).course;
      const doc: StudioDoc = cur?.doc ?? { course: { ...copied, title, hosts: unit ? [{ unit: unit.id, name: unit.name }] : [], starts: items[0]!.on }, blocks: {}, lessons: {}, order: [] };
      const names = syncNames(rule, items, new Set(Object.values(doc.lessons).map((l) => l.title)));
      const fresh = items.map((x, i) => lessonFrom(x, names[i]!, rule));
      extra.splice(0, extra.length, marksStmt(c, r.course_id, r.id, fresh.map((l, i) => ({ ref: items[i]!.ref, lesson: l.id, name: l.title })))!);
      return { doc: putInto(doc, fresh, rule, "") };
    };
    const { done } = await publish(c, [{ id: old?.id ?? null, as: "server", quiet: true, note: `從「${r.label || src.name || "匯入"}」加入`, make }], "已加入", extra);
    courses.push(done[0]!.id);
    added += items.length;
    lines.push(`${title}${old ? "" : "（新開的）"}`);
  }
  const note = [listed(lines), list.length > 12 ? `還有 ${list.length - 12} 個月，再檢查一次會繼續` : "", src.note].filter(Boolean).join("。");
  return { name: src.name, added, total: src.items.length, note, undo: null, courses };
}

/** 檢查一次。back＝把刪掉過的也加回來。讀不到時把原因記在設定上，再丟出去。 */
export async function runSync(c: Ctx, id: string, o: { back?: boolean } = {}): Promise<Ran> {
  const r = await rawOf(c, id);
  const rule = cleanSync(parse(r.rule_json, {}));
  if (o.back) await run(c.db, "DELETE FROM sync_items WHERE sync_id = ? AND (lesson_id IS NULL OR NOT EXISTS (SELECT 1 FROM lessons l WHERE l.id = sync_items.lesson_id))", id);
  const known = await knownOf(c, r.course_id);
  try {
    const out = await (rule.monthly && r.kind === "list" ? fillMonths : fillCard)(c, r, rule, known);
    await run(c.db, "UPDATE syncs SET label = CASE WHEN label = '' THEN ? ELSE label END, last_at = ?, last_added = ?, last_total = ?, last_note = ?, fails = 0, next_at = ? WHERE id = ?", out.name.slice(0, 60), iso(), out.added, out.total, out.note.slice(0, 600), nextRun(r.every, r.weekday, r.id), id);
    if (out.rule) await run(c.db, "UPDATE syncs SET rule_json = ?, ver = ? WHERE id = ? AND rule_json = ?", JSON.stringify(out.rule), newId("v"), id, r.rule_json);
    if (out.added && r.kind === "list") c.after(() => enqueue(c, { kind: "imports.dups", key: "imports.dups", delay: 20 }), "找重複的影片");
    return out;
  } catch (e) {
    const why = e instanceof HttpError ? e.message : "檢查到一半出錯了，明天會再試";
    if (!(e instanceof HttpError)) await logError(c, "匯入", e, { sync: id });
    // 明天再試，不等到下個星期；只是不能改（沒有權限）的不算讀不到。
    if (!(e instanceof HttpError) || e.status !== 403) await run(c.db, "UPDATE syncs SET last_at = ?, last_added = 0, last_note = ?, fails = fails + 1, next_at = ? WHERE id = ?", iso(), why, r.every ? nextRun(1, null, r.id) : null, id);
    throw e;
  }
}
