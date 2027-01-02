/** 看：首頁（標籤、資料夾、總數）、一頁一頁的檔案、一個檔案的紀錄；打開和下載。 */
import {
  type ChatPeer, DEPOT_SORTS, DEPOT_TYPES, type DepotAbout, type DepotFiles, type DepotHome, type DepotList, type DepotLog, type DepotSort, type DepotTag, type DepotType, LOOSE, RESTING, clip, dropFillers, listFolder, logSay, tagPath, isSuper, wordsOf,
} from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { rows } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { peer1, peersOf } from "../chat/people.ts";
import { type Doc, bookDoc } from "../find/docs.ts";
import { search } from "../find/match.ts";
import { wordGroups } from "../find/words.ts";
import { rawUrl } from "../locker/raw.ts";
import { pathTo, toFolder } from "../locker/rows.ts";
import { mustSave, type OpenedFile, openFile } from "../media/dl.ts";
import { isNas, nasUp } from "../media/nas.ts";
import { followOf } from "../social/follow.ts";
import { lessonPath } from "../social/talk.ts";
import { countUp } from "./count.ts";
import { insideOf } from "./inside.ts";
import { type Item, type Looks, type Shelf, looksOf, saveOf, shelfOf, toFiles } from "./items.ts";
import type { Tag, TagBook } from "./tags.ts";
import { versionsOf } from "./versions.ts";
import { belongOf } from "../catalog/where.ts";

const PAGE = 60;
/** 算在數字裡的：只有管理員看得到的不算，其他的不管這個人打不打得開都算，每個人看到的數字才一樣。 */
export const counted = (x: Item): boolean => x.own?.level !== "private";
export const toTag = (t: Tag, n: number): DepotTag => ({ no: t.no, kind: t.kind, ref: t.ref, name: t.name, emoji: t.emoji, path: t.path, pic: t.pic, bg: t.bg, n });
export function countTags(items: readonly Item[]): Map<number, number> {
  const n = new Map<number, number>();
  for (const x of items) for (const no of x.tags) n.set(no, (n.get(no) ?? 0) + 1);
  return n;
}
/** 資料夾裡（含底下每一層）有幾個。 */
function countFolders(s: Shelf, items: readonly Item[]): Map<string, number> {
  const n = new Map<string, number>();
  const above = new Map(s.folders.map((f) => [f.id, pathTo(s.folders, f.id).map((x) => x.id)]));
  for (const x of items) for (const f of above.get(x.folder) ?? []) n.set(f, (n.get(f) ?? 0) + 1);
  return n;
}
/** 空的資料夾、設成只有管理員的，只有可以整理的人看得到。 */
function foldersFor(s: Shelf, look: Looks & { eyes: { listed: (x: Shelf["folders"][number]) => boolean }; edit: boolean }, items: readonly Item[]) {
  const n = countFolders(s, items);
  return s.folders.filter((f) => look.edit || (look.eyes.listed(f) && n.has(f.id))).map((f) => toFolder(f, n.get(f.id)));
}

/** 清單變成的資料夾：只列他看得到裡面至少一個的。 */
function listsFor(s: Shelf, look: Looks, items: readonly Item[]): DepotList[] {
  const n = new Map<string, number>();
  const seen = new Set<string>();
  for (const x of items)
    for (const id of new Set(x.uses.flatMap((u) => (u.l.course.inDepot ? [u.l.course.id] : [])))) {
      n.set(id, (n.get(id) ?? 0) + 1);
      if (!seen.has(id) && look(x)) seen.add(id);
    }
  return [...seen].map((id) => s.cat.courses.get(id)!).map((k) => ({ id: listFolder(k.id), name: k.title, n: n.get(k.id)!, path: k.path })).sort((a, z) => a.name.localeCompare(z.name, "zh-Hant", { numeric: true }));
}

/** GET /depot */
export async function home(c: Ctx): Promise<DepotHome> {
  const s = await shelfOf(c);
  const look = await looksOf(c, s);
  const items = s.items.filter(look.edit ? () => true : counted);
  const n = countTags(items);
  return {
    total: items.length, tags: s.tags.list.filter((t) => n.has(t.no)).map((t) => toTag(t, n.get(t.no)!)), folders: foldersFor(s, look, items), lists: listsFor(s, look, items), edit: look.edit,
    ...(look.edit ? { loose: items.filter((x) => !x.tags.size).length } : {}),
  };
}

const newest = (a: Item, z: Item): number => (a.at < z.at ? 1 : a.at > z.at ? -1 : a.name.localeCompare(z.name, "zh-Hant", { numeric: true }));
const ORDER: Record<DepotSort, (a: Item, z: Item) => number> = {
  new: newest,
  old: (a, z) => newest(z, a),
  name: (a, z) => a.name.localeCompare(z.name, "zh-Hant", { numeric: true }),
  size: (a, z) => z.size - a.size,
  hot: (a, z) => z.views + z.downloads - (a.views + a.downloads) || newest(a, z),
};
const isSort = (v: string | null): v is DepotSort => DEPOT_SORTS.some((x) => x.key === v);
const isType = (v: string | null): v is DepotType => DEPOT_TYPES.some((x) => x.key === v);

/** 每個檔案整理成幾段文字：檔名最重要，再來是標籤、哪一堂、誰分享的、備註。 */
const docOf = (tags: TagBook, x: Item): Doc & { item: Item } => {
  const on = x.uses.flatMap((u) => [u.l.title, u.l.course.title, belongOf(u.l.course), ...u.l.people.map((p) => p.person.name)]);
  const more = x.uses.flatMap((u) => [...u.l.words, ...u.l.course.hosts.map((h) => h.name)]);
  return { ...bookDoc(x.id, [x.name], [...[...x.tags].map((no) => tags.at(no)?.name), ...on, x.note, x.own?.url, ...more], x.at.slice(0, 10)), item: x };
};
async function find(c: Ctx, s: Shelf, items: readonly Item[], q: string): Promise<{ how: DepotFiles["how"]; items: Item[] }> {
  const words = wordsOf(dropFillers(clip(q.normalize("NFKC").replace(/\s+/g, " ").trim(), 60)));
  if (!words.length) return { how: "exact", items: [...items] };
  const [set, groups] = await Promise.all([c.settings("search"), wordGroups(c)]);
  const found = search(items.map((x) => docOf(s.tags, x)), words, groups, set);
  return { how: found.how, items: found.hits.map((h) => (h.d as Doc & { item: Item }).item) };
}

/** GET /depot/files?tag=&folder=&type=&sort=&q=&after=&src= */
export async function files(c: Ctx): Promise<DepotFiles> {
  const s = await shelfOf(c);
  const look = await looksOf(c, s);
  const [key, dir, q] = [c.q("tag") ?? "", c.q("folder") ?? "", (c.q("q") ?? "").trim()];
  const type = isType(c.q("type")) ? (c.q("type") as DepotType) : "all";
  const tag = key && key !== LOOSE ? (s.tags.find(key) ?? notFound("這個標籤")) : undefined;
  if (key === LOOSE && !look.edit) return fail(403, "forbidden", "只有管理員可以看還沒分類的檔案");
  const ofList = dir.startsWith("c:") ? (s.cat.courses.get(dir.slice(2)) ?? notFound("這個資料夾")) : undefined;
  if (ofList && !ofList.inDepot) return notFound("這個資料夾");
  const folder = dir && !ofList ? (s.folders.find((f) => f.id === dir) ?? notFound("這個資料夾")) : undefined;
  if (folder && !look.edit && !look.eyes.listed(folder)) return notFound("這個資料夾");
  let list = s.items.filter((x) => look(x) && (!tag || x.tags.has(tag.no)) && (key !== LOOSE || !x.tags.size));
  // 打開資料夾只看這一層的；在資料夾裡搜尋時，底下每一層都找。
  if (folder) list = list.filter((x) => (q ? pathTo(s.folders, x.folder).some((f) => f.id === folder.id) : x.folder === folder.id));
  if (ofList) list = list.filter((x) => x.uses.some((u) => u.l.course === ofList));
  const found = q ? await find(c, s, list, q) : null;
  const inText = new Map<Item, string>();
  if (found) {
    const inside = await insideOf(c, q);
    const had = new Set(found.items);
    for (const x of list) if (!had.has(x) && !look(x)?.lock) { const text = inside(x); if (text) inText.set(x, text); }
    // 檔名只是「接近」的，排在裡面真的寫到的後面。
    list = found.how === "exact" ? [...found.items, ...inText.keys()] : [...inText.keys(), ...found.items];
    if (inText.size) found.how = "exact";
  }
  // 超級管理員分辨用：有幾個放在 NAS，可以只看那些。
  const mark = !!c.viewer && isSuper(c.viewer);
  const nas = mark ? list.filter((x) => isNas(x.key)).length : 0;
  if (mark && c.q("src") === "nas") list = list.filter((x) => isNas(x.key));
  const types: DepotFiles["types"] = { all: list.length };
  for (const x of list) types[x.type] = (types[x.type] ?? 0) + 1;
  if (type !== "all") list = list.filter((x) => x.type === type);
  // 搜尋的結果照「像不像」排；自己選了排法才照選的。
  const sort = isSort(c.q("sort")) ? (c.q("sort") as DepotSort) : found ? null : "new";
  if (sort) list = [...list].sort(ORDER[sort]);
  const from = c.qn("after", 0, 0, 1e6);
  const part = list.slice(from, from + PAGE);
  const items = (await toFiles(c, s, look, part)).map((f, i) => (inText.has(part[i]!) ? { ...f, inText: inText.get(part[i]!)! } : f));
  const sub = tag && (tag.kind === "brand" ? { kind: "brand" as const, id: tag.ref } : { kind: "tag" as const, id: String(tag.no) });
  return {
    items, next: from + PAGE < list.length ? String(from + PAGE) : null, total: list.length, types, ...(nas ? { nas } : {}),
    ...(tag && sub ? { tag: { ...toTag(tag, countTags(s.items.filter(counted)).get(tag.no) ?? 0), slug: tag.row.slug, follow: (await followOf(c, c.viewer?.id ?? null, sub.kind, sub.id)).follow, sub } } : {}),
    ...(ofList ? { way: [{ id: dir, name: ofList.title }] } : {}),
    ...(folder ? { way: pathTo(s.folders, folder.id).map(({ id, name }) => ({ id, name })) } : {}), ...(found ? { how: list.length ? found.how : "none" } : {}),
  };
}

/** 網址上的那一個：看得到才給。 */
export async function itemHere(c: Ctx, id = c.params["id"]!): Promise<{ s: Shelf; x: Item; look: Awaited<ReturnType<typeof looksOf>> }> {
  const s = await shelfOf(c);
  const x = s.byId.get(id) ?? notFound("這個檔案");
  const look = await looksOf(c, s);
  return look(x) ? { s, x, look } : look.eyes.unsure ? fail(503, "identity_busy", "會員中心暫時沒有回應，請稍後再試一次") : notFound("這個檔案");
}
/** GET /depot/files/:id：哪裡在用、以前的版本、誰改了什麼。 */
export async function about(c: Ctx): Promise<DepotAbout> {
  const { s, x, look } = await itemHere(c);
  // 教材裡用「連結」貼了這個檔案頁的也算在用：刪掉以前要看得到。
  const linked = x.own ? s.cat.list.flatMap((k) => k.lessons.filter((l) => l.files.some((f) => f.url?.includes(`/f/${x.id}`)))) : [];
  const used = [...x.uses.map((u) => u.l), ...linked];
  const [[file], by, versions, log] = await Promise.all([toFiles(c, s, look, [x]), ownerOf(c, x), x.own ? versionsOf(c, x.id) : [], logOf(c, x.ids)]);
  const who = await peersOf(c, versions.map((v) => v.by_id));
  return {
    file: file!, by, log,
    uses: used.map((l) => ({ title: l.title, course: l.course.title, path: lessonPath(l) })),
    // 換回舊版以後，那一版就是現在的：不用再列。
    versions: versions.filter((v) => v.file_key !== x.key || (!v.file_key && v.url !== x.own?.url)).map((v) => ({ v: v.v, name: v.name, size: v.bytes, at: v.created_at, by: who.get(v.by_id)?.name ?? "" })),
  };
}
async function ownerOf(c: Ctx, x: Item): Promise<ChatPeer | null> {
  const id = x.own?.by_id ?? (await rows<{ by_id: string }>(c.db, "SELECT by_id FROM attachments WHERE id = ?", x.id))[0]?.by_id;
  return id ? peer1(c, id) : null;
}
export type LogRaw = { id: number; at: string; by_id: string; action: string; kind: string; target_id: string; detail: string };
/** 操作紀錄 → 看得懂的一行。 */
export async function sayLog(c: Ctx, list: readonly LogRaw[]): Promise<DepotLog[]> {
  const who = await peersOf(c, list.map((r) => r.by_id));
  return list.map((r) => ({ id: r.id, at: r.at, by: r.by_id ? who.get(r.by_id)!.name : "系統", say: logSay(r.action, r.kind), detail: r.detail, file: r.target_id, name: "" }));
}
const logOf = async (c: Ctx, ids: readonly string[]): Promise<DepotLog[]> =>
  sayLog(c, await rows<LogRaw>(c.db, "SELECT a.id, a.at, a.by_id, a.action, a.kind, a.target_id, a.detail FROM json_each(?) j CROSS JOIN audit a ON a.kind = 'file' AND a.target_id = j.value ORDER BY a.id DESC LIMIT 50", JSON.stringify(ids)));

/** POST /depot/files/:id/open { play? }：play＝在畫面裡看；不寫＝下載（算一次下載）。直接放進來的連結給原本的網址。 */
export async function open(c: Ctx): Promise<OpenedFile> {
  const { x, look } = await itemHere(c);
  const { lock, use } = look(x)!;
  if (lock) return fail(c.viewer ? 403 : 401, "locked", lock.text, { why: lock.why });
  const play = (await c.body<{ play?: boolean }>()).play === true;
  if (!play && x.key) mustSave(saveOf(look, x, use));
  if (isNas(x.key) && !(await nasUp(c, true))) return fail(503, "resting", RESTING);
  if (x.own) {
    if (!x.own.file_key) return { url: x.own.url!, name: x.name, type: "", size: 0 };
    // 公開的檔案訪客也打得開：沒有會員可以記名，直接給有期限的網址。
    if (!c.viewer) {
      c.after(countUp(c.db, x.id, play ? "views" : "downloads"), "看過次數");
      return { url: (await rawUrl(c.env, x.own.file_key, { name: x.name, download: !play }))!, name: x.name, type: x.own.mime, size: x.size };
    }
    // 下載的次數由下載那一支記（media/dl.ts）；在畫面裡看的這裡記。
    const got = await openFile(c, { id: x.id, key: x.own.file_key, name: x.name, size: x.size, type: x.own.mime }, play);
    if (play) c.after(countUp(c.db, x.id, "views"), "看過次數");
    return got;
  }
  const { l, f } = use!;
  if (!f.key) {
    c.after(countUp(c.db, f.id, "views"), "看過次數");
    return { url: f.url!, name: f.name, type: "", size: 0 };
  }
  const got = await openFile(c, { id: f.id, key: f.key, name: f.name, size: f.size, type: f.contentType, course: l.course.id }, play);
  if (play) c.after(countUp(c.db, f.id, "views"), "看過次數");
  return got;
}

/** GET /depot/tags：貼標籤時可以選的全部標籤（沒有檔案的也列）。 */
export async function tagList(c: Ctx): Promise<{ items: DepotTag[] }> {
  const s = await shelfOf(c);
  const n = countTags(s.items);
  return { items: s.tags.list.map((t) => ({ ...toTag(t, n.get(t.no) ?? 0), path: tagPath(t.row) })) };
}
