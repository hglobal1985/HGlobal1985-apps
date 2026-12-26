/** 資料夾：新增、改名、搬、刪。最多六層、同一層不可以同名；「聊天檔案」固定只有自己看得到，不能刪、不能搬。 */
import { CHAT_FOLDER, DEPOT, FOLDER_DEPTH, FOLDER_NAME, type LockerFolder, isChatFolder, isLevel } from "../../shared.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st, write } from "../../kernel/db.ts";
import { fail, newId, notFound } from "../../kernel/http.ts";
import { undoable } from "../../kernel/undo.ts";
import { type Undone, folderIn, mayAdd, notedFolder, whose } from "./desk.ts";
import { cleanChoice, levelFor } from "./quota.ts";
import { ruleOf } from "./see.ts";
import { type FolderRow, folderSlug, foldersOf, pathTo, toFolder, underOf } from "./rows.ts";

const low = (s: string): string => s.trim().toLowerCase();
const nameIn = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, FOLDER_NAME) : "") || fail(400, "empty", "請填資料夾名稱");
/** 自訂的網址名稱：中文、英文、數字、連字號；空白＝不自訂，用資料夾的名字。 */
function slugIn(v: unknown): string | null {
  const s = typeof v === "string" ? v.trim().slice(0, 60) : "";
  if (!s) return null;
  return /^[\p{L}\p{N}][\p{L}\p{N}-]*$/u.test(s) ? s : fail(400, "bad_slug", "網址名稱只能用中文、英文、數字和「-」");
}
/** 同一層不可以有同名的，也不可以有一樣的網址名稱。 */
function mustBeAlone(all: readonly FolderRow[], f: Pick<FolderRow, "id" | "parent_id" | "name" | "slug">): void {
  const near = all.filter((x) => x.parent_id === f.parent_id && x.id !== f.id);
  if (near.some((x) => low(x.name) === low(f.name))) return fail(409, "duplicate", `這裡已經有「${f.name}」這個資料夾了`);
  const twin = near.find((x) => low(folderSlug(x)) === low(folderSlug(f)));
  if (twin) return fail(409, "duplicate", `網址名稱和「${twin.name}」一樣，請換一個`);
}
/** 從這個資料夾往下還有幾層（自己算一層）。 */
const tall = (all: readonly FolderRow[], id: string): number => 1 + Math.max(0, ...all.filter((f) => f.parent_id === id).map((f) => tall(all, f.id)));
const mustBeShallow = (all: readonly FolderRow[], parent: string, height: number): void => {
  if (pathTo(all, parent).length + height > FOLDER_DEPTH) fail(400, "too_deep", `資料夾最多 ${FOLDER_DEPTH} 層`);
};

/** POST /locker/folders { name, parent?, slug?, level?, rule?, owner? } */
export async function addFolder(c: Ctx): Promise<{ folder: LockerFolder }> {
  const b = await c.body<{ name?: unknown; parent?: unknown; slug?: unknown; owner?: unknown; level?: unknown; rule?: unknown }>();
  const owner = await mayAdd(c, b.owner);
  const [parent, all] = [await folderIn(c, owner.id, b.parent), await foldersOf(c, owner.id)];
  // 課程檔案下載：沒選就跟上一層一樣，最外層是全部會員。
  const up = owner.id === DEPOT && !isLevel(b.level) ? all.find((x) => x.id === parent) : undefined;
  const to = up ? { level: up.level, ...(up.level === "custom" ? { rule: ruleOf(up) } : {}) } : levelFor({ card: owner.card, own: null }, "upload", cleanChoice(b, owner.id) ?? (owner.id === DEPOT ? { level: "custom", rule: { members: true } } : null));
  const f: FolderRow = { id: newId("lf"), owner_id: owner.id, parent_id: parent, name: nameIn(b.name), slug: slugIn(b.slug), level: to.level, rule_json: to.rule ? JSON.stringify(to.rule) : null, created_at: c.now };
  mustBeShallow(all, parent, 1);
  mustBeAlone(all, f);
  await write(c.db, [putFolder(c, f, c.me.id), notedFolder(c, owner.id, "add", f.name)]);
  return { folder: toFolder(f) };
}
const putFolder = (b: Base, f: FolderRow, by: string): Stmt =>
  st(b.db, "INSERT OR IGNORE INTO locker_folders (id, owner_id, parent_id, name, slug, level, rule_json, by_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)", f.id, f.owner_id, f.parent_id, f.name, f.slug, f.level, f.rule_json, by, f.created_at);

/** 他的「聊天檔案」資料夾；還沒有就建一個（固定只有自己看得到）。同時傳兩個檔案也只會有一個。 */
export async function chatFolder(b: Base, owner: string): Promise<string> {
  const all = await foldersOf(b, owner);
  const had = all.find((f) => isChatFolder(f.id));
  if (had) return had.id;
  let name = "聊天檔案";
  for (let n = 2; all.some((f) => !f.parent_id && low(f.name) === low(name)); n++) name = `聊天檔案（${n}）`;
  const id = `${CHAT_FOLDER}${owner}`;
  await write(b.db, [putFolder(b, { id, owner_id: owner, parent_id: "", name, slug: null, level: "private", rule_json: null, created_at: b.now }, owner)]);
  return id;
}

async function here(c: Ctx): Promise<{ f: FolderRow; all: FolderRow[] }> {
  const at = (await row<{ owner_id: string }>(c.db, "SELECT owner_id FROM locker_folders WHERE id = ?", c.params["id"]!)) ?? notFound("這個資料夾");
  const all = await foldersOf(c, whose(c, at.owner_id));
  return { f: all.find((x) => x.id === c.params["id"])!, all };
}
/** PUT /locker/folders/:id { name?, slug?, parent? } */
export async function editFolder(c: Ctx): Promise<{ folder: LockerFolder } & Undone> {
  const { f, all } = await here(c);
  const b = await c.body<{ name?: unknown; slug?: unknown; parent?: unknown }>();
  const now: FolderRow = { ...f, ...("name" in b ? { name: nameIn(b.name) } : {}), ...("slug" in b ? { slug: slugIn(b.slug) } : {}) };
  if (typeof b.parent === "string" && b.parent !== f.parent_id) {
    if (isChatFolder(f.id)) return fail(400, "chat_folder_locked", "「聊天檔案」固定放在最外層");
    if (b.parent && underOf(all, f.id).has(b.parent)) return fail(400, "bad_parent", "不能搬進自己裡面");
    now.parent_id = await folderIn(c, f.owner_id, b.parent);
    mustBeShallow(all, now.parent_id, tall(all, f.id));
  }
  if (now.name === f.name && now.slug === f.slug && now.parent_id === f.parent_id) return { folder: toFolder(f), undo: null };
  mustBeAlone(all, now);
  const u = undoable(c, "locker.folder", now.parent_id === f.parent_id ? "已儲存" : "已搬好", { was: [slim(f)] });
  await write(c.db, [placed(c, [slim(now)]), u.stmt, notedFolder(c, f.owner_id, "edit", now.name === f.name ? f.name : `${f.name} → ${now.name}`)]);
  return { folder: toFolder(now), undo: u.undo };
}
type Slim = Pick<FolderRow, "id" | "parent_id" | "name" | "slug">;
const slim = ({ id, parent_id, name, slug }: FolderRow): Slim => ({ id, parent_id, name, slug });
/** 這幾個資料夾放在哪裡、叫什麼名字。 */
const placed = (b: Base, list: readonly Slim[]): Stmt | null =>
  list.length > 0
    ? st(b.db, "UPDATE locker_folders SET parent_id = json_extract(j.value, '$[1]'), name = json_extract(j.value, '$[2]'), slug = json_extract(j.value, '$[3]') FROM json_each(?) j WHERE locker_folders.id = json_extract(j.value, '$[0]')", JSON.stringify(list.map((x) => [x.id, x.parent_id, x.name, x.slug])))
    : null;

/** DELETE /locker/folders/:id：只刪資料夾，裡面的檔案和資料夾往上搬一層；撞名的加上「（2）」。 */
export async function dropFolder(c: Ctx): Promise<Undone> {
  const { f, all } = await here(c);
  if (isChatFolder(f.id)) return fail(400, "chat_folder_locked", "「聊天檔案」不能刪；裡面的檔案可以搬走或刪掉");
  const subs = all.filter((x) => x.parent_id === f.id);
  const near = all.filter((x) => x.parent_id === f.parent_id && x.id !== f.id);
  const moved: Slim[] = [];
  for (const x of subs) {
    const taken = [...near, ...moved];
    let name = x.name;
    for (let n = 2; taken.some((t) => low(t.name) === low(name)); n++) name = `${x.name.slice(0, FOLDER_NAME - 4)}（${n}）`;
    moved.push({ id: x.id, parent_id: f.parent_id, name, slug: taken.some((t) => low(folderSlug(t)) === low(folderSlug({ name, slug: x.slug }))) ? null : x.slug });
  }
  const files = (await rows<{ id: string }>(c.db, "SELECT id FROM locker_files WHERE owner_id = ? AND folder_id = ?", f.owner_id, f.id)).map((x) => x.id);
  const by = (await row<{ by_id: string }>(c.db, "SELECT by_id FROM locker_folders WHERE id = ?", f.id))?.by_id ?? "";
  // 課程的檔案也可以放進課程檔案下載的資料夾（記在 depot_files）：一樣往上搬一層。
  const course = f.owner_id === DEPOT ? (await rows<{ id: string }>(c.db, "SELECT file_id AS id FROM depot_files WHERE folder_id = ?", f.id)).map((x) => x.id) : [];
  const u = undoable(c, "locker.folder", `已刪除「${f.name}」`, { folder: f, by, was: subs.map(slim), files, course });
  await write(c.db, [
    u.stmt, placed(c, moved),
    st(c.db, "UPDATE locker_files SET folder_id = ? WHERE id IN (SELECT value FROM json_each(?))", f.parent_id, JSON.stringify(files)),
    course.length > 0 && st(c.db, "UPDATE depot_files SET folder_id = ? WHERE file_id IN (SELECT value FROM json_each(?))", f.parent_id, JSON.stringify(course)),
    st(c.db, "DELETE FROM locker_folders WHERE id = ?", f.id),
    notedFolder(c, f.owner_id, "remove", f.name),
  ]);
  return { undo: u.undo };
}
export async function undoFolder(c: Ctx, d: { folder?: FolderRow; by?: string; was: Slim[]; files?: string[]; course?: string[] }): Promise<void> {
  await write(c.db, [
    d.folder && putFolder(c, d.folder, d.by ?? ""), placed(c, d.was),
    d.folder && !!d.files?.length && st(c.db, "UPDATE locker_files SET folder_id = ? WHERE id IN (SELECT value FROM json_each(?))", d.folder.id, JSON.stringify(d.files)),
    d.folder && !!d.course?.length && st(c.db, "UPDATE depot_files SET folder_id = ? WHERE file_id IN (SELECT value FROM json_each(?))", d.folder.id, JSON.stringify(d.course)),
  ]);
}
