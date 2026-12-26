/** 課程區塊裡的照片和短片：可以改這門課的人上傳、排順序、刪除；打得開那一門課的人看得到。 */
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import type { BlockPhotos, Photo } from "../../shared.ts";
import type { Block } from "../catalog/index.ts";
import { canEditCenter } from "../centers/page.ts";
import { newKey } from "../media/keys.ts";
import { dropImages, keepImages } from "../media/store.ts";
import { newPhoto, orderPhotos, photoById, photoOf, photosOf, putBackPhotos, wholePhotos } from "./photos.ts";

const MAX = 200;
const blockOf = async (c: Ctx): Promise<Block> => (await c.catalog()).blocks.get(c.params.id!) ?? notFound("這一段");
async function editable(c: Ctx): Promise<Block> {
  const [b, reach] = await Promise.all([blockOf(c), c.reach()]);
  return reach.course(b.course).edit ? b : fail(403, "forbidden", "只有可以改這門課的人能放照片");
}
/** GET /blocks/:id/photos */
export async function blockPhotos(c: Ctx): Promise<BlockPhotos> {
  const [b, g, reach, s] = await Promise.all([blockOf(c), c.gate(), c.reach(), c.settings("album")]);
  const edit = reach.course(b.course).edit;
  if (!edit && !g.block(b, true).open) return fail(403, "locked", g.block(b, true).text || "這一段還不能看");
  return { items: (await photosOf(c, "block", [b.id])).map(photoOf), edit, clip: { sec: s.videoSec, mb: s.videoMb } };
}
/** POST /blocks/:id/photos?info=：內容就是照片本身。 */
export async function addBlockPhoto(c: Ctx): Promise<{ photo: Photo; undo: UndoInfo }> {
  const b = await editable(c);
  // 試行的功能：超級管理員在課程的「外觀」打開的卡才能放（杜杜龍 2026-11-24：不可擅自開放其他課程）。
  if (!b.course.blockPhotos) return fail(409, "photos_off", "這張卡還沒有開放放照片，請超級管理員在「外觀」打開「區塊可以放照片」並發布");
  if ((await photosOf(c, "block", [b.id])).length >= MAX) return fail(409, "photos_full", `一段最多放 ${MAX} 張照片`);
  const p = await newPhoto(c, c.me.id, await c.req.arrayBuffer(), { kind: "block", target: b.id, use: "photo", info: c.q("info") });
  const back = undoable(c, "albums.photo", "已加照片", { drop: p.id, put: null });
  await write(c.db, [...p.stmts, back.stmt, bump(c.db, "centers")]);
  c.fresh = true;
  return { photo: photoOf((await photoById(c, p.id))!), undo: back.undo };
}
/** PUT /blocks/:id/photos/order { ids } */
export async function orderBlockPhotos(c: Ctx) {
  const b = await editable(c);
  const ids = (await c.body<{ ids?: unknown }>()).ids;
  await write(c.db, [...orderPhotos(c, "block", b.id, "photo", (Array.isArray(ids) ? ids : []).filter((x): x is string => typeof x === "string")), bump(c.db, "centers")]);
  c.fresh = true;
  return { ok: true };
}
/** DELETE /blocks/:id/photos/:pid */
export async function removeBlockPhoto(c: Ctx): Promise<{ undo: UndoInfo }> {
  const b = await editable(c);
  const [p] = (await wholePhotos(c, [c.params.pid!])).filter((x) => x.kind === "block" && x.target_id === b.id);
  if (!p) return notFound("這張照片");
  const back = undoable(c, "albums.photo", "已刪除照片", { drop: null, put: p });
  await write(c.db, [st(c.db, "DELETE FROM photos WHERE id = ?", String(p.id)), back.stmt, bump(c.db, "centers")]);
  c.fresh = true;
  c.after(dropImages(c, [String(p.file_key), p.video_key as string | null], "deleted", c.me.id), "收舊照片");
  return { undo: back.undo };
}
export async function undoPhoto(c: Ctx, d: { drop: string | null; put: Record<string, string | number | null> | null }): Promise<void> {
  const old = d.drop ? await wholePhotos(c, [d.drop]) : [];
  await write(c.db, [...(d.put ? [...putBackPhotos(c, [d.put]), keepImages(c, [d.put.video_key as string | null])] : [st(c.db, "DELETE FROM photos WHERE id = ?", d.drop ?? "")]), bump(c.db, "centers")]);
  if (old.length) c.after(dropImages(c, old.flatMap((p) => [String(p.file_key), p.video_key as string | null]), "deleted", c.me.id), "收舊照片");
}

const TYPES: Record<string, string> = { "video/mp4": "mp4", "video/quicktime": "mov", "video/webm": "webm" };
/**
 * PUT /photos/:id/video?seconds=：把剛傳的那張照片變成短片（照片就是它的封面）。
 * 手機先壓好再傳；長度、大小的上限在後台「中心照片與相簿」。
 */
export async function addVideo(c: Ctx): Promise<{ photo: Photo }> {
  const [r, s, reach, cat] = await Promise.all([photoById(c, c.params.id!), c.settings("album"), c.reach(), c.catalog()]);
  if (!r || r.kind === "recipe") return notFound("這張照片");
  const course = r.kind === "block" ? cat.blocks.get(r.target_id)?.course : null;
  if (r.kind === "block" ? !course || !reach.course(course).edit : !canEditCenter(reach, r.target_id)) return fail(403, "forbidden", "你不能改這裡的照片");
  const ext = TYPES[(c.req.headers.get("content-type") ?? "").split(";")[0]!.trim()] ?? fail(400, "not_video", "這個檔案不是可以播放的影片");
  const seconds = c.qn("seconds", 0, 0, 3600);
  if (seconds > s.videoSec + 1) return fail(400, "too_long", `短片最長 ${s.videoSec} 秒`);
  const data = await c.req.arrayBuffer();
  if (!data.byteLength) return fail(400, "empty", "沒有收到影片，請再選一次");
  if (data.byteLength > s.videoMb * 1024 * 1024) return fail(413, "too_big", `短片最大 ${s.videoMb} MB`);
  const key = newKey("album", r.target_id, ext);
  await c.env.MEDIA.put(key, data, { httpMetadata: { contentType: ext === "mov" ? "video/mp4" : `video/${ext}` } });
  await write(c.db, [st(c.db, "UPDATE photos SET video_key = ?, seconds = ? WHERE id = ?", key, Math.round(seconds), r.id), bump(c.db, "centers")]);
  c.fresh = true;
  if (r.video_key) c.after(dropImages(c, [r.video_key], "replaced", c.me.id), "收舊短片");
  return { photo: photoOf((await photoById(c, r.id))!) };
}
