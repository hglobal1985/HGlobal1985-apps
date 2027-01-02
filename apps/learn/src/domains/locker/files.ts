/** 新增檔案和連結；改一個檔案：名稱、標籤、說明、換內容、縮圖、上架。按了就生效，五秒內可以復原。 */
import { DEPOT, DEPOT_NAME, type FileOrigin, FILE_NAME, type LockerFile, type SqlValue, extOfName, kindOfFile, kindOfUrl, videoLink, watchUrl } from "../../shared.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { parse, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { enqueue } from "../../kernel/jobs.ts";
import { type UndoInfo, undoable } from "../../kernel/undo.ts";
import { centerPath } from "../catalog/cards.ts";
import { markNas } from "../depot/nas-edits.ts";
import { keepVersion, unkeep, versionOf } from "../depot/versions.ts";
import { blobOf, isHash, setThumb } from "../files/blobs.ts";
import { uploadedBy } from "../files/upload.ts";
import { closeOffers, mayPublish, offerTitle, unitName } from "../line/poster.ts";
import { type Pub, publishOne, takeBack } from "../line/publish.ts";
import { realImage } from "../media/image.ts";
import { dropFiles, keepFiles } from "../media/store.ts";
import { type Undone, fileHere, folderIn, mayAdd, noted, shown } from "./desk.ts";
import { chatFolder } from "./folders.ts";
import { TAGS, originText, regrab } from "./grab.ts";
import { cleanChoice, levelFor, mustFit, ownerOf } from "./quota.ts";
import { type FileRow, toFile } from "./rows.ts";
import { type From, type Saved, cleanName, grabLater, isSph, linkOf, sameUrl, saveBlob, saveLink, todoFor } from "./save.ts";
import { dropWhy } from "./see.ts";

// ───────────── 新增 ─────────────
type Added = { items: LockerFile[]; /** 以前就存過一樣的，沒有再存一次。 */ had: { id: string; name: string }[] };
async function added(c: Ctx, list: readonly Saved[]): Promise<Added> {
  c.fresh = true;
  return { items: await shown(c, list.filter((x) => !x.had).map((x) => x.id)), had: list.filter((x) => x.had).map(({ id, name }) => ({ id, name })) };
}
type Place = { folder?: unknown; owner?: unknown; level?: unknown; rule?: unknown; /** 在聊天室裡傳的：放進「聊天檔案」，只有自己看得到。 */ chat?: unknown };
async function place(c: Ctx, b: Place): Promise<From> {
  const owner = await mayAdd(c, b.chat ? undefined : b.owner);
  if (b.chat) return { owner, by: c.me.id, source: "chat", folder: await chatFolder(c, owner.id), level: levelFor(owner, "chat") };
  if (owner.id === DEPOT) return fail(400, "use_depot", `這裡的檔案請從「${DEPOT_NAME}」新增`);
  return { owner, by: c.me.id, source: "upload", folder: await folderIn(c, owner.id, b.folder), level: levelFor(owner, "upload", cleanChoice(b)) };
}
/** POST /locker/files { items: [{ hash, name, seconds? }], folder?, level?, rule?, owner?, chat? }：先傳到檔案庫（/files/upload），再用指紋登記進來。 */
export async function addFiles(c: Ctx): Promise<Added> {
  const b = await c.body<Place & { items?: { hash?: unknown; name?: unknown; seconds?: unknown }[] }>();
  const want = (Array.isArray(b.items) ? b.items : []).slice(0, 20).flatMap((x) => (isHash(x?.hash) ? [{ hash: x.hash, name: cleanName(x.name), seconds: Number(x.seconds) || 0 }] : []));
  if (!want.length) return fail(400, "empty", "沒有收到檔案，請再選一次");
  const [at, got] = [await place(c, b), await uploadedBy(c, c.me.id, want.map((x) => x.hash))];
  const out: Saved[] = [];
  for (const x of want) {
    const blob = got.get(x.hash) ?? fail(400, "no_file", "找不到剛才上傳的檔案，請重新選一次");
    out.push(await saveBlob(c, at, { ...blob, hash: x.hash }, { name: x.name, type: blob.type, seconds: x.seconds }));
  }
  return added(c, out);
}
/** POST /locker/links { url, name?, folder?, level?, rule?, owner? } */
export async function addLink(c: Ctx): Promise<Added> {
  const b = await c.body<Place & { url?: unknown; name?: unknown }>();
  if (!linkOf(b.url)) return fail(400, "bad_url", "網址格式不正確，請複製完整的網址再試一次");
  return added(c, [await saveLink(c, await place(c, b), String(b.url), typeof b.name === "string" && b.name.trim() ? { name: cleanName(b.name) } : {})]);
}

// ───────────── 改一個 ─────────────
const setAll = (c: Ctx, id: string, now: Record<string, SqlValue>) =>
  st(c.db, `UPDATE locker_files SET ${Object.keys(now).map((k) => `${k} = ?`).join(", ")}, updated_at = ? WHERE id = ?`, ...Object.values(now), c.now, id);

/** PUT /locker/files/:id { name?, tags?, caption?, seconds? } */
export async function editFile(c: Ctx): Promise<{ file: LockerFile } & Undone> {
  const r = await fileHere(c);
  const b = await c.body<{ name?: unknown; tags?: unknown; caption?: unknown; seconds?: unknown }>();
  const old = (await row<{ tags_json: string | null; origin_json: string | null; body: string }>(c.db, "SELECT tags_json, origin_json, body FROM locker_files WHERE id = ?", r.id))!;
  const now: Record<string, SqlValue> = {};
  if (typeof b.name === "string" && b.name.trim()) {
    // 檔案一定要留著副檔名：少了它，下載下來打不開。
    const [name, ext] = [cleanName(b.name), r.file_key ? extOfName(r.name) : ""];
    now["name"] = ext && extOfName(name) !== ext ? `${name.slice(0, FILE_NAME - ext.length - 1)}.${ext}` : name;
  }
  if (Array.isArray(b.tags)) now["tags_json"] = JSON.stringify([...new Set(b.tags.map((t) => String(t).replace(/^[#＃\s]+/, "").trim().slice(0, 40)).filter(Boolean))].slice(0, TAGS));
  if (typeof b.caption === "string") {
    const { caption: _was, ...rest } = parse<FileOrigin | null>(old.origin_json, null) ?? fail(400, "no_caption", "只有從視頻號下載的影片可以改說明");
    const next: FileOrigin = b.caption.trim() ? { ...rest, caption: b.caption.trim().slice(0, 5000) } : rest;
    Object.assign(now, { origin_json: JSON.stringify(next), body: originText(next) });
  }
  // 連結的影片多長，伺服器讀不到時由播放的人的畫面補回來；已經有的不改，也不用復原。
  const sec = Math.round(Number(b.seconds));
  const only = !Object.keys(now).length;
  if (!r.seconds && !r.file_key && sec > 0 && sec < 86_400) now["seconds"] = sec;
  if (!Object.keys(now).length) return { file: await toFile(c.env, r, true), undo: null };
  const u = only ? null : undoable(c, "locker.edit", "已儲存", { id: r.id, was: { name: r.name, ...old } });
  await write(c.db, [setAll(c, r.id, now), u?.stmt, ...(now["name"] ? noted(c, r.owner_id, "name", [r.id], `原本叫「${r.name}」`) : []), !only && r.owner_id === DEPOT && markNas(c, [r.id])]);
  return { file: (await shown(c, [r.id]))[0]!, undo: u?.undo ?? null };
}

const CONTENT = ["name", "kind", "file_key", "hash", "thumb_key", "same", "url", "embed_url", "mime", "bytes", "bytes_in", "width", "height", "seconds", "taken_on", "todo", "grab", "grab_note", "origin_json", "body"];
/** 換了內容，跟著舊內容走的就清掉重讀。 */
const BLANK = { thumb_key: null, embed_url: null, width: 0, height: 0, seconds: 0, taken_on: null, grab: "", grab_note: "", origin_json: null, body: "", tries: 0 };
/**
 * POST /locker/files/:id/replace { hash, name }｜{ url }：換成新的內容。
 * 編號、分享網址、資料夾、誰看得到、留言、讚都不變；舊的內容進回收桶。逐字稿跟著內容的指紋走，換了就不是同一份。
 */
export async function replaceFile(c: Ctx): Promise<{ file: LockerFile } & Undone> {
  const r = await fileHere(c);
  const b = await c.body<{ hash?: unknown; name?: unknown; url?: unknown }>();
  const was = (await row<Record<string, SqlValue>>(c.db, `SELECT ${CONTENT.join(", ")} FROM locker_files WHERE id = ?`, r.id))!;
  const same = async () => ({ file: await toFile(c.env, r, true), undo: null });
  let now: Record<string, SqlValue>;
  if (isHash(b.hash)) {
    if (b.hash === r.hash) return same();
    const blob = (await uploadedBy(c, c.me.id, [b.hash])).get(b.hash) ?? fail(400, "no_file", "找不到剛才上傳的檔案，請重新選一次");
    await mustFit(c, await ownerOf(c, r.owner_id), Math.max(0, blob.bytes - r.bytes));
    const given = cleanName(b.name);
    const { kind, mime } = kindOfFile(given, blob.type);
    now = { ...BLANK, kind, mime, name: newExt(r, given), file_key: blob.key, hash: b.hash, same: b.hash, url: null, bytes: blob.bytes, bytes_in: blob.bytes, todo: todoFor(kind) };
  } else {
    let u = linkOf(b.url) ?? fail(400, "bad_url", "網址格式不正確，請複製完整的網址再試一次");
    const v = videoLink(u.href);
    u = new URL((v && watchUrl(v.type, v.ref)) ?? u.href);
    if (u.href === r.url && !r.file_key) return same();
    const sph = isSph(u) && !!c.env.CATCHER_API_KEY;
    // 新的預覽圖抓到以前（或抓不到時）留著舊的。
    now = { ...BLANK, kind: kindOfUrl(u), mime: "", file_key: null, hash: null, same: sameUrl(u), url: u.href, bytes: 0, bytes_in: 0, thumb_key: r.file_key ? null : (was["thumb_key"] ?? null), todo: sph ? "" : "p", grab: sph ? "doing" : "" };
  }
  return swap(c, r, was, now, "已更換內容");
}
/** 名稱照舊（分享出去的人認得），副檔名跟新的。 */
function newExt(r: FileRow, given: string): string {
  const [stem, ext] = [r.file_key ? r.name.replace(/\.[a-z0-9]{1,8}$/i, "") : r.name, extOfName(given)];
  return cleanName(ext ? `${stem}.${ext}` : stem);
}
/** 真的換掉內容。課程檔案下載的舊內容留成「以前的版本」，會員自己的進回收桶。 */
async function swap(c: Ctx, r: FileRow, was: Record<string, SqlValue>, now: Record<string, SqlValue>, label: string): Promise<{ file: LockerFile } & Undone> {
  const u = undoable(c, "locker.edit", label, { id: r.id, was });
  const kept = r.owner_id === DEPOT ? await keepVersion(c, r.id, was) : null;
  await write(c.db, [setAll(c, r.id, now), u.stmt, ...(kept?.list ?? []), ...noted(c, r.owner_id, "swap", [r.id], label)]);
  await dropFiles(c, [was["file_key"], was["thumb_key"], ...(kept?.gone ?? [])].filter((k): k is string => typeof k === "string" && k !== now["file_key"] && k !== now["thumb_key"]), dropWhy(r.owner_id), c.me.id);
  if (now["grab"]) await grabLater(c, r.id);
  else if (now["todo"]) await enqueue(c, { kind: "locker.fill", key: `locker.fill:${r.owner_id}`, payload: { owner: r.owner_id } });
  return { file: (await shown(c, [r.id]))[0]!, undo: u.undo };
}
/** POST /depot/files/:id/versions/:v：換回以前的版本；現在這一版也留著。 */
export async function backTo(c: Ctx): Promise<{ file: LockerFile } & Undone> {
  const r = await fileHere(c);
  const x = r.owner_id === DEPOT ? await versionOf(c, r.id, Number(c.params["v"])) : null;
  if (!x) return notFound("這個版本");
  const was = (await row<Record<string, SqlValue>>(c.db, `SELECT ${CONTENT.join(", ")} FROM locker_files WHERE id = ?`, r.id))!;
  const now = { ...BLANK, kind: x.kind, mime: x.mime, name: x.file_key ? newExt(r, x.name) : r.name, file_key: x.file_key, hash: x.hash, same: x.hash ?? (x.url ? sameUrl(new URL(x.url)) : ""), url: x.url, bytes: x.bytes, bytes_in: x.bytes, todo: x.file_key ? todoFor(x.kind) : "p" };
  return swap(c, r, was, now, "已換回以前的版本");
}
/** 復原改名、改標籤、換內容：只還原當時記下來的那幾欄；換掉的內容從回收桶拿回來。 */
export async function undoEdit(c: Ctx, d: { id: string; was: Record<string, SqlValue> }): Promise<void> {
  const old = Object.fromEntries(Object.entries(d.was).filter(([k]) => k === "tags_json" || CONTENT.includes(k)));
  const [now] = await rows<{ owner_id: string; file_key: string | null; thumb_key: string | null; origin_json: string | null }>(c.db, "SELECT owner_id, file_key, thumb_key, origin_json FROM locker_files WHERE id = ?", d.id);
  // NAS 的影片：「NAS 上次的樣子」是事實，不可以跟著倒回去，不然看不出兩邊不一樣。
  const nas = parse<FileOrigin | null>(now?.origin_json ?? null, null)?.nas;
  if (nas && typeof old["origin_json"] === "string") old["origin_json"] = JSON.stringify({ ...parse<FileOrigin | null>(old["origin_json"], null), nas });
  const back = [old["file_key"], old["thumb_key"]].filter((k): k is string => typeof k === "string");
  await write(c.db, [setAll(c, d.id, old), keepFiles(c, back), "file_key" in old && unkeep(c, d.id, old), markNas(c, [d.id])]);
  if (now && "file_key" in old) await dropFiles(c, [now.file_key, now.thumb_key].filter((k) => k && !back.includes(k)), dropWhy(now.owner_id), c.me.id);
}

/** GET /locker/files/:id/grab：視頻號下載好了沒。檔案頁定時問的是這一支，只讀一列。 */
export const grabbing = async (c: Ctx): Promise<{ doing: boolean }> => ({ doing: (await row<{ grab: string }>(c.db, "SELECT grab FROM locker_files WHERE id = ? AND deleted_at IS NULL", c.params["id"]!))?.grab === "doing" });
/** POST /locker/files/:id/grab：視頻號再下載一次。 */
export async function grabAgain(c: Ctx): Promise<{ ok: true }> {
  await regrab(c, (await fileHere(c)).id);
  return { ok: true };
}
/** PUT /locker/files/:id/thumb（內文是 JPEG）：影片太大、伺服器抓不到畫面時，由主人的畫面送一張來。已經有的不換。 */
export async function sendThumb(c: Ctx): Promise<{ thumb: string | null }> {
  const r = await fileHere(c);
  const data = await c.bytes(2, "縮圖要是 2 MB 以內的 JPEG");
  if (realImage(new Uint8Array(data, 0, Math.min(32, data.byteLength))) !== "jpeg") return fail(400, "bad_image", "縮圖要是 2 MB 以內的 JPEG");
  if (r.hash && !(await blobOf(c, r.hash))?.thumb_key) await setThumb(c, r.hash, data);
  return { thumb: (await shown(c, [r.id]))[0]?.thumb ?? null };
}

/** POST /locker/files/:id/publish { kind: "schedule"|"poster", unit, month? }：照片上架成中心的課表、海報。 */
export async function publishFile(c: Ctx): Promise<{ undo: UndoInfo; path: string; text: string }> {
  const r = await fileHere(c);
  const b = await c.body<{ kind?: unknown; unit?: unknown; month?: unknown }>();
  const kind = b.kind === "schedule" ? "schedule" : "poster";
  const [unit, month] = [typeof b.unit === "string" ? b.unit : "", kind === "schedule" && typeof b.month === "string" ? b.month : ""];
  if (r.kind !== "image") return fail(400, "not_image", "只有照片可以上架");
  if (kind === "schedule" && !/^20\d{2}-(0[1-9]|1[0-2])$/.test(month)) return fail(400, "bad_month", "請選是哪個月的課表");
  if (!unit || !(await mayPublish(c, c.me, unit))) return fail(403, "forbidden", "你沒有這個中心的管理權限");
  // 中心名稱先查好再上架：上架以後才查不到，前台會以為沒有成功、再上架一次。
  const [name, cat] = await Promise.all([unitName(c, unit), c.catalog()]);
  const pub = await publishOne(c, c.me.id, { kind, unit_id: unit, month, file_id: r.id });
  const text = `${offerTitle({ kind, month, happened_on: r.happened_on }, name)}已上架`;
  const u = undoable(c, "locker.publish", text, pub);
  await write(c.db, [u.stmt, closeOffers(c, r.id, kind)]);
  return { undo: u.undo, path: centerPath(cat, unit), text };
}
export const undoPublish = async (c: Ctx, d: Pub): Promise<void> => void (await takeBack(c, c.me.id, d));
