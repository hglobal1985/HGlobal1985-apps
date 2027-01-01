/**
 * 中心相簿和活動海報的整理（杜杜龍 2026-12-31：兩邊同一套，比照 LINE 雲頻道長按後的工具列）：開資料夾、改名、誰看得到、搬移、排順序、一次刪很多張。
 * 按了就生效，都可以復原。能改中心頁的人才能整理；只能傳的人（小編）刪得掉自己傳的。
 */
import { CENTER_ALBUM_NAME, CENTER_ALBUMS_MAX, type CenterAlbum, PHOTO_SCOPES, type PhotoScope, realDay } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, type Undos, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { orderPhotos, putBackPhotos, unorderPhotos, wholePhotos } from "../albums/photos.ts";
import { dropImages } from "../media/store.ts";
import { bookOf } from "./data.ts";
import { mustEdit } from "./edit.ts";
import { canAddPhoto, canEditCenter } from "./may.ts";
import { centerUnit } from "./page.ts";

type Use = "cover" | "edm";
type Row = { id: string; unit_id: string; title: string; scope: PhotoScope; use: Use; pos: number; by_id: string; created_at: string; cover_id: string | null; off_cover: number };
const ROW = "id, unit_id, title, scope, use, pos, by_id, created_at, cover_id, off_cover";
/** 改以前的樣子：相簿整列、照片放在哪一本、叫什麼、給誰看、排第幾、哪一天、放不放進中心封面。 */
type Was = { albums: Row[]; gone: string[]; photos: { id: string; album_id: string | null; title: string; scope: PhotoScope; pos: number; by_hand: number; day: string | null; off_cover: number; must_cover: number }[] };
const WAS = "id, album_id, title, scope, pos, by_hand, day, off_cover, must_cover";
/** 一次最多動幾張：和手機上全選一次能選的一樣多。 */
const AT_ONCE = 500;

const titleOf = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/[\u0000-\u001f]+/g, " ").replace(/\s+/g, " ").trim().slice(0, n) : "");
const scopeOf = (v: unknown): PhotoScope => (PHOTO_SCOPES.includes(v as PhotoScope) ? (v as PhotoScope) : fail(400, "bad_scope", "請選誰看得到"));
const IN = "IN (SELECT value FROM json_each(?))";
/** 「中心封面不顯示」：true／false；沒給＝不改。 */
const offOf = (v: unknown): number | undefined => (v === undefined ? undefined : v === true ? 1 : 0);
const albumRow = (c: Ctx, unit: string, id: string | undefined): Promise<Row> =>
  rows<Row>(c.db, `SELECT ${ROW} FROM center_albums WHERE id = ? AND unit_id = ?`, id ?? "", unit).then((r) => r[0] ?? notFound("這一本相簿"));
const albumsIn = (c: Ctx, unit: string, ids: readonly string[]): Promise<Row[]> =>
  ids.length ? rows<Row>(c.db, `SELECT ${ROW} FROM center_albums WHERE unit_id = ? AND id ${IN}`, unit, JSON.stringify(ids)) : Promise.resolve([]);
/** 這幾本裡面的照片。 */
const inAlbums = (c: Ctx, ids: readonly string[]): Promise<Was["photos"]> => (ids.length ? rows(c.db, `SELECT ${WAS} FROM photos WHERE kind = 'center' AND album_id ${IN}`, JSON.stringify(ids)) : Promise.resolve([]));
/** 存好、留下復原。 */
async function save(c: Ctx, unit: string, what: string, label: string, was: Partial<Was>, list: Stmt[]): Promise<UndoInfo> {
  const back = undoable(c, "centers.album", label, { albums: [], gone: [], photos: [], ...was } satisfies Was);
  await write(c.db, [...list, audit(c, what, "center", unit, label), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return back.undo;
}
const same = (list: readonly CenterAlbum[], use: Use, title: string, not = ""): boolean => list.some((a) => a.id !== not && (a.use ?? "cover") === use && a.title === title);
const sideOf = (v: unknown): Use => (v === "edm" ? "edm" : "cover");

/** { title, scope?, use?, ids? }＝開一本；use＝edm 是活動海報那一邊的；ids＝選好的這幾張直接放進去。 */
export async function addAlbum(c: Ctx): Promise<{ album: CenterAlbum; undo: UndoInfo }> {
  const u = await mustEdit(c);
  const b = await c.body<{ title?: unknown; scope?: unknown; use?: unknown; ids?: unknown }>();
  const use = sideOf(b.use);
  const title = titleOf(b.title, CENTER_ALBUM_NAME) || fail(400, "no_name", "請填相簿的名稱");
  const had = (await bookOf(c)).albums[u.id] ?? [];
  if (had.length >= CENTER_ALBUMS_MAX) return fail(400, "too_many", `一個中心最多 ${CENTER_ALBUMS_MAX} 本相簿`);
  if (same(had, use, title)) return fail(409, "same_name", "已經有一本同名的相簿");
  const album: CenterAlbum = { id: newId("ca"), title, scope: b.scope === undefined ? "all" : scopeOf(b.scope), ...(use === "edm" ? { use } : {}) };
  const photos = b.ids === undefined ? [] : await photosIn(c, u.id, idsOf(b.ids), use);
  const undo = await save(c, u.id, "center.album.add", photos.length ? `已把 ${photos.length} 張放進「${title}」` : `已新增「${title}」`, { gone: [album.id], photos }, [
    st(c.db, "INSERT INTO center_albums (id, unit_id, title, scope, pos, by_id, created_at, use) VALUES (?1, ?2, ?3, ?4, COALESCE((SELECT MIN(pos) FROM center_albums WHERE unit_id = ?2), 1) - 1, ?5, ?6, ?7)", album.id, u.id, title, album.scope, c.me.id, c.now, use),
    ...(photos.length ? [st(c.db, `UPDATE photos SET album_id = ?, by_hand = 0 WHERE id ${IN}`, album.id, JSON.stringify(photos.map((p) => p.id)))] : []),
  ]);
  return { album, undo };
}
/** { title }＝改名；{ scope }＝誰看得到、{ off }＝放不放進中心封面，裡面的照片一起改；{ cover }＝挑哪一張當封面（空的＝最前面那一張）。 */
export async function fixAlbum(c: Ctx): Promise<{ undo: UndoInfo }> {
  const u = await mustEdit(c);
  const [b, a] = await Promise.all([c.body<{ title?: unknown; scope?: unknown; off?: unknown; cover?: unknown }>(), albumRow(c, u.id, c.params.aid)]);
  const title = b.title === undefined ? a.title : titleOf(b.title, CENTER_ALBUM_NAME) || fail(400, "no_name", "請填相簿的名稱");
  if (title !== a.title && same((await bookOf(c)).albums[u.id] ?? [], a.use, title, a.id)) return fail(409, "same_name", "已經有一本同名的相簿");
  const scope = b.scope === undefined ? null : scopeOf(b.scope);
  const off = offOf(b.off);
  const inner = scope || off !== undefined || b.cover ? await inAlbums(c, [a.id]) : [];
  const cover = b.cover === undefined ? a.cover_id : b.cover ? (inner.find((p) => p.id === b.cover) ?? notFound("這張照片")).id : null;
  const undo = await save(c, u.id, "center.album.fix", b.cover ? `已換「${title}」的封面` : "已儲存", { albums: [a], photos: scope || off !== undefined ? inner : [] }, [
    st(c.db, "UPDATE center_albums SET title = ?, scope = ?, off_cover = ?, cover_id = ? WHERE id = ?", title, scope ?? a.scope, off ?? a.off_cover, cover, a.id),
    ...(scope ? [st(c.db, "UPDATE photos SET scope = ? WHERE kind = 'center' AND album_id = ?", scope, a.id)] : []),
    ...(off !== undefined ? [st(c.db, `UPDATE photos SET off_cover = ?${off ? ", must_cover = 0" : ""} WHERE kind = 'center' AND album_id = ?`, off, a.id)] : []),
  ]);
  return { undo };
}
/** 刪掉一本：裡面的照片不會刪，回到最外面。 */
export async function removeAlbum(c: Ctx): Promise<{ undo: UndoInfo }> {
  const u = await mustEdit(c);
  const a = await albumRow(c, u.id, c.params.aid);
  return {
    undo: await save(c, u.id, "center.album.remove", `已刪除「${a.title}」，照片都還在`, { albums: [a], photos: await inAlbums(c, [a.id]) }, [
      st(c.db, "DELETE FROM center_albums WHERE id = ?", a.id), st(c.db, "UPDATE photos SET album_id = NULL, by_hand = 0 WHERE kind = 'center' AND album_id = ?", a.id),
    ]),
  };
}
/** { ids }＝相簿照這個順序。 */
export async function orderAlbums(c: Ctx): Promise<{ undo: UndoInfo }> {
  const u = await mustEdit(c);
  const { ids } = await c.body<{ ids?: unknown }>();
  if (!Array.isArray(ids)) return fail(400, "bad_ids", "少了順序");
  const list = ids.map(String);
  const undo = await save(c, u.id, "center.album.order", "已照你排的順序", { albums: await albumsIn(c, u.id, list) }, [
    st(c.db, "UPDATE center_albums SET pos = (SELECT key FROM json_each(?1) WHERE value = center_albums.id) WHERE unit_id = ?2 AND id IN (SELECT value FROM json_each(?1))", JSON.stringify(list), u.id),
  ]);
  return { undo };
}

const listOf = (v: unknown): string[] => [...new Set((Array.isArray(v) ? v : []).filter((x): x is string => typeof x === "string" && !!x))];
/** 選好的照片；albums＝也選了幾本相簿：那就可以一張照片都沒有。 */
const idsOf = (v: unknown, albums = 0): string[] => {
  const ids = listOf(v);
  if (!ids.length && albums) return ids;
  return ids.length && ids.length <= AT_ONCE ? ids : fail(400, "bad_ids", ids.length ? `一次最多 ${AT_ONCE} 張` : "請先選照片");
};
const photosIn = (c: Ctx, unit: string, ids: readonly string[], use?: Use): Promise<Was["photos"]> =>
  rows(c.db, `SELECT ${WAS} FROM photos WHERE kind = 'center' AND target_id = ? AND use IN (?, ?) AND id ${IN}`, unit, use ?? "cover", use ?? "edm", JSON.stringify(ids));
/** { ids, use?, album? }＝這一本（沒給 album＝最外面）照這個順序；ids 是空的＝恢復成最新的在前。 */
export async function orderPlace(c: Ctx): Promise<{ undo: UndoInfo }> {
  const u = await mustEdit(c);
  const b = await c.body<{ ids?: unknown; use?: unknown; album?: unknown }>();
  if (!Array.isArray(b.ids)) return fail(400, "bad_ids", "少了順序");
  const use = sideOf(b.use);
  const album = b.album ? (await albumRow(c, u.id, String(b.album))).id : null;
  const was = await rows<Was["photos"][number]>(c.db, `SELECT ${WAS} FROM photos WHERE kind = 'center' AND target_id = ? AND use = ? AND album_id IS ?`, u.id, use, album);
  const here = new Set(was.map((x) => x.id));
  const ids = b.ids.map(String).filter((id) => here.has(id));
  return { undo: await save(c, u.id, "photo.order", ids.length ? "已照你排的順序" : "已恢復成最新的在前", { photos: was }, [unorderPhotos(c, "center", u.id, use, album), ...(ids.length ? orderPhotos(c, "center", u.id, use, ids) : [])]) };
}
/** 可以設成必播嗎：短片不會在封面播；加上原本的不可以超過上限。 */
async function mayMust(c: Ctx, unit: string, ids: readonly string[]): Promise<void> {
  const [most, list] = await Promise.all([
    c.settings("album").then((x) => x.mustMax),
    rows<{ id: string; clip: number; must: number }>(c.db, `SELECT id, video_key IS NOT NULL AS clip, must_cover AS must FROM photos WHERE kind = 'center' AND target_id = ?1 AND (must_cover = 1 OR id IN (SELECT value FROM json_each(?2)))`, unit, JSON.stringify(ids)),
  ]);
  if (list.some((x) => x.clip && ids.includes(x.id))) return fail(400, "clip", "短片不會在中心封面播，請只選照片");
  if (list.length > most) return fail(400, "too_many", `一個中心最多指定 ${most} 張必播，現在已經有 ${list.filter((x) => x.must).length} 張`);
}
/**
 * { ids, albums?, album?, title?, scope?, off?, must?, on? }＝搬到哪一本（空的＝最外面）、改名、誰看得到、放不放進中心封面、活動日期（空的＝回到自動找的那一天）。只動這個中心的；相簿的照片和活動海報不互相搬。
 * must＝指定必播（只有照片可以；每個中心最多幾張在後台），和「不放進封面」只能選一個，選了這個就取消那個。
 * albums＝一起選的那幾本相簿：可以改名，也可以改誰看得到、放不放進封面、日期（裡面的照片一起改）；相簿裡不能再放相簿，所以不能搬。
 */
export async function fixPhotos(c: Ctx): Promise<{ undo: UndoInfo; n: number }> {
  const u = await mustEdit(c);
  const b = await c.body<{ ids?: unknown; albums?: unknown; album?: unknown; title?: unknown; scope?: unknown; off?: unknown; must?: unknown; on?: unknown }>();
  const asked = listOf(b.albums);
  const ids = idsOf(b.ids, asked.length);
  if (asked.length && b.album !== undefined) return fail(400, "album_in_album", "相簿裡面不能再放相簿");
  const to = b.album === undefined ? undefined : b.album ? await albumRow(c, u.id, String(b.album)) : null;
  const [was, albums] = await Promise.all([ids.length ? photosIn(c, u.id, ids, to?.use) : [], albumsIn(c, u.id, asked)]);
  if (!was.length && !albums.length) return notFound("這些照片");
  const scope = b.scope === undefined ? undefined : scopeOf(b.scope);
  if (b.title !== undefined && was.length + albums.length > 1) return fail(400, "one_name", "一次只能改一個名稱");
  const book = albums[0];
  const name = b.title === undefined ? undefined : titleOf(b.title, book ? CENTER_ALBUM_NAME : 60);
  if (book && name === "") return fail(400, "no_name", "請填相簿的名稱");
  if (book && name && same((await bookOf(c)).albums[u.id] ?? [], book.use, name, book.id)) return fail(409, "same_name", "已經有一本同名的相簿");
  const off = offOf(b.off);
  const must = offOf(b.must);
  if (must !== undefined && asked.length) return fail(400, "only_photos", "請直接選照片，不能選整本相簿");
  if (must) await mayMust(c, u.id, was.map((x) => x.id));
  const day = b.on === undefined ? undefined : b.on ? (realDay(b.on) ?? fail(400, "bad_day", "請選正確的日期")) : null;
  type Put = [col: string, to: string | number | null];
  /** 相簿和裡面的照片都要改的；日期只有照片有。 */
  const both: Put[] = [...(scope ? [["scope", scope] as Put] : []), ...(off === undefined ? [] : [["off_cover", off] as Put])];
  const days: Put[] = day === undefined ? [] : [["day", day]];
  const text: Put[] = [...(name === undefined ? [] : [["title", name] as Put]), ...both];
  /** 必播和不放進封面互相取消。 */
  const pin: Put[] = must !== undefined ? [["must_cover", must], ...(must ? [["off_cover", 0] as Put] : [])] : off ? [["must_cover", 0]] : [];
  const set: Put[] = [...(to === undefined ? [] : ([["album_id", to?.id ?? null], ["by_hand", 0]] as Put[])), ...text, ...days, ...pin];
  if (!set.length) return fail(400, "nothing", "沒有要改的");
  const change = (table: string, how: typeof set, list: readonly { id: string }[]): Stmt[] =>
    list.length && how.length ? [st(c.db, `UPDATE ${table} SET ${how.map(([k]) => `${k} = ?`).join(", ")} WHERE id ${IN}`, ...how.map(([, v]) => v), JSON.stringify(list.map((x) => x.id)))] : [];
  const books = albums.map((a) => a.id);
  const inner = both.length || days.length ? await inAlbums(c, books) : [];
  const moved = new Set([...was, ...inner].map((p) => p.id)).size;
  const label = day !== undefined ? (day ? `已把 ${moved} 張改成 ${day.replaceAll("-", "/")}` : `${moved} 張的日期改回自動找的`) : to !== undefined ? `已把 ${was.length} 張搬到${to ? `「${to.title}」` : "最外面"}` : must !== undefined ? (must ? `已把 ${was.length} 張設成必播` : `已取消 ${was.length} 張必播`) : "已儲存";
  const undo = await save(c, u.id, albums.length ? "center.album.fix" : "photo.fix", label, { albums, photos: [...new Map([...was, ...inner].map((p) => [p.id, p])).values()] }, [
    ...change("photos", set, was),
    ...change("center_albums", text, albums),
    ...change("photos", [...both, ...days, ...pin], inner),
  ]);
  return { undo, n: was.length + albums.length };
}
/** { ids, albums? }＝一次刪很多張（照片、海報都可以）；albums＝一起選的相簿：只刪那一本，裡面的照片回到最外面。 */
export async function dropPhotos(c: Ctx): Promise<{ undo: UndoInfo; n: number }> {
  const [u, reach, b] = await Promise.all([centerUnit(c), c.reach(), c.body<{ ids?: unknown; albums?: unknown }>()]);
  const asked = listOf(b.albums);
  const ids = idsOf(b.ids, asked.length);
  const edit = canEditCenter(reach, u.id);
  if (asked.length && !edit) return fail(403, "forbidden", "只有能改這個中心的人可以刪相簿");
  const [list, albums] = await Promise.all([
    ids.length ? rows<{ id: string; by_id: string; file_key: string; video_key: string | null }>(c.db, `SELECT id, by_id, file_key, video_key FROM photos WHERE kind = 'center' AND target_id = ? AND id ${IN}`, u.id, JSON.stringify(ids)) : [],
    albumsIn(c, u.id, asked),
  ]);
  if (!list.length && !albums.length) return notFound("這些照片");
  if (!edit && !(canAddPhoto(reach, u.id) && list.every((p) => p.by_id === c.me.id))) return fail(403, "forbidden", "只能刪自己傳的照片");
  const whole = [];
  for (let i = 0; i < list.length; i += 90) whole.push(...(await wholePhotos(c, list.slice(i, i + 90).map((p) => p.id))));
  const books = albums.map((a) => a.id);
  const loose = (await inAlbums(c, books)).filter((p) => !list.some((x) => x.id === p.id));
  const said = [list.length ? `${list.length} 張` : "", albums.length ? `${albums.length} 本相簿` : ""].filter(Boolean).join("、");
  const label = `已刪除 ${said}${albums.length ? "，裡面的照片都還在" : ""}`;
  const back = undoable(c, "centers.photos", label, { list: whole, books: { albums, gone: [], photos: loose } satisfies Was });
  await write(c.db, [
    ...(list.length ? [st(c.db, `DELETE FROM photos WHERE id ${IN}`, JSON.stringify(list.map((p) => p.id)))] : []),
    ...(books.length ? [st(c.db, `UPDATE photos SET album_id = NULL, by_hand = 0 WHERE kind = 'center' AND album_id ${IN}`, JSON.stringify(books)), st(c.db, `DELETE FROM center_albums WHERE id ${IN}`, JSON.stringify(books))] : []),
    audit(c, list.length ? "photo.remove" : "center.album.remove", "center", u.id, said), bump(c.db, "centers"), back.stmt,
  ]);
  c.fresh = true;
  if (list.length) c.after(dropImages(c, list.flatMap((p) => [p.file_key, p.video_key]), "deleted", c.me.id), "收舊圖");
  return { undo: back.undo, n: list.length + albums.length };
}

/** 相簿和照片的位置放回改以前的樣子。 */
const putBack = (c: Ctx, d: Was): Stmt[] => [
  st(c.db, `DELETE FROM center_albums WHERE id ${IN}`, JSON.stringify(d.gone)),
  // 剛開的那一本已經放了照片：照片回到最外面，不會跟著不見。
  st(c.db, `UPDATE photos SET album_id = NULL WHERE kind = 'center' AND album_id ${IN}`, JSON.stringify(d.gone)),
  ...d.albums.map((a) => st(c.db, "INSERT OR REPLACE INTO center_albums (id, unit_id, title, scope, pos, by_id, created_at, use, cover_id, off_cover) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)", a.id, a.unit_id, a.title, a.scope, a.pos, a.by_id, a.created_at, a.use ?? "cover", a.cover_id ?? null, a.off_cover ?? 0)),
  st(c.db, "UPDATE photos SET (album_id, title, scope, pos, by_hand, off_cover, must_cover, day) = (SELECT value ->> 'album_id', value ->> 'title', value ->> 'scope', COALESCE(value ->> 'pos', photos.pos), COALESCE(value ->> 'by_hand', photos.by_hand), COALESCE(value ->> 'off_cover', photos.off_cover), COALESCE(value ->> 'must_cover', photos.must_cover), CASE WHEN json_type(value, '$.day') IS NULL THEN photos.day ELSE value ->> 'day' END FROM json_each(?1) WHERE value ->> 'id' = photos.id) WHERE id IN (SELECT value ->> 'id' FROM json_each(?1))", JSON.stringify(d.photos)),
];
export const centerAlbumUndos: Undos = {
  "centers.album": async (c, d: Was) => {
    await write(c.db, [...putBack(c, d), bump(c.db, "centers")]);
  },
  "centers.photos": async (c, d: { list: Record<string, string | number | null>[]; books?: Was }) => {
    if (d.books?.albums.length) await write(c.db, [...putBack(c, d.books), bump(c.db, "centers")]);
    // 一次刪幾百張的，分幾批放回去。
    for (let i = 0; i < d.list.length; i += 60) await write(c.db, [...putBackPhotos(c, d.list.slice(i, i + 60)), bump(c.db, "centers")]);
  },
};
