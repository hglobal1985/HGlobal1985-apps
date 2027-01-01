/** 改中心頁：地址和停車、另外顯示的名字、封面照片、活動海報。按了就生效，刪掉的五秒內可以復原。 */
import { type Parking, type ReelShow, addressKey, cleanParking, cleanReel, isHq, mapUrl, norm, parkingFrom, realDay } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { type UndoInfo, type Undos, undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { type PhotoRow, type PhotoUse, newPhoto, photoById, photoOf, putBackPhotos, wholePhotos } from "../albums/photos.ts";
import { fixImage } from "../albums/texts.ts";
import { dropImages } from "../media/store.ts";
import { type CenterBook, type CenterInfo, bookOf, centersList, infoOf, nameOf } from "./data.ts";
import { canAddPhoto, canEditCenter } from "./may.ts";
import { centerUnit } from "./page.ts";
import { type OldSchedule, publishSchedule, removeSchedule, takeBackSchedule } from "./schedules.ts";

const line = (v: unknown, n: number): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, n) : "");
export async function mustEdit(c: Ctx): Promise<{ id: string; name: string; hq: boolean }> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  if (!canEditCenter(reach, u.id)) return fail(403, "forbidden", "只有這個中心的會長、主編、音控和總部可以修改");
  return { id: u.id, name: u.name, hq: u.kind === "hq" };
}
const putInfo = (c: Ctx, id: string, x: CenterInfo): Stmt =>
  st(
    c.db,
    `INSERT INTO center_info (unit_id, shown_name, address, map_url, parking_json, parking_list_id, by_id, updated_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8)
     ON CONFLICT(unit_id) DO UPDATE SET shown_name = ?2, address = ?3, map_url = ?4, parking_json = ?5, parking_list_id = ?6, by_id = ?7, updated_at = ?8`,
    id, x.shown, x.address, x.mapUrl, JSON.stringify(x.parking), x.listId, c.me.id, c.now,
  );
/** 存好幾個中心的資料，一起生效、一起復原。 */
async function saveInfos(c: Ctx, book: CenterBook, next: Record<string, CenterInfo>, label: string, more: Stmt[] = []): Promise<UndoInfo> {
  const ids = Object.keys(next);
  const back = undoable(c, "centers.info", label, { was: Object.fromEntries(ids.map((id) => [id, infoOf(book, id)])) });
  await write(c.db, [...ids.flatMap((id) => [putInfo(c, id, next[id]!), audit(c, "center.info", "center", id, label)]), ...more, bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return back.undo;
}

type InfoChange = { shownName?: unknown; address?: unknown; mapUrl?: unknown; parking?: unknown; listId?: string | null };
/**
 * 改地址、停車。同一個地址的中心停車場是同一個：改一個，其他的一起改（回 also＝哪些中心）；
 * 只改了地址、自己又沒填過停車的，直接沿用同地址中心的。用清單的，名字網址照清單，只能填步行幾分鐘。
 */
export async function saveCenterInfo(c: Ctx): Promise<{ undo: UndoInfo; also: string[]; info: CenterInfo }> {
  const u = await mustEdit(c);
  const b = await c.body<InfoChange>();
  const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
  const had = infoOf(book, u.id);
  const x: CenterInfo = { ...had };
  if (b.shownName !== undefined) {
    if (!isHq(c.me)) return fail(403, "forbidden", "只有總部可以改中心顯示的名字");
    x.shown = line(b.shownName, 30);
  }
  if (b.address !== undefined) x.address = line(b.address, 200);
  if (b.mapUrl !== undefined) {
    x.mapUrl = mapUrl(b.mapUrl);
    if (b.mapUrl && !x.mapUrl) return fail(400, "bad_url", "地圖網址要是 https 開頭的網址");
  }
  const key = addressKey(x.address);
  const same = key ? units.filter((o) => o.id !== u.id && addressKey(infoOf(book, o.id).address) === key).map((o) => o.id) : [];
  const parkingChanged = b.parking !== undefined || b.listId !== undefined;
  if (b.listId !== undefined) x.listId = b.listId || null;
  const list = x.listId ? book.lists.find((l) => l.id === x.listId) : null;
  if (x.listId && !list) return fail(400, "bad_list", "找不到這份停車場清單，可能已經刪掉了");
  if (parkingChanged) {
    const mine: Parking[] = b.parking !== undefined ? cleanParking(b.parking) : had.parking;
    x.parking = list ? parkingFrom(list.spots, mine) : mine;
  } else if (b.address !== undefined && !x.parking.length) {
    const from = same.map((id) => infoOf(book, id)).find((o) => o.parking.length);
    if (from) Object.assign(x, { parking: from.parking, listId: from.listId });
  }
  const next: Record<string, CenterInfo> = { [u.id]: x };
  if (parkingChanged) for (const id of same) next[id] = { ...infoOf(book, id), parking: x.parking, listId: x.listId };
  const undo = await saveInfos(c, book, next, "已儲存");
  return { undo, also: parkingChanged ? same.map((id) => nameOf(book, units.find((o) => o.id === id)!)) : [], info: x };
}

// ───────────── 停車場清單（後台） ─────────────
export async function saveParkingList(c: Ctx): Promise<{ id: string; undo: UndoInfo | null }> {
  const b = await c.body<{ name?: unknown; spots?: unknown }>();
  const book = await bookOf(c);
  const had = c.params.id ? (book.lists.find((l) => l.id === c.params.id) ?? notFound("這份停車場清單")) : null;
  const id = had?.id ?? newId("pk");
  const name = b.name === undefined ? (had?.name ?? "") : line(b.name, 40);
  if (!name) return fail(400, "no_name", "請填清單的名字");
  if (book.lists.some((l) => l.id !== id && norm(l.name) === norm(name))) return fail(409, "same_name", "已經有一份同名的清單");
  const spots = (b.spots === undefined ? (had?.spots ?? []) : cleanParking(b.spots)).map((s) => ({ ...s, min: null }));
  const put = st(c.db, "INSERT INTO parking_lists (id, name, spots_json, pos, updated_at) VALUES (?1, ?2, ?3, (SELECT COALESCE(MAX(pos), 0) + 1 FROM parking_lists), ?4) ON CONFLICT(id) DO UPDATE SET name = ?2, spots_json = ?3, updated_at = ?4", id, name, JSON.stringify(spots), c.now);
  // 用這份清單的中心一起換；每個中心自己填的步行分鐘留著。
  const next = Object.fromEntries(Object.entries(book.info).filter(([, i]) => i.listId === id).map(([unit, i]) => [unit, { ...i, parking: parkingFrom(spots, i.parking) }]));
  const back = undoable(c, "centers.parking", "已儲存", { id, list: had, was: Object.fromEntries(Object.keys(next).map((unit) => [unit, infoOf(book, unit)])) });
  await write(c.db, [put, ...Object.entries(next).map(([unit, i]) => putInfo(c, unit, i)), audit(c, "parking.save", "parking", id, name), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return { id, undo: had ? back.undo : null };
}
/** 刪掉清單：用它的中心保留現在的停車資訊，之後自己改。 */
export async function removeParkingList(c: Ctx): Promise<{ undo: UndoInfo }> {
  const book = await bookOf(c);
  const had = book.lists.find((l) => l.id === c.params.id) ?? notFound("這份停車場清單");
  const users = Object.entries(book.info).filter(([, i]) => i.listId === had.id);
  const back = undoable(c, "centers.parking", `已刪除「${had.name}」`, { id: had.id, list: had, was: Object.fromEntries(users) });
  await write(c.db, [st(c.db, "DELETE FROM parking_lists WHERE id = ?", had.id), st(c.db, "UPDATE center_info SET parking_list_id = NULL WHERE parking_list_id = ?", had.id), audit(c, "parking.remove", "parking", had.id, had.name), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return { undo: back.undo };
}
export const parkingLists = async (c: Ctx) => {
  const [book, units] = await Promise.all([bookOf(c), centersList(c)]);
  return { lists: book.lists.map((l) => ({ ...l, used: units.filter((u) => infoOf(book, u.id).listId === l.id).map((u) => nameOf(book, u)) })) };
};

// ───────────── 最上面的封面怎麼放 ─────────────
const putReel = (c: Ctx, unit: string, x: Partial<ReelShow>): Stmt =>
  st(c.db, "INSERT INTO center_info (unit_id, reel_json, by_id, updated_at) VALUES (?1, ?2, ?3, ?4) ON CONFLICT(unit_id) DO UPDATE SET reel_json = ?2, by_id = ?3, updated_at = ?4", unit, JSON.stringify(x), c.me.id, c.now);
/** 整份換掉；沒有寫的那幾項跟著後台全站的。 */
export async function saveReel(c: Ctx): Promise<{ undo: UndoInfo }> {
  const u = await mustEdit(c);
  const next = cleanReel(await c.body<unknown>());
  const back = undoable(c, "centers.reel", "已儲存封面的設定", { unit: u.id, was: (await bookOf(c)).reels[u.id] ?? {} });
  await write(c.db, [putReel(c, u.id, next), audit(c, "center.reel", "center", u.id, "封面的設定"), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return { undo: back.undo };
}

// ───────────── 課表 ─────────────
export async function putSchedule(c: Ctx): Promise<{ url: string; undo: UndoInfo }> {
  const u = await mustEdit(c);
  const { url, unit, ym, was } = await publishSchedule(c, c.me.id, u.id, c.params.ym!, await c.bytes(25));
  const back = undoable(c, "centers.schedule", "課表已上架", { unit, ym, was } satisfies OldSchedule);
  await back.stmt.run();
  return { url, undo: back.undo };
}
export const delSchedule = async (c: Ctx): Promise<{ undo: UndoInfo }> => ({ undo: await removeSchedule(c, (await mustEdit(c)).id, c.params.ym!) });

// ───────────── 封面照片、活動海報 ─────────────
const USES: readonly PhotoUse[] = ["cover", "edm"];
const which = (v: string | undefined): PhotoUse => (USES.includes(v as PhotoUse) ? (v as PhotoUse) : notFound("這個網址"));
const COVERS_MAX = 1000;
/** 上傳一張：內容就是圖檔。海報上的日期和字之後由 AI 讀，也可以自己先填（?on=2026-12-30）。 */
export async function addCenterPhoto(c: Ctx): Promise<{ photo: ReturnType<typeof photoOf>; undo: UndoInfo }> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  if (!canAddPhoto(reach, u.id)) return fail(403, "forbidden", "只有這個中心的人（會長、主編、音控、小編）和總部可以傳照片");
  const use = which(c.params.use);
  const book = await bookOf(c);
  if (use === "cover" && (book.shots[u.id]?.length ?? 0) >= COVERS_MAX) return fail(400, "too_many", `一個中心的相簿最多 ${COVERS_MAX} 張，請先刪掉幾張`);
  // ?album=：直接傳進那一本；那一本給誰看，傳進去的就給誰看。
  const want = c.q("album");
  const album = want ? ((book.albums[u.id] ?? []).find((a) => a.id === want && (a.use ?? "cover") === use) ?? notFound("這一本相簿")) : null;
  const x = await newPhoto(c, c.me.id, await c.bytes(25), { kind: "center", target: u.id, use, info: c.q("info"), album });
  const back = undoable(c, "centers.photo.add", use === "edm" ? "海報已上架" : "照片已上架", { id: x.id });
  await write(c.db, [...x.stmts, ...(c.q("on") ? [st(c.db, "UPDATE photos SET day = ? WHERE id = ?", realDay(c.q("on")), x.id)] : []), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  return { photo: photoOf((await photoById(c, x.id))!), undo: back.undo };
}
async function mine(c: Ctx): Promise<PhotoRow> {
  const u = await mustEdit(c);
  const p = await photoById(c, c.params.pid ?? "");
  return p && p.kind === "center" && p.target_id === u.id ? p : notFound("這張照片");
}
/** { on, text, title }＝改日期（空的＝回到自動找的那一天）、圖上的字、名稱。 */
export async function fixCenterPhoto(c: Ctx): Promise<{ photo: ReturnType<typeof photoOf> }> {
  const p = await mine(c);
  const b = await c.body<{ on?: string | null; text?: string; title?: string }>();
  const title = b.title === undefined ? null : line(b.title, 60);
  const day = b.on === undefined ? [] : [st(c.db, "UPDATE photos SET day = ? WHERE id = ?", realDay(b.on), p.id)];
  await write(c.db, [title === null ? null : st(c.db, "UPDATE photos SET title = ? WHERE id = ?", title, p.id), ...day, ...fixImage(c, p.file_key, p.use === "edm" ? "poster" : "photo", { text: b.text }), audit(c, "photo.fix", "center", p.target_id, p.id), bump(c.db, "centers")]);
  c.fresh = true;
  return { photo: photoOf((await photoById(c, p.id))!) };
}
/** 刪照片：能改中心頁的人都可以；只能傳的人（小編）刪得掉自己傳的那一張，上傳的「復原」也走這裡。 */
async function removable(c: Ctx): Promise<PhotoRow> {
  const [u, reach] = await Promise.all([centerUnit(c), c.reach()]);
  const p = await photoById(c, c.params.pid ?? "");
  if (!p || p.kind !== "center" || p.target_id !== u.id) return notFound("這張照片");
  return canEditCenter(reach, u.id) || (p.by_id === c.me.id && canAddPhoto(reach, u.id)) ? p : fail(403, "forbidden", "只能刪自己傳的照片");
}
export async function removeCenterPhoto(c: Ctx): Promise<{ undo: UndoInfo }> {
  const p = await removable(c);
  const list = await wholePhotos(c, [p.id]);
  const back = undoable(c, "centers.photo", "已刪除", { list });
  await write(c.db, [st(c.db, "DELETE FROM photos WHERE id = ?", p.id), audit(c, "photo.remove", "center", p.target_id, p.use), bump(c.db, "centers"), back.stmt]);
  c.fresh = true;
  c.after(dropImages(c, [p.file_key, p.video_key], "deleted", c.me.id), "收舊圖");
  return { undo: back.undo };
}

export const centerUndos: Undos = {
  "centers.info": async (c, d: { was: Record<string, CenterInfo> }) => {
    await write(c.db, [...Object.entries(d.was).map(([id, x]) => putInfo(c, id, x)), bump(c.db, "centers")]);
  },
  "centers.reel": async (c, d: { unit: string; was: Partial<ReelShow> }) => {
    await write(c.db, [putReel(c, d.unit, d.was), bump(c.db, "centers")]);
  },
  "centers.parking": async (c, d: { id: string; list: { name: string; spots: Parking[] } | null; was: Record<string, CenterInfo> }) => {
    await write(c.db, [
      d.list ? st(c.db, "INSERT INTO parking_lists (id, name, spots_json, pos, updated_at) VALUES (?1, ?2, ?3, 0, ?4) ON CONFLICT(id) DO UPDATE SET name = ?2, spots_json = ?3, updated_at = ?4", d.id, d.list.name, JSON.stringify(d.list.spots), c.now) : st(c.db, "DELETE FROM parking_lists WHERE id = ?", d.id),
      ...Object.entries(d.was).map(([id, x]) => putInfo(c, id, x)),
      bump(c.db, "centers"),
    ]);
  },
  "centers.schedule": (c, d: OldSchedule) => takeBackSchedule(c, d),
  "centers.photo": async (c, d: { list: Record<string, string | number | null>[] }) => {
    await write(c.db, [...putBackPhotos(c, d.list), bump(c.db, "centers")]);
  },
  "centers.photo.add": async (c, d: { id: string }) => {
    const p = await photoById(c, d.id);
    await write(c.db, [st(c.db, "DELETE FROM photos WHERE id = ?", d.id), bump(c.db, "centers")]);
    if (p) c.after(dropImages(c, [p.file_key, p.video_key], "deleted", c.me.id), "收舊圖");
  },
};
