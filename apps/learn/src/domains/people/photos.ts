/**
 * 人物照：一個人可以放很多張，全站的頭像輪流換（kernel/faces.ts）。超級管理員、能編課程的人、本人可以管。
 * 一張照片記兩個檔案：整張（重新裁切用）和裁切好的。拿掉、換掉都可以馬上復原。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { audit } from "../../kernel/audit.ts";
import { facesFor, facesOf } from "../../kernel/faces.ts";
import { type Stmt, parse, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { forgetSession } from "../../kernel/session.ts";
import { bump } from "../../kernel/versions.ts";
import { PERSON_PHOTO_MAX, type PersonPhoto, type PersonPhotos, type PhotoCrop, type PhotoSave } from "../../shared.ts";
import { type Person, type Reach, pubUrl } from "../catalog/index.ts";
import { isPublic } from "../media/keys.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { allOf, rosterId } from "./who.ts";

type Row = { id: string; person_id: string; orig_key: string | null; crop_json: string | null; cover_key: string; art_ver: number; by_id: string; updated_at: string };
const COLS = ["id", "person_id", "orig_key", "crop_json", "cover_key", "art_ver", "by_id", "updated_at"] as const;

/** 本人、能編課程的人（總部、會長、音控、小編）；幫手只有那一堂的教材是他的事，所以只能改那一堂的分享人。 */
export const mayPhoto = (who: readonly Person[], me: string | undefined, r: Reach): boolean =>
  !!me && (r.all || !!r.unit || !!r.editor || who.some((p) => p.member === me || p.lessons.some((l) => r.materials(l.course))));
/** 哪一位的照片；me＝自己；也可以給會員編號。沒有上過台回空的。 */
async function whose(c: Ctx): Promise<Person[]> {
  const key = c.params["id"]!;
  const [cat, reach] = await Promise.all([c.catalog(), c.reach()]);
  const who = allOf(cat, key === "me" ? c.me.id : key);
  // 後台幫會員換大頭照時，他不一定上過台：沒有就是沒有，不用說找不到。
  if (key !== "me" && !who.length && !reach.any) return notFound("這一位");
  if (who.length && !mayPhoto(who, c.me.id, reach)) return fail(403, "forbidden", "只有本人和能編課程的人可以改這些照片");
  return who;
}
const show = (r: Row): PersonPhoto => ({
  id: r.id, url: pubUrl(r.cover_key, r.art_ver), whole: r.orig_key && isPublic(r.orig_key) ? pubUrl(r.orig_key, r.art_ver) : null, crop: parse<PhotoCrop | null>(r.crop_json, null),
});
const listOf = (c: Ctx, who: readonly Person[]): Promise<Row[]> =>
  rows<Row>(c.db, `SELECT ${COLS.join(", ")} FROM person_photos WHERE person_id IN (SELECT value FROM json_each(?)) ORDER BY updated_at, id`, JSON.stringify(who.map((p) => p.id)));

/** GET /people/:id/photos */
export async function photoList(c: Ctx): Promise<PersonPhotos> {
  const who = await whose(c);
  const [first] = who;
  if (!first) return { person: null, items: [] };
  const [mine, faces, card] = await Promise.all([listOf(c, who), facesOf(c), c.roster.card(rosterId(first)).catch(() => null)]);
  const items = mine.map(show);
  const here = new Set(items.map((x) => x.url));
  const more = facesFor(faces, card, first.id).filter((u) => !here.has(u)).map((u) => ({ url: u, from: card?.own && u === card.avatar ? ("own" as const) : ("lesson" as const) }));
  return { person: { id: first.id, name: first.name }, items, ...(more.length ? { more } : {}) };
}
const okCrop = (v: unknown): PhotoCrop | null => {
  const x = v as PhotoCrop | null;
  return x && [x.x, x.y, x.w].every((n) => typeof n === "number" && n >= 0 && n <= 1) && x.w > 0 ? { x: x.x, y: x.y, w: x.w } : null;
};
/** PUT /people/:id/photos：新增一張，或換掉、重新裁切一張（給 id）。 */
export async function photoSave(c: Ctx): Promise<{ photo: PersonPhoto; undo: UndoInfo }> {
  const who = await whose(c);
  const b = await c.body<Partial<PhotoSave>>();
  const person = who[0] ?? notFound("這一位");
  const keys = [b.cover, b.whole].filter((k): k is string => typeof k === "string" && !!k);
  if (!b.cover || [b.cover, b.whole ?? ""].some((k) => typeof k !== "string") || keys.some((k) => !isPublic(k))) return fail(400, "bad_photo", "照片沒有傳好，請再選一次");
  const [had, heads] = await Promise.all([listOf(c, who), Promise.all(keys.map((k) => c.env.MEDIA.head(k)))]);
  if (heads.some((h) => !h)) return fail(400, "bad_photo", "照片沒有傳好，請再選一次");
  const old = b.id ? (had.find((r) => r.id === b.id) ?? notFound("這張照片")) : null;
  if (!old && had.length >= PERSON_PHOTO_MAX) return fail(400, "too_many", `一個人最多 ${PERSON_PHOTO_MAX} 張，先拿掉幾張再放新的`);
  const crop = okCrop(b.crop);
  // 只重新裁切：整張照片沿用原來那一張。順序照放進來的時間，重新裁切不會跑到最後面。
  const next: Row = {
    id: old?.id ?? newId("pp"), person_id: old?.person_id ?? person.id, orig_key: b.whole === undefined ? (old?.orig_key ?? null) : b.whole, crop_json: crop && JSON.stringify(crop),
    cover_key: b.cover, art_ver: (old?.art_ver ?? 0) + 1, by_id: c.me.id, updated_at: old?.updated_at ?? c.now,
  };
  const back = undoable(c, "people.photo", old ? "已換好照片" : "已放上照片", { id: next.id, was: old, now: [next.cover_key, next.orig_key] });
  await write(c.db, [put(c, next), keepFiles(c, [next.cover_key, next.orig_key]), audit(c, "person.photo", "person", person.id, old ? "重新裁切" : "放上一張"), back.stmt, bump(c.db, "catalog")]);
  if (old) c.after(() => dropFiles(c, [old.cover_key, old.orig_key], "replaced", c.me.id), "收舊照片");
  mineNow(c, who);
  return { photo: show(next), undo: back.undo };
}
/** 換的是自己的照片：下一頁右上角就要是新的，不用等十秒內記著的那一份過期。 */
const mineNow = (c: Ctx, who: readonly Person[]): void => {
  if (c.token && who.some((p) => p.member === c.me.id)) forgetSession(c, c.token);
};
const put = (c: Ctx, r: Row): Stmt => st(c.db, `INSERT OR REPLACE INTO person_photos (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")})`, ...COLS.map((k) => r[k]));
/** DELETE /people/:id/photos/:photo */
export async function photoDrop(c: Ctx): Promise<{ undo: UndoInfo }> {
  const who = await whose(c);
  const old = (await listOf(c, who)).find((r) => r.id === c.params["photo"]) ?? notFound("這張照片");
  const back = undoable(c, "people.photo", "已拿掉照片", { id: old.id, was: old, now: [] });
  await write(c.db, [st(c.db, "DELETE FROM person_photos WHERE id = ?", old.id), audit(c, "person.photo.remove", "person", old.person_id), back.stmt, bump(c.db, "catalog")]);
  c.after(() => dropFiles(c, [old.cover_key, old.orig_key], "deleted", c.me.id), "收舊照片");
  mineNow(c, who);
  return { undo: back.undo };
}
export async function undoPhoto(c: Ctx, d: { id: string; was: Row | null; now: (string | null)[] }): Promise<void> {
  // 這段時間裡這個人被合併掉了：照片放回現在的那一位。
  const at = d.was && (await row<{ id: string }>(c.db, "SELECT id FROM people WHERE id = ?1 UNION ALL SELECT person_id FROM person_photos WHERE id = ?2 LIMIT 1", d.was.person_id, d.id));
  await write(c.db, [
    d.was ? put(c, { ...d.was, person_id: at?.id ?? d.was.person_id, art_ver: d.was.art_ver + 2 }) : st(c.db, "DELETE FROM person_photos WHERE id = ?", d.id),
    d.was && keepFiles(c, [d.was.cover_key, d.was.orig_key]), bump(c.db, "catalog"),
  ]);
  c.after(() => dropFiles(c, d.now, "replaced", c.me.id), "收舊照片");
}
