/**
 * 舊版本：每一次發布只留「改了什麼」。要看哪一版，就從現在的樣子一版一版倒回去。
 * 每張卡留 90 天、最多 100 版；恢復不會蓋掉歷史，是存成新的一版。
 */
import { type Edits, type LessonDoc, OWNER_FIELDS, type OldVersion, type StudioDoc, type Version, apply, invert, iso } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, rows, st } from "../../kernel/db.ts";
import { newId, notFound } from "../../kernel/http.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import type { Catalog } from "../catalog/types.ts";
import { type Loaded, mediaInfo } from "./load.ts";
import { audioKey } from "./proof.ts";
import { type Done, publish } from "./publish.ts";
import { keysOf } from "./save.ts";
import { openCourse } from "./view.ts";

export const KEEP_DAYS = 90;
export const KEEP_VERSIONS = 100;
type Log = { ver: number; at: string; by_id: string; note: string; lines_json: string };

/** 一頁 20 版，新的在前。最舊的那一列＝有紀錄之前的樣子，也可以恢復。 */
export async function versionsOf(c: Ctx, id: string, after: number): Promise<{ items: Version[]; next: string | null }> {
  const { cur } = await openCourse(c, id);
  const list = await rows<Log>(c.db, "SELECT ver, at, by_id, note, lines_json FROM course_edits WHERE course_id = ? AND ver < ? ORDER BY ver DESC LIMIT 21", id, after || cur.ver + 1);
  const people = await c.roster.cards([...new Set(list.map((r) => r.by_id).filter(Boolean))]).catch(() => new Map());
  const page = list.slice(0, 20);
  const items = page.map((r): Version => ({ ver: r.ver, at: r.at, by: r.by_id === "system" ? "自動加入" : (people.get(r.by_id)?.name ?? ""), note: r.note, lines: parse<string[]>(r.lines_json, []), now: r.ver === cur.ver }));
  const last = page.at(-1);
  if (list.length <= 20 && (last ? last.ver > 1 : !after)) items.push({ ver: last ? last.ver - 1 : cur.ver, at: "", by: "", note: "最早留下來的樣子", lines: [], now: !last });
  return { items, next: list.length > 20 ? String(last!.ver) : null };
}

/** 第幾版的樣子；太舊、紀錄已經清掉的回 404。 */
async function docAt(b: Base, cur: Loaded, ver: number): Promise<StudioDoc> {
  if (ver === cur.ver) return cur.doc;
  const list = await rows<{ ver: number; edits_json: string }>(b.db, "SELECT ver, edits_json FROM course_edits WHERE course_id = ? AND ver > ? ORDER BY ver DESC", cur.id, ver);
  if (!Number.isInteger(ver) || ver < 1 || ver > cur.ver || list.length !== cur.ver - ver) return notFound("這一版");
  return list.reduce((d, r) => apply(d, invert(parse<Edits>(r.edits_json, {}))), cur.doc);
}
/** 已經不在的圖片、檔案（刪掉超過 30 天）。 */
async function goneKeys(b: Base, cur: Loaded, doc: StudioDoc): Promise<Set<string>> {
  const have = new Set(keysOf(cur.doc));
  const ask = [...new Set(keysOf(doc))].filter((k) => !have.has(k));
  const gone = new Set<string>();
  for (let i = 0; i < ask.length; i += 20) await Promise.all(ask.slice(i, i + 20).map(async (k) => void ((await b.env.MEDIA.head(k)) || gone.add(k))));
  return gone;
}
function withoutKeys(doc: StudioDoc, gone: ReadonlySet<string>): StudioDoc {
  if (!gone.size) return doc;
  const ok = (k: string | null) => (k && gone.has(k) ? null : k);
  return {
    ...doc,
    course: { ...doc.course, edm: ok(doc.course.edm), cover: ok(doc.course.cover), posters: doc.course.posters.filter((k) => !gone.has(k)) },
    blocks: Object.fromEntries(Object.entries(doc.blocks).map(([k, b]) => [k, { ...b, cover: ok(b.cover), poster: ok(b.poster) }])),
    lessons: Object.fromEntries(
      Object.entries(doc.lessons).map(([k, l]): [string, LessonDoc] => {
        const sound = audioKey(l.media);
        return [k, { ...l, cover: ok(l.cover), media: sound && gone.has(sound) ? null : l.media, files: l.files.filter((f) => !f.key || !gone.has(f.key)), sys: l.sys && { ...l.sys, still: ok(l.sys.still) } }];
      }),
    ),
  };
}
export async function versionAt(c: Ctx, id: string, ver: number): Promise<OldVersion> {
  const { cur } = await openCourse(c, id);
  const doc = await docAt(c, cur, ver);
  const gone = await goneKeys(c, cur, doc);
  const want = [...new Set(Object.values(doc.lessons).flatMap((l) => (l.media && !cur.media[l.media] ? [l.media] : [])))];
  const more = want.length ? await rows<Record<string, string | number | null>>(c.db, "SELECT * FROM media WHERE id IN (SELECT value FROM json_each(?))", JSON.stringify(want)) : [];
  return { ver, doc: withoutKeys(doc, gone), media: { ...cur.media, ...Object.fromEntries(more.map((r) => [String(r.id), mediaInfo(r)])) }, missing: gone.size };
}
/** 已經在別張卡的教材（回收桶裡的卡也算）。 */
const elsewhere = async (b: Base, id: string, doc: StudioDoc): Promise<Set<string>> =>
  new Set((await rows<{ id: string }>(b.db, "SELECT id FROM lessons WHERE id IN (SELECT value FROM json_each(?)) AND course_id <> ?", JSON.stringify(Object.keys(doc.lessons)), id)).map((r) => r.id));
/** 教材後來搬到別張卡、或系列品牌已經刪掉：不能把別張卡的東西搶回來，另外放一份新的；指到不存在的拿掉。 */
function fit(cat: Catalog, cur: Loaded, doc: StudioDoc, owner: boolean, away: ReadonlySet<string>): StudioDoc {
  const course = { ...doc.course, status: cur.doc.course.status };
  // 系列、專區、網址只有杜杜龍能改：別人恢復舊版本時，這幾項維持現在的。
  if (!owner) for (const k of OWNER_FIELDS) (course as Record<string, unknown>)[k] = cur.doc.course[k as "url"];
  if (!cat.series.has(course.series)) course.series = cur.doc.course.series;
  course.brands = course.brands.filter((x) => cat.brands.has(x));
  const swap = new Map<string, string>();
  for (const l of Object.values(doc.lessons)) if (away.has(l.id)) swap.set(l.id, newId("l"));
  const lessons = Object.fromEntries(Object.values(doc.lessons).map((l) => [swap.get(l.id) ?? l.id, swap.has(l.id) ? { ...l, id: swap.get(l.id)!, files: l.files.map((f) => ({ ...f, id: newId("f") })) } : l]));
  const blocks = Object.fromEntries(Object.entries(doc.blocks).map(([k, b]) => [k, { ...b, brands: b.brands.filter((x) => cat.brands.has(x)), link: b.link && cat.blocks.has(b.link) ? b.link : null }]));
  return { course, blocks, lessons, order: doc.order.map((x) => swap.get(x) ?? x) };
}
/** 恢復到第幾版。上架狀態維持現在的（恢復內容不會讓下架的卡忽然上架）。 */
export async function restore(c: Ctx, id: string, ver: number): Promise<{ done: Done; undo: UndoInfo | null; missing: number }> {
  const { d, cur } = await openCourse(c, id);
  const old = await docAt(c, cur, ver);
  const gone = await goneKeys(c, cur, old);
  const doc = withoutKeys(old, gone);
  const log = await rows<{ at: string }>(c.db, "SELECT at FROM course_edits WHERE course_id = ? AND ver = ?", id, ver);
  const note = log[0] ? `恢復到 ${iso(Date.parse(log[0].at) + 8 * 3_600_000).slice(5, 16).replace("T", " ").replace("-", "/")} 的樣子` : "恢復到最早留下來的樣子";
  const [cat, away] = await Promise.all([c.catalog(), elsewhere(c, id, doc)]);
  const { done, undo } = await publish(c, [{ id, as: "server", quiet: true, note, make: (now) => ({ doc: fit(cat, now!, doc, d.me.roles.some((r) => r.role === "super_admin"), away) }) }], "已恢復");
  return { done: done[0]!, undo, missing: gone.size };
}
/** 太舊的紀錄清掉：一次最多 200 張卡，做不完明天再做。 */
export async function sweepVersions(b: Base): Promise<number> {
  const old = await b.db.prepare(`DELETE FROM course_edits WHERE at < ?`).bind(iso(b.ms - KEEP_DAYS * 86_400_000)).run();
  const many = await rows<{ course_id: string; top: number }>(b.db, "SELECT course_id, MAX(ver) top FROM course_edits GROUP BY course_id HAVING COUNT(*) > ? LIMIT 90", KEEP_VERSIONS);
  if (many.length) await b.db.batch(many.map((r) => st(b.db, "DELETE FROM course_edits WHERE course_id = ? AND ver <= ?", r.course_id, r.top - KEEP_VERSIONS)));
  return (old.meta.changes ?? 0) + many.length;
}
