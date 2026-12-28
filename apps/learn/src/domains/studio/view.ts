/** 打開編輯：這張卡全部可以改的東西，加上「誰可以改什麼、哪些被系列固定住、已經有幾個人報名」。 */
import { type BlockDoc, type FileDoc, type LessonDoc, type StudioCourse, type StudioDoc, blankDoc, googleFile, kindOfUrl, studioId } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { Block } from "../catalog/types.ts";
import { type Loaded, loadCourse } from "./load.ts";
import { type Desk, canOf, canOpen, deskOf, locksOf, settle, specialsOf, unsortedOf } from "./rules.ts";
import { type Template, fromTemplate } from "./template.ts";

const linkedOf = (d: Desk, doc: StudioDoc): StudioCourse["linked"] => {
  const show = (b: Block) => ({ course: { id: b.course.id, title: b.course.title, path: b.course.path }, title: b.title, lessons: b.lessons.map((l) => ({ id: l.id, title: l.title })) });
  return Object.fromEntries(Object.values(doc.blocks).flatMap((b) => (b.link && d.cat.blocks.has(b.link) ? [[b.link, show(d.cat.blocks.get(b.link)!)] as const] : [])));
};
const usedBy = (d: Desk, doc: StudioDoc): StudioCourse["usedBy"] => {
  const out: StudioCourse["usedBy"] = {};
  for (const b of d.cat.blocks.values()) if (b.link && doc.blocks[b.link.id]) (out[b.link.id] ??= []).push({ id: b.course.id, title: b.course.title, path: b.course.path });
  return out;
};
/** 連到 Google 雲端的檔案多大（連結本身不存大小）。 */
const sizesOf = (d: Desk, doc: StudioDoc): StudioCourse["sizes"] =>
  Object.fromEntries(Object.values(doc.lessons).flatMap((l) => l.files.flatMap((f) => ((id) => (id && d.cat.sizes.has(id) ? [[id, d.cat.sizes.get(id)!] as const] : []))(f.kind === "link" ? googleFile(f.url)?.id : null))));
export async function viewOf(c: Ctx, d: Desk, cur: Loaded): Promise<StudioCourse> {
  const [people, count] = await Promise.all([
    c.roster.cards([...new Set([cur.by, cur.editedBy].filter(Boolean))]).catch(() => new Map()),
    row<{ n: number }>(c.db, "SELECT COUNT(*) n FROM enrollments WHERE course_id = ?", cur.id),
  ]);
  const name = (id: string) => (id === "system" ? "自動加入" : (people.get(id)?.name ?? ""));
  return {
    id: cur.id, no: cur.no, ver: cur.ver, path: d.cat.courses.get(cur.id)?.path ?? `/course/${cur.no}`, doc: cur.doc, media: cur.media, sizes: sizesOf(d, cur.doc), linked: linkedOf(d, cur.doc), usedBy: usedBy(d, cur.doc),
    can: canOf(d, cur.id), locked: locksOf(d.cat, cur.doc.course.series).why, special: specialsOf(d, cur.doc), enrolled: count?.n ?? 0,
    made: { by: name(cur.by), at: cur.createdAt }, edited: cur.editedAt ? { by: name(cur.editedBy), at: cur.editedAt } : null,
  };
}
/** 可以打開的卡；沒有權限、找不到直接回錯誤。 */
export async function openCourse(c: Ctx, id: string): Promise<{ d: Desk; cur: Loaded }> {
  const [d, cur] = await Promise.all([deskOf(c), loadCourse(c, id)]);
  if (!cur || cur.trashed) return notFound("這張卡");
  if (!canOpen(canOf(d, id))) return fail(403, "forbidden", "你沒有編輯這張卡的權限");
  return { d, cur };
}

/** 新增一張卡：先帶好預設值（系列範本、自己的中心）；copy＝從這一張複製（建立下一梯次）。還沒按發布前不會存。 */
export async function blankCourse(c: Ctx, o: { series?: string; brand?: string; copy?: string; kind?: string; /** 從哪一個中心頁按的＋：主辦單位先帶它。 */ unit?: string }): Promise<StudioCourse> {
  const d = await deskOf(c);
  const can = canOf(d, null);
  if (!can.course) return fail(403, "forbidden", "你沒有新增課程的權限");
  let doc = blankDoc();
  let media: StudioCourse["media"] = {};
  if (o.copy) {
    const { cur } = await openCourse(c, o.copy);
    doc = copyOf(cur.doc);
    media = Object.fromEntries(Object.entries(cur.media).filter(([k]) => !k.startsWith("r2:")));
  } else {
    if (o.kind === "list") doc.course = { ...doc.course, kind: "list" };
    const s = d.cat.series.get(o.series ?? "");
    if (s && can.owner) {
      const t = await row<{ template_json: string }>(c.db, "SELECT template_json FROM series WHERE id = ?", s.id);
      doc.course = { ...doc.course, ...fromTemplate(parse<Template>(t?.template_json, {})), series: s.id, kind: s.courses.length && s.courses.every((x) => x.kind === "list") ? "list" : doc.course.kind };
    }
    const b = d.cat.brands.get(o.brand ?? "");
    if (b) doc.course = { ...doc.course, brands: [b.id] };
    const u = d.units.find((x) => x.id === o.unit);
    // 總部從中心頁按的：主辦單位是那個中心（其他人 settle 本來就帶自己的中心）。
    if (u) doc.course = { ...doc.course, hosts: [{ unit: u.id, name: u.name }] };
  }
  if (!can.owner) doc.course = { ...doc.course, series: unsortedOf(d.cat)?.id ?? "", head: "courses", url: "" };
  doc = settle(d, null, doc);
  return { id: "", no: 0, ver: 0, path: "", doc, media, sizes: sizesOf(d, doc), linked: linkedOf(d, doc), usedBy: {}, can, locked: locksOf(d.cat, doc.course.series).why, special: specialsOf(d, doc), enrolled: 0, made: null, edited: null };
}
/** 從 Google 雲端搬進來的檔案，複製時先回到原本的連結（新的一張要不要搬，另外選）。 */
const asLink = (f: FileDoc): FileDoc => ({ ...f, id: studioId("f"), ...(f.kind === "file" ? { kind: "link", type: kindOfUrl(new URL(f.url!)), key: null, hash: null, size: 0, mime: "" } : {}) });
/** 複製：基本資料和教材的架構照舊；日期、早鳥、EDM、封面、附件、聲音檔不帶（那些是上一梯次的）。 */
export function copyOf(doc: StudioDoc): StudioDoc {
  const ids = new Map<string, string>();
  const fresh = (kind: "b" | "l", id: string) => ids.get(id) ?? (ids.set(id, studioId(kind)), ids.get(id)!);
  const blocks: Record<string, BlockDoc> = {};
  for (const b of Object.values(doc.blocks)) blocks[fresh("b", b.id)] = { ...b, id: fresh("b", b.id) };
  const lessons: Record<string, LessonDoc> = {};
  for (const { sys: _, ...l } of Object.values(doc.lessons)) {
    const id = fresh("l", l.id);
    lessons[id] = { ...l, id, media: l.media?.startsWith("r2:") ? null : l.media, on: null, cover: null, files: l.files.filter((f) => f.kind === "link" || f.url).map(asLink) };
  }
  const order = doc.order.map((x) => (x.startsWith("#") ? (blocks[ids.get(x.slice(1)) ?? ""] ? `#${ids.get(x.slice(1))}` : x) : ids.get(x)!));
  return { course: { ...doc.course, listType: "mixed", title: `${doc.course.title}（複製）`, status: "published", starts: null, ends: null, early: null, edm: null, cover: null, rect: null, viewY: 0, url: "", seriesHidden: false, inDepot: false, ownFiles: false }, blocks, lessons, order };
}
