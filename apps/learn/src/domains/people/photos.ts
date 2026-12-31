/**
 * 人物照：一個人可以放很多張，全站的頭像輪流換（kernel/faces.ts）。超級管理員、能編課程的人、本人可以管。
 * 一張照片記兩個檔案：整張（重新裁切用）和裁切好的。拿掉、換掉都可以馬上復原。
 * 每一張可以設成不公開（杜杜龍 2026-12-31）：檔案搬到 hide/ 底下、舊網址刪掉；輪播、放大看、課程頁讀的那兩份（kernel/faces.ts、catalog/load.ts）都不含它。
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
import { hideKey, isPublic, newKey } from "../media/keys.ts";
import { copyTo, dropFiles, eraseOld, keepFiles } from "../media/store.ts";
import { allOf, rosterId } from "./who.ts";

type Row = { id: string; person_id: string; orig_key: string | null; crop_json: string | null; cover_key: string; art_ver: number; by_id: string; updated_at: string; hidden: number };
const COLS = ["id", "person_id", "orig_key", "crop_json", "cover_key", "art_ver", "by_id", "updated_at", "hidden"] as const;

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
const show = (r: Row): PersonPhoto => {
  const at = (key: string, more = ""): string => (r.hidden ? `/api/v3/people/${r.person_id}/photos/${r.id}/pic?v=${r.art_ver}${more}` : pubUrl(key, r.art_ver));
  const whole = r.orig_key && (r.hidden || isPublic(r.orig_key)) ? at(r.orig_key, "&whole=1") : null;
  return { id: r.id, url: at(r.cover_key), whole, crop: parse<PhotoCrop | null>(r.crop_json, null), ...(r.hidden ? { hidden: true as const } : {}) };
};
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
  // 不公開的那一張重新裁切：剛傳好的也要跟著收起來。
  const move = (k: string): Promise<string> => (old?.hidden ? copyTo(c, k, hideKey(k)) : Promise.resolve(k));
  const [cover, whole] = await Promise.all([move(b.cover), b.whole ? move(b.whole) : (b.whole ?? null)]);
  // 只重新裁切：整張照片沿用原來那一張。順序照放進來的時間，重新裁切不會跑到最後面。
  const next: Row = {
    id: old?.id ?? newId("pp"), person_id: old?.person_id ?? person.id, orig_key: b.whole === undefined ? (old?.orig_key ?? null) : whole, crop_json: crop && JSON.stringify(crop),
    cover_key: cover, art_ver: (old?.art_ver ?? 0) + 1, by_id: c.me.id, updated_at: old?.updated_at ?? c.now, hidden: old?.hidden ?? 0,
  };
  const back = undoable(c, "people.photo", old ? "已換好照片" : "已放上照片", { id: next.id, was: old, now: [next.cover_key, next.orig_key] });
  await write(c.db, [put(c, next), keepFiles(c, [next.cover_key, next.orig_key]), audit(c, "person.photo", "person", person.id, old ? "重新裁切" : "放上一張"), back.stmt, bump(c.db, "catalog")]);
  if (old) c.after(() => dropFiles(c, [old.cover_key, old.orig_key], "replaced", c.me.id), "收舊照片");
  if (old?.hidden) c.after(() => eraseOld(c, keys), "刪掉公開的那一份");
  mineNow(c, who);
  return { photo: show(next), undo: back.undo };
}
/** 換的是自己的照片：下一頁右上角就要是新的，不用等十秒內記著的那一份過期。 */
const mineNow = (c: Ctx, who: readonly Person[]): void => {
  if (c.token && who.some((p) => p.member === c.me.id)) forgetSession(c, c.token);
};
const put = (c: Ctx, r: Row): Stmt => st(c.db, `INSERT OR REPLACE INTO person_photos (${COLS.join(", ")}) VALUES (${COLS.map(() => "?").join(", ")})`, ...COLS.map((k) => r[k] ?? (k === "hidden" ? 0 : null)));
const oneOf = async (c: Ctx): Promise<{ who: Person[]; photo: Row }> => {
  const who = await whose(c);
  return { who, photo: (await listOf(c, who)).find((r) => r.id === c.params["photo"]) ?? notFound("這張照片") };
};
/** PUT /people/:id/photos/:photo { hidden }：不公開／公開。檔案換位置，舊的網址馬上失效。 */
export async function photoHide(c: Ctx): Promise<{ photo: PersonPhoto }> {
  const [{ who, photo: old }, b] = await Promise.all([oneOf(c), c.body<{ hidden?: unknown }>()]);
  if (typeof b.hidden !== "boolean") return fail(400, "bad_hidden", "請選公開或不公開");
  if (b.hidden === !!old.hidden) return { photo: show(old) };
  const to = (k: string): string => (b.hidden ? hideKey(k) : newKey("lesson", old.person_id, k.split(".").at(-1)!));
  const cover = await copyTo(c, old.cover_key, to(old.cover_key));
  // 整張和裁好的是同一個檔案時，搬過去也還是同一個。
  const orig = old.orig_key && (old.orig_key === old.cover_key ? cover : await copyTo(c, old.orig_key, to(old.orig_key)));
  const next: Row = { ...old, cover_key: cover, orig_key: orig, hidden: Number(b.hidden), art_ver: old.art_ver + 1 };
  await write(c.db, [put(c, next), audit(c, b.hidden ? "person.photo.hide" : "person.photo.show", "person", old.person_id), bump(c.db, "catalog")]);
  c.after(() => eraseOld(c, [old.cover_key, old.orig_key]), "刪掉舊位置的照片");
  mineNow(c, who);
  return { photo: show(next) };
}
/** GET /people/:id/photos/:photo/pic：不公開的那一張，手機和機房都不留。 */
export async function photoPic(c: Ctx): Promise<Response> {
  const { photo } = await oneOf(c);
  const file = await c.env.MEDIA.get((c.q("whole") && photo.orig_key) || photo.cover_key);
  if (!file) return notFound("這張照片");
  return new Response(file.body as BodyInit, { headers: { "content-type": file.httpMetadata?.contentType ?? "image/jpeg", "cache-control": "private, no-store", "x-content-type-options": "nosniff", "content-security-policy": "sandbox" } });
}
/** DELETE /people/:id/photos/:photo */
export async function photoDrop(c: Ctx): Promise<{ undo: UndoInfo }> {
  const { who, photo: old } = await oneOf(c);
  const back = undoable(c, "people.photo", "已拿掉照片", { id: old.id, was: old, now: [] });
  await write(c.db, [st(c.db, "DELETE FROM person_photos WHERE id = ?", old.id), audit(c, "person.photo.remove", "person", old.person_id), back.stmt, bump(c.db, "catalog")]);
  c.after(() => dropFiles(c, [old.cover_key, old.orig_key], "deleted", c.me.id), "收舊照片");
  mineNow(c, who);
  return { undo: back.undo };
}
export async function undoPhoto(c: Ctx, d: { id: string; was: Row | null; now: (string | null)[] }): Promise<void> {
  // 後來改過公開、不公開：舊的檔案已經刪了，放回去會是壞的圖。
  const files = [d.was?.cover_key, d.was?.orig_key].filter((k): k is string => !!k);
  if ((await Promise.all(files.map((k) => c.env.MEDIA.head(k)))).some((h) => !h)) return fail(409, "changed", "這張照片後來改過公開或不公開，不能復原了");
  // 這段時間裡這個人被合併掉了：照片放回現在的那一位。
  const at = d.was && (await row<{ id: string }>(c.db, "SELECT id FROM people WHERE id = ?1 UNION ALL SELECT person_id FROM person_photos WHERE id = ?2 LIMIT 1", d.was.person_id, d.id));
  await write(c.db, [
    d.was ? put(c, { ...d.was, person_id: at?.id ?? d.was.person_id, art_ver: d.was.art_ver + 2 }) : st(c.db, "DELETE FROM person_photos WHERE id = ?", d.id),
    d.was && keepFiles(c, [d.was.cover_key, d.was.orig_key]), bump(c.db, "catalog"),
  ]);
  c.after(() => dropFiles(c, d.now, "replaced", c.me.id), "收舊照片");
}
