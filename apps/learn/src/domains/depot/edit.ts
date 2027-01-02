/** 整理檔案庫：放檔案和連結進來、貼標籤、搬資料夾、寫備註、永久刪除。按了就生效，五秒內可以復原。 */
import { DEPOT, DEPOT_NAME, type DepotAdded, type DepotHad, type DepotTag, cleanTerm, clip, downloadLabel, downloadRule, isDownloadWho, isLevel, isSuper, kindOfFile } from "../../shared.ts";
import { ranksOf } from "../../kernel/org.ts";
import { audit } from "../../kernel/audit.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { isHash } from "../files/blobs.ts";
import { uploadedBy } from "../files/upload.ts";
import { type Gone, erase } from "../locker/clean.ts";
import { type Undone, folderIn, idsIn, noted } from "../locker/desk.ts";
import { unbinFiles } from "../locker/edit.ts";
import { cleanChoice, ownerOf } from "../locker/quota.ts";
import { type From, cleanName, linkOf, saveBlob, saveLink } from "../locker/save.ts";
import { levelIn } from "../locker/see.ts";
import { addBrand } from "../studio/brands.ts";
import { type Item, type Shelf, looksOf, shelfOf, toFiles } from "./items.ts";
import { markNas } from "./nas-edits.ts";
import { countTags, itemHere, toTag } from "./page.ts";
import { type Tag, allTags } from "./tags.ts";

const LIST = "(SELECT value FROM json_each(?))";
/** 課程的檔案沒有 locker_files 那一列，紀錄自己寫名稱。前 20 個各記一筆，其餘併成一筆。 */
const logged = (c: Ctx, action: string, list: readonly Pick<Item, "id" | "name">[], more = ""): Stmt[] =>
  list.length
    ? [
        st(c.db, "INSERT INTO audit (at, by_id, action, kind, target_id, detail) SELECT ?1, ?2, ?3, 'file', json_extract(value, '$[0]'), json_extract(value, '$[1]') || ?4 FROM json_each(?5)", c.now, c.me.id, `depot.${action}`, more && `：${more}`, JSON.stringify(list.slice(0, 20).map((x) => [x.id, x.name]))),
        ...(list.length > 20 ? [audit(c, `depot.${action}`, "file", "", `另外還有 ${list.length - 20} 個檔案${more && `：${more}`}`)] : []),
      ]
    : [];
/** 送來的編號 → 檔案；看不到的（別人設成只有管理員…）就當作沒有。 */
async function picked(c: Ctx, ids: unknown): Promise<{ s: Shelf; list: Item[] }> {
  const s = await shelfOf(c);
  const look = await looksOf(c, s);
  return { s, list: [...new Set(idsIn(ids).flatMap((id) => s.byId.get(id) ?? []))].filter((x) => look(x)) };
}
const tagsIn = (s: Pick<Shelf, "tags">, v: unknown): Tag[] => (Array.isArray(v) ? [...new Set(v.slice(0, 100).flatMap((n) => s.tags.at(Number(n)) ?? []))] : []);
const stick = (c: Ctx, ids: readonly string[], tags: readonly number[]): Stmt | null =>
  ids.length && tags.length ? st(c.db, "INSERT OR IGNORE INTO depot_file_tags (file_id, tag_no) SELECT f.value, t.value FROM json_each(?) f, json_each(?) t", JSON.stringify(ids), JSON.stringify(tags)) : null;
const noteTo = (c: Ctx, list: readonly (readonly [id: string, note: string])[]): Stmt =>
  st(c.db, "INSERT INTO depot_files (file_id, note) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?) WHERE true ON CONFLICT(file_id) DO UPDATE SET note = excluded.note", JSON.stringify(list));
const noteIn = (v: unknown): string => (typeof v === "string" ? clip(v.trim(), 500) : "");

// ───────────── 放進來 ─────────────
type Place = { folder?: unknown; level?: unknown; rule?: unknown; tags?: unknown; note?: unknown };
type Put = { from: From; tags: number[]; note: string };
async function place(c: Ctx, s: Shelf, b: Place): Promise<Put> {
  const [owner, folder] = await Promise.all([ownerOf(c, DEPOT), folderIn(c, DEPOT, b.folder)]);
  const asked = isLevel(b.level) ? (cleanChoice(b, DEPOT) ?? fail(400, "bad_level", "這個選項不能選")) : levelIn(s.folders.find((f) => f.id === folder));
  // 寰宇系統創辦人傳的東西，放到哪裡都是「寰宇白金以上」（永久規定）。
  return { from: { owner, by: c.me.id, source: "upload", folder, level: c.me.founder ? { level: "platinum" } : asked }, tags: tagsIn(s, b.tags).map((t) => t.no), note: noteIn(b.note) };
}
type Found = DepotHad & { ids: string[] };
/** 存好以後貼標籤、寫備註。以前就有的只補標籤，不動它的資料夾和權限。 */
async function finish(c: Ctx, at: Put, ids: readonly string[], had: readonly Found[]): Promise<DepotAdded> {
  await write(c.db, [stick(c, [...ids, ...had.flatMap((x) => x.ids)], at.tags), at.note && ids.length > 0 ? noteTo(c, ids.map((id) => [id, at.note] as const)) : null, ...noted(c, DEPOT, "add", ids)]);
  c.fresh = true;
  const s = await shelfOf(c);
  return { items: await toFiles(c, s, await looksOf(c, s), ids.flatMap((id) => s.byId.get(id) ?? [])), had: had.map(({ id, name, where }) => ({ id, name, where })) };
}
/** 以前放過、還在回收桶裡的：拿回來就好。 */
async function fromBin(c: Ctx, same: string): Promise<string | null> {
  const r = await row<{ id: string }>(c.db, "SELECT id FROM locker_files WHERE owner_id = ? AND same = ? AND deleted_at IS NOT NULL ORDER BY deleted_at DESC LIMIT 1", DEPOT, same);
  if (r) await unbinFiles(c, DEPOT, [r.id]);
  return r?.id ?? null;
}
/** POST /depot/files { items: [{ hash, name, seconds? }], folder?, level?, rule?, tags?, note? }：先傳好（/files/upload），再用指紋登記。 */
export async function addFiles(c: Ctx): Promise<DepotAdded> {
  const b = await c.body<Place & { items?: { hash?: unknown; name?: unknown; seconds?: unknown }[] }>();
  const want = (Array.isArray(b.items) ? b.items : []).slice(0, 20).flatMap((x) => (isHash(x?.hash) ? [{ hash: x.hash, name: cleanName(x.name), seconds: Number(x.seconds) || 0 }] : []));
  if (!want.length) return fail(400, "empty", "沒有收到檔案，請再選一次");
  const [s, got] = await Promise.all([shelfOf(c), uploadedBy(c, c.me.id, want.map((x) => x.hash))]);
  const list = want.map((x) => ({ ...x, blob: got.get(x.hash) ?? fail(400, "no_file", "找不到剛才上傳的檔案，請重新選一次") }));
  if (list.some((x) => kindOfFile(x.name, x.blob.type).kind === "audio")) return fail(400, "no_audio", "檔案庫不放聲音檔；課程的錄音請直接加進那一堂課");
  const at = await place(c, s, b);
  const [ids, had]: [string[], Found[]] = [[], []];
  for (const x of list) {
    // 課程裡已經有一模一樣的：不用再放一份，把標籤貼上去就好。
    const there = s.items.find((i) => !i.own && i.key === x.blob.key);
    const back = there ? null : await fromBin(c, x.hash);
    if (there) had.push({ id: there.id, name: there.name, where: `課程「${there.uses[0]!.l.course.title}」`, ids: there.ids });
    else if (back) ids.push(back);
    else {
      const r = await saveBlob(c, at.from, { ...x.blob, hash: x.hash }, { name: x.name, type: x.blob.type, seconds: x.seconds });
      if (r.had) had.push({ id: r.id, name: r.name, where: DEPOT_NAME, ids: [r.id] });
      else ids.push(r.id);
    }
  }
  return finish(c, at, ids, had);
}
/** POST /depot/links { url, name?, folder?, level?, rule?, tags?, note? } */
export async function addLink(c: Ctx): Promise<DepotAdded> {
  const b = await c.body<Place & { url?: unknown; name?: unknown }>();
  if (!linkOf(b.url)) return fail(400, "bad_url", "網址格式不正確，請複製完整的網址再試一次");
  const at = await place(c, await shelfOf(c), b);
  const r = await saveLink(c, at.from, String(b.url), typeof b.name === "string" && b.name.trim() ? { name: cleanName(b.name) } : {});
  return finish(c, at, r.had ? [] : [r.id], r.had ? [{ id: r.id, name: r.name, where: DEPOT_NAME, ids: [r.id] }] : []);
}

// ───────────── 標籤 ─────────────
/** POST /depot/tags { files, add?, drop? }：課程自己帶來的標籤要到課程裡改，這裡拿不掉。 */
export async function setTags(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; add?: unknown; drop?: unknown }>();
  const { s, list } = await picked(c, b.files);
  const [add, drop] = [tagsIn(s, b.add), tagsIn(s, b.drop)];
  const hit = list.filter((x) => add.some((t) => !x.tags.has(t.no)) || drop.some((t) => x.tags.has(t.no) && !x.auto.has(t.no)));
  if (!hit.length) return { n: 0, undo: null };
  const ids = hit.flatMap((x) => x.ids);
  const was = await rows<{ file_id: string; tag_no: number }>(c.db, `SELECT file_id, tag_no FROM depot_file_tags WHERE file_id IN ${LIST}`, JSON.stringify(ids));
  const u = undoable(c, "depot.tags", "標籤改好了", { ids, was: was.map((x) => [x.file_id, x.tag_no]) });
  const say = [add.length ? `加上 ${add.map((t) => t.name).join("、")}` : "", drop.length ? `拿掉 ${drop.map((t) => t.name).join("、")}` : ""].filter(Boolean).join("；");
  await write(c.db, [
    drop.length > 0 && st(c.db, `DELETE FROM depot_file_tags WHERE file_id IN ${LIST} AND tag_no IN ${LIST}`, JSON.stringify(ids), JSON.stringify(drop.flatMap((t) => s.tags.all(t.no)))),
    stick(c, ids, add.map((t) => t.no)), ...logged(c, "tags", hit, say), u.stmt, bump(c.db, "reels"), markNas(c, ids),
  ]);
  return { n: hit.length, undo: u.undo };
}
const undoTags = async (c: Ctx, d: { ids: string[]; was: [string, number][] }): Promise<void> =>
  void (await write(c.db, [
    st(c.db, `DELETE FROM depot_file_tags WHERE file_id IN ${LIST}`, JSON.stringify(d.ids)),
    d.was.length > 0 && st(c.db, "INSERT OR IGNORE INTO depot_file_tags (file_id, tag_no) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?)", JSON.stringify(d.was)),
    bump(c.db, "reels"), markNas(c, d.ids),
  ]));

export const nameIn = (kind: unknown, v: unknown): { kind: "brand" | "cat"; name: string } => {
  if (kind !== "brand" && kind !== "cat") return fail(400, "bad_kind", "請選要新增品牌還是分類");
  const name = kind === "cat" ? cleanTerm("cat", v) : typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, 40) : "";
  return name ? { kind, name } : fail(400, "empty", "請填名稱");
};
/** 同一個名字已經有了就用原本那一個；沒有就新增（品牌會順便做好它的品牌卡）。 */
export async function makeTag(c: Ctx, kind: "brand" | "cat", name: string): Promise<{ tag: Tag; made: boolean }> {
  const low = (s: string) => s.normalize("NFKC").trim().toLowerCase();
  const had = (await allTags(c)).list.find((t) => t.kind === kind && low(t.name) === low(name));
  if (had) return { tag: had, made: false };
  let ref = name;
  if (kind === "brand") ref = (await addBrand(c, name)).id;
  // 全站刪掉過的分類又加回來：用原本的編號。
  else await write(c.db, [st(c.db, "INSERT INTO depot_tags (kind, ref, created_at) VALUES ('cat', ?, ?) ON CONFLICT(kind, ref) DO UPDATE SET same_no = NULL", name, c.now), audit(c, "depot.tag.new", "file", "", name)]);
  c.fresh = true;
  return { tag: (await allTags(c)).of(kind, ref) ?? fail(500, "error", "標籤沒有新增成功，請再試一次"), made: true };
}
/** POST /depot/tags/new { kind, name, files? }：新增品牌或分類，順便貼到正在整理的檔案上。 */
export async function newTag(c: Ctx): Promise<{ tag: DepotTag; made: boolean }> {
  if (!isSuper(c.me)) return fail(403, "forbidden", "只有超級管理員可以新增品牌和分類，你可以按「申請」");
  const b = await c.body<{ kind?: unknown; name?: unknown; files?: unknown }>();
  const { kind, name } = nameIn(b.kind, b.name);
  const { tag, made } = await makeTag(c, kind, name);
  if (Array.isArray(b.files) && b.files.length) {
    const { list } = await picked(c, b.files);
    const hit = list.filter((x) => !x.tags.has(tag.no));
    await write(c.db, [stick(c, hit.flatMap((x) => x.ids), [tag.no]), ...logged(c, "tags", hit, `加上 ${tag.name}`), markNas(c, hit.flatMap((x) => x.ids))]);
  }
  c.fresh = true;
  return { tag: toTag(tag, countTags((await shelfOf(c)).items).get(tag.no) ?? 0), made };
}
export const stickTo = async (c: Ctx, file: string, tag: Tag): Promise<(Stmt | null)[]> => {
  const x = (await shelfOf(c)).byId.get(file);
  return x ? [stick(c, x.ids, [tag.no]), markNas(c, x.ids), ...logged(c, "tags", [x], `加上 ${tag.name}`)] : [];
};

// ───────────── 資料夾、備註、永久刪除 ─────────────
/** 直接放進來的記在檔案自己身上，課程的記在 depot_files。 */
const folderTo = (c: Ctx, own: readonly (readonly [string, string])[], course: readonly (readonly [string, string])[]): (Stmt | null)[] => [
  own.length > 0 ? st(c.db, "UPDATE locker_files SET folder_id = json_extract(j.value, '$[1]') FROM json_each(?) j WHERE locker_files.id = json_extract(j.value, '$[0]')", JSON.stringify(own)) : null,
  course.length > 0 ? st(c.db, "INSERT INTO depot_files (file_id, folder_id) SELECT json_extract(value, '$[0]'), json_extract(value, '$[1]') FROM json_each(?) WHERE true ON CONFLICT(file_id) DO UPDATE SET folder_id = excluded.folder_id", JSON.stringify(course)) : null,
];
/** POST /depot/move { files, to }：to 空白＝最外層。 */
export async function moveTo(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; to?: unknown }>();
  const [to, { s, list }] = await Promise.all([folderIn(c, DEPOT, b.to), picked(c, b.files)]);
  const hit = list.filter((x) => x.folder !== to);
  if (!hit.length) return { n: 0, undo: null };
  const pairs = (own: boolean, at: (x: Item) => string) => hit.filter((x) => !!x.own === own).flatMap((x) => x.ids.map((id) => [id, at(x)] as const));
  const u = undoable(c, "depot.move", `已搬 ${hit.length} 個檔案`, { own: pairs(true, (x) => x.folder), course: pairs(false, (x) => x.folder) });
  await write(c.db, [...folderTo(c, pairs(true, () => to), pairs(false, () => to)), ...logged(c, "move", hit, to ? s.folders.find((f) => f.id === to)!.name : "最外層"), u.stmt]);
  return { n: hit.length, undo: u.undo };
}
/** POST /depot/save { files, who }：直接放進來的檔案（含 NAS 影片）誰可以下載；who 空白＝照預設。課程的檔案到那一堂改。 */
export async function setSaveWho(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; who?: unknown }>();
  const who = isDownloadWho(b.who) ? b.who : fail(400, "bad_who", "這個選項不能選");
  const { list } = await picked(c, b.files);
  const hit = list.filter((x) => x.own && x.own.save_who !== who);
  if (!hit.length) return { n: 0, undo: null };
  const u = undoable(c, "depot.save", "誰可以下載改好了", { was: hit.map((x) => [x.own!.id, x.own!.save_who]) });
  await write(c.db, [saveTo(c, hit.map((x) => [x.own!.id, who])), ...logged(c, "save", hit, who ? downloadLabel(downloadRule(who, "", await ranksOf(c))) : "照預設"), u.stmt]);
  return { n: hit.length, undo: u.undo };
}
const saveTo = (c: Ctx, pairs: readonly (readonly [string, string])[]): Stmt =>
  st(c.db, "UPDATE locker_files SET save_who = json_extract(j.value, '$[1]') FROM json_each(?) j WHERE locker_files.id = json_extract(j.value, '$[0]') AND locker_files.owner_id = ?", JSON.stringify(pairs), DEPOT);
/** PUT /depot/files/:id { note } */
export async function setNote(c: Ctx): Promise<Undone> {
  const { x } = await itemHere(c);
  const note = noteIn((await c.body<{ note?: unknown }>()).note);
  if (note === x.note) return { undo: null };
  const u = undoable(c, "depot.note", "備註寫好了", { ids: x.ids, note: x.note });
  await write(c.db, [noteTo(c, x.ids.map((id) => [id, note] as const)), ...logged(c, "note", [x], note || "清空"), u.stmt]);
  return { undo: u.undo };
}
/** POST /depot/purge { files }：回收桶裡的現在就永久刪掉（救不回來，畫面要請他打 ok）。 */
export async function purge(c: Ctx): Promise<{ n: number }> {
  const ids = idsIn((await c.body<{ files?: unknown }>()).files, 500);
  const list = await rows<Gone & { name: string }>(c.db, `SELECT id, owner_id, name, file_key, thumb_key FROM locker_files WHERE owner_id = ? AND deleted_at IS NOT NULL AND id IN ${LIST}`, DEPOT, JSON.stringify(ids));
  if (!list.length) return notFound("回收桶裡的這個檔案");
  await write(c.db, logged(c, "purge", list));
  await erase(c, list, c.me.id);
  return { n: list.length };
}
export const undos = {
  "depot.tags": undoTags,
  "depot.move": async (c: Ctx, d: { own: [string, string][]; course: [string, string][] }): Promise<void> => void (await write(c.db, folderTo(c, d.own, d.course))),
  "depot.save": async (c: Ctx, d: { was: [string, string][] }): Promise<void> => void (await write(c.db, [saveTo(c, d.was)])),
  "depot.note": async (c: Ctx, d: { ids: string[]; note: string }): Promise<void> => void (await write(c.db, [noteTo(c, d.ids.map((id) => [id, d.note] as const))])),
};
