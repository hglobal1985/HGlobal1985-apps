/** 一次動很多個檔案：誰看得到、搬資料夾、刪除、從回收桶拿回來；還有我自己的設定。 */
import { type LevelChoice, type LockerFile, type LockerInfo, type SqlValue, isChatFolder, isLevel, levelText } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, rows, run, st, write } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { bump } from "../../kernel/versions.ts";
import { MANY, type Undone, folderIn, idsIn, mayTouch, noted, whose } from "./desk.ts";
import { AWAY, binFiles, setLevel, unbinFiles } from "./edit.ts";
import { cleanChoice, defaultOf, levelLocked, ownRow, ownerOf } from "./quota.ts";
import { filesBy, foldersOf, toFile, underOf } from "./rows.ts";

const LIST = "(SELECT value FROM json_each(?))";
type Was = { id: string; level: string; rule_json: string | null }[];

/** POST /locker/level { files?, folders?, level, rule?, owner? }：資料夾底下每一層一起改。 */
export async function changeLevel(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; folders?: unknown; owner?: unknown; level?: unknown; rule?: unknown }>();
  const owner = whose(c, b.owner);
  levelLocked(await ownerOf(c, owner));
  const to: LevelChoice = cleanChoice(b, owner) ?? fail(400, "bad_level", isLevel(b.level) ? "這個選項不能選" : "請選要給誰看");
  const want = idsIn(b.folders);
  const all = want.length ? await foldersOf(c, owner) : [];
  const dirs = new Set(want.filter((id) => all.some((f) => f.id === id)).flatMap((id) => [...underOf(all, id)]));
  if ([...dirs].some(isChatFolder)) return fail(400, "chat_folder_locked", "「聊天檔案」固定只有自己看得到；要給別人看，把檔案搬出來就可以");
  const under = JSON.stringify([...dirs]);
  const found = await rows<Was[0]>(
    c.db,
    `SELECT id, level, rule_json FROM locker_files WHERE owner_id = ?1 AND deleted_at IS NULL AND (id IN (SELECT value FROM json_each(?2)) OR (folder_id <> '' AND folder_id IN (SELECT value FROM json_each(?3)))) LIMIT ${MANY}`,
    owner, JSON.stringify(idsIn(b.files)), under,
  );
  const ok = new Set(await mayTouch(c, owner, found.map((x) => x.id)));
  const files = found.filter((x) => ok.has(x.id));
  const folders: Was = all.filter((f) => dirs.has(f.id)).map(({ id, level, rule_json }) => ({ id, level, rule_json }));
  if (!files.length && !folders.length) return notFound("要改的檔案");
  const u = undoable(c, "locker.level", "已改好誰看得到", { files, folders });
  await write(c.db, [u.stmt, folders.length > 0 && st(c.db, `UPDATE locker_folders SET level = ?, rule_json = ? WHERE id IN ${LIST}`, to.level, to.rule ? JSON.stringify(to.rule) : null, under), ...noted(c, owner, "level", files.map((x) => x.id), to.rule?.members ? "全部會員" : levelText(to.level).title)]);
  await setLevel(c, owner, files.map((x) => x.id), to);
  return { n: files.length + folders.length, undo: u.undo };
}
const levelBack = (b: Base, table: "locker_files" | "locker_folders", list: Was): Stmt | null =>
  list.length > 0
    ? st(b.db, `UPDATE ${table} SET level = json_extract(j.value, '$[1]'), rule_json = json_extract(j.value, '$[2]') FROM json_each(?) j WHERE ${table}.id = json_extract(j.value, '$[0]')`, JSON.stringify(list.map((x) => [x.id, x.level, x.rule_json])))
    : null;
export const undoLevel = async (c: Ctx, d: { files: Was; folders: Was }): Promise<void> => void (await write(c.db, [levelBack(c, "locker_files", d.files), levelBack(c, "locker_folders", d.folders), bump(c.db, "reels")]));

/** POST /locker/move { files, to, owner? }：to 空白＝最外層。 */
export async function moveFiles(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; to?: unknown; owner?: unknown }>();
  const owner = whose(c, b.owner);
  const to = await folderIn(c, owner, b.to);
  const list = await rows<{ id: string; folder_id: string }>(c.db, `SELECT id, folder_id FROM locker_files WHERE owner_id = ? AND deleted_at IS NULL AND id IN ${LIST} AND folder_id <> ?`, owner, JSON.stringify(await mayTouch(c, owner, idsIn(b.files))), to);
  if (!list.length) return { n: 0, undo: null };
  const u = undoable(c, "locker.move", `已搬 ${list.length} 個檔案`, list);
  await write(c.db, [u.stmt, st(c.db, `UPDATE locker_files SET folder_id = ?, updated_at = ? WHERE id IN ${LIST}`, to, c.now, JSON.stringify(list.map((x) => x.id))), ...noted(c, owner, "move", list.map((x) => x.id))]);
  return { n: list.length, undo: u.undo };
}
export const undoMove = async (c: Ctx, d: { id: string; folder_id: string }[]): Promise<void> =>
  void (await write(c.db, [st(c.db, "UPDATE locker_files SET folder_id = json_extract(j.value, '$[1]') FROM json_each(?) j WHERE locker_files.id = json_extract(j.value, '$[0]')", JSON.stringify(d.map((x) => [x.id, x.folder_id])))]));

/** POST /locker/delete { files, owner? }：進回收桶，30 天內可以拿回來。 */
export async function deleteFiles(c: Ctx): Promise<{ n: number } & Undone> {
  const b = await c.body<{ files?: unknown; owner?: unknown }>();
  const owner = whose(c, b.owner);
  const ids = await binFiles(c, owner, await mayTouch(c, owner, idsIn(b.files)), c.me.id);
  if (!ids.length) return { n: 0, undo: null };
  const u = undoable(c, "locker.bin", ids.length === 1 ? "已刪除" : `已刪除 ${ids.length} 個檔案`, { owner, ids });
  await write(c.db, [u.stmt, ...noted(c, owner, "bin", ids)]);
  return { n: ids.length, undo: u.undo };
}
export const undoBin = (c: Ctx, d: { owner: string; ids: string[] }): Promise<void> => unbinFiles(c, d.owner, d.ids);
/** GET /locker/bin?owner=：回收桶裡的，最近刪的在前面。 */
export async function binPage(c: Ctx): Promise<{ items: (LockerFile & { gone: string })[] }> {
  const owner = whose(c, c.q("owner"));
  const list = await rows<{ id: string; deleted_at: string }>(c.db, `SELECT id, deleted_at FROM locker_files WHERE owner_id = ? AND deleted_at IS NOT NULL AND deleted_by IS NOT '${AWAY}' ORDER BY deleted_at DESC LIMIT 500`, owner);
  const ok = new Set(await mayTouch(c, owner, list.map((x) => x.id)));
  const at = new Map(list.filter((x) => ok.has(x.id)).map((x) => [x.id, x.deleted_at]));
  const items = await Promise.all((await filesBy(c, `f.id IN ${LIST}`, JSON.stringify([...at.keys()]))).map(async (r) => ({ ...(await toFile(c.env, r, true)), gone: at.get(r.id)! })));
  return { items: items.sort((a, z) => (a.gone < z.gone ? 1 : -1)) };
}
/** POST /locker/restore { files, owner? }：從回收桶拿回來；原本的資料夾不在了就放最外層。 */
export async function restore(c: Ctx): Promise<{ n: number }> {
  const b = await c.body<{ files?: unknown; owner?: unknown }>();
  const owner = whose(c, b.owner);
  const ids = await mayTouch(c, owner, idsIn(b.files, 500));
  await unbinFiles(c, owner, ids);
  await write(c.db, noted(c, owner, "restore", ids));
  await run(c.db, "UPDATE locker_files SET folder_id = '' WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?)) AND folder_id <> '' AND NOT EXISTS (SELECT 1 FROM locker_folders d WHERE d.id = locker_files.folder_id)", owner, JSON.stringify(ids));
  return { n: ids.length };
}

/** PUT /locker/settings { new?: { line?, upload? }, codeOk?, terms?, scope? }：新檔案預設誰看得到（null＝不設）、確認過會員編號、看過使用規則、搜尋範圍。 */
export async function saveMine(c: Ctx): Promise<Pick<LockerInfo, "defaults">> {
  const b = await c.body<{ new?: { line?: unknown; upload?: unknown }; codeOk?: unknown; terms?: unknown; scope?: unknown }>();
  const now: Record<string, SqlValue> = {};
  if (b.new && typeof b.new === "object") {
    levelLocked(await ownerOf(c, c.me.id));
    for (const k of ["line", "upload"] as const) {
      if (!(k in b.new)) continue;
      const to = b.new[k] === null ? null : (cleanChoice(b.new[k]) ?? fail(400, "bad_level", "這個選項不能選"));
      now[`def_${k}_json`] = to && JSON.stringify(to);
    }
  }
  if (b.codeOk === true) now["code_ok"] = 1;
  if (typeof b.terms === "number" && Number.isInteger(b.terms) && b.terms > 0 && b.terms < 1000) now["terms"] = b.terms;
  if (b.scope === "mine" || b.scope === "all") now["scope"] = b.scope;
  const keys = Object.keys(now);
  if (keys.length)
    await write(c.db, [
      st(c.db, "INSERT OR IGNORE INTO lockers (member_id, created_at) VALUES (?, ?)", c.me.id, c.now),
      st(c.db, `UPDATE lockers SET ${keys.map((k) => `${k} = ?`).join(", ")} WHERE member_id = ?`, ...Object.values(now), c.me.id),
    ]);
  c.fresh = true;
  const own = await ownRow(c, c.me.id);
  const [line, upload] = [defaultOf(own, "line"), defaultOf(own, "upload")];
  return { defaults: { ...(line ? { line } : {}), ...(upload ? { upload } : {}) } };
}
