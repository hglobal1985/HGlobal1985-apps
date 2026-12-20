/**
 * 檔案總管的資料夾（杜杜龍 2026-12-19 第三批，規則見 docs/rules/file-manager.md「資料夾」）。
 * - 可以多層（最多 FM_FOLDER_DEPTH 層）；一個檔案最多在一個資料夾（file_meta.folder_id，''＝不在任何資料夾）；品牌仍是標籤。
 * - 資料夾自己有「誰看得到」（和檔案同一套五種）：看不到的資料夾不會出現、也進不去。
 * - **改資料夾的權限＝一次套用到裡面（含子資料夾）全部檔案**，之後單一檔案仍可個別改——檔案清單只看檔案自己的權限，
 *   所以幾十萬個檔案時查詢一樣快（不用一層層往上查）。新檔案放進資料夾時，預設跟資料夾的權限一樣。
 * - 刪除資料夾不刪檔案：裡面的檔案和子資料夾移到上一層。
 */
import { FM_FOLDER_DEPTH, FM_FOLDER_MAX, FM_FOLDER_NAME_MAX, FM_OWNER, type FileAud, type FileFolder, type FileFolderView } from "../contract/files.ts";
import { cleanLockerRule } from "../contract/locker.ts";
import type { D1Database, D1PreparedStatement } from "../d1.ts";
import { type Ctx, type Session, fail } from "./base.ts";
import { logFiles, todayTw, type LogBy, type LogEntry } from "./file-stats.ts";
import { FILE_AUD_LABEL as AUD_TXT } from "../contract/files.ts";
import { audsFor, fmAccess, forgetFileCounts, levelFromBody } from "./files.ts";
import { type Access, canSeeRow, cleanName, lockerId } from "./locker.ts";

export type FolderRow = { id: string; parent_id: string; name: string; aud: FileAud; level: string; level_rule: string | null };
const COLS = "id, parent_id, name, aud, level, level_rule";
/** 資料夾不會很多（上限 FM_FOLDER_MAX）：整張讀出來在記憶體裡算路徑、子孫，30 秒記一次。 */
let memo: { at: number; rows: FolderRow[] } | null = null;
export const forgetFolders = () => void (memo = null);
export async function allFolders(db: D1Database): Promise<FolderRow[]> {
  if (memo && Date.now() - memo.at < 30_000) return memo.rows;
  const rows = (await db.prepare(`SELECT ${COLS} FROM file_folders ORDER BY name COLLATE NOCASE`).all<FolderRow>().catch(() => ({ results: [] as FolderRow[] }))).results;
  memo = { at: Date.now(), rows };
  return rows;
}
const seen = (acc: Access, f: FolderRow) => acc.edit || canSeeRow(acc, f);
/** 由外到內的路徑（不含自己）；上面任何一層看不到＝null。 */
function pathOf(all: FolderRow[], f: FolderRow, acc: Access): FolderRow[] | null {
  const by = new Map(all.map((x) => [x.id, x]));
  const out: FolderRow[] = [];
  for (let x = by.get(f.parent_id), i = 0; x && i < 20; x = by.get(x.parent_id), i++) {
    if (!seen(acc, x)) return null;
    out.unshift(x);
  }
  return out;
}
/** 這個資料夾底下全部的子孫（含自己）。 */
export function treeIds(all: FolderRow[], id: string): string[] {
  const out = [id];
  for (let i = 0; i < out.length && out.length < FM_FOLDER_MAX; i++) for (const f of all) if (f.parent_id === out[i]) out.push(f.id);
  return out;
}
const depthOf = (all: FolderRow[], parent: string): number => {
  const by = new Map(all.map((x) => [x.id, x]));
  let d = 1;
  for (let x = by.get(parent), i = 0; x && i < 20; x = by.get(x.parent_id), i++) d++;
  return d;
};
const heightOf = (all: FolderRow[], id: string): number => 1 + Math.max(0, ...all.filter((f) => f.parent_id === id).map((f) => heightOf(all, f.id)));

async function toFolders(ctx: Ctx, acc: Access, rows: FolderRow[], all: FolderRow[]): Promise<FileFolder[]> {
  if (!rows.length) return [];
  const auds = [...audsFor(ctx, acc)];
  const counts = new Map<string, number>();
  for (let i = 0; i < rows.length; i += 80) {
    const ch = rows.slice(i, i + 80).map((r) => r.id);
    const { results } = await ctx.db.prepare(`SELECT folder_id, CASE WHEN expire_on != '' AND expire_on < ? THEN 'admin' ELSE aud END AS aud, COUNT(*) AS n FROM file_meta WHERE folder_id IN (${ch.map(() => "?").join(", ")}) GROUP BY folder_id, 2`).bind(todayTw(), ...ch).all<{ folder_id: string; aud: FileAud; n: number }>();
    for (const r of results) if (auds.includes(r.aud)) counts.set(r.folder_id, (counts.get(r.folder_id) ?? 0) + r.n);
  }
  return rows.map((f) => ({ id: f.id, name: f.name, parentId: f.parent_id, aud: f.aud, ...(acc.edit && f.aud === "custom" ? { rule: cleanLockerRule(f.level_rule) } : {}), count: counts.get(f.id) ?? 0, subs: all.filter((x) => x.parent_id === f.id && seen(acc, x)).length }));
}
/** 某一層看得到的資料夾（parent ''＝最上層）。 */
export async function listFolders(ctx: Ctx, parent: string, access?: Access): Promise<FileFolder[]> {
  const acc = access ?? (await fmAccess(ctx));
  const all = await allFolders(ctx.db);
  return toFolders(ctx, acc, all.filter((f) => f.parent_id === parent && seen(acc, f)), all);
}
/** 資料夾頁：自己、路徑、子資料夾；看不到（或上面某一層看不到）＝null。 */
export async function folderView(ctx: Ctx, id: string, acc: Access): Promise<FileFolderView | null> {
  const all = await allFolders(ctx.db);
  const f = all.find((x) => x.id === id);
  if (!f || !seen(acc, f)) return null;
  const path = pathOf(all, f, acc);
  if (!path) return null;
  const [self] = await toFolders(ctx, acc, [f], all);
  return { self: self!, path: path.map((x) => ({ id: x.id, name: x.name })), children: await listFolders(ctx, id, acc) };
}
/** 管理員挑資料夾用：全部資料夾的完整路徑名稱（「產品 › 紐崔萊 › 簡報」）。 */
export async function folderChoices(db: D1Database): Promise<{ id: string; name: string; path: string; depth: number }[]> {
  const all = await allFolders(db);
  const by = new Map(all.map((x) => [x.id, x]));
  return all
    .map((f) => {
      const names = [f.name];
      for (let x = by.get(f.parent_id), i = 0; x && i < 20; x = by.get(x.parent_id), i++) names.unshift(x.name);
      return { id: f.id, name: f.name, path: names.join(" › "), depth: names.length };
    })
    .sort((a, b) => a.path.localeCompare(b.path, "zh-Hant"));
}
export const folderRow = async (db: D1Database, id: string): Promise<FolderRow | null> => (id ? ((await db.prepare(`SELECT ${COLS} FROM file_folders WHERE id = ?`).bind(id).first<FolderRow>().catch(() => null)) ?? null) : null);

const nameOf = (v: unknown): string => cleanName(typeof v === "string" ? v : "").slice(0, FM_FOLDER_NAME_MAX);
async function assertFreeName(db: D1Database, parent: string, name: string, except = ""): Promise<void> {
  if (await db.prepare("SELECT 1 AS x FROM file_folders WHERE parent_id = ? AND name = ? COLLATE NOCASE AND id != ?").bind(parent, name, except).first()) fail(409, "duplicate", `這一層已經有「${name}」了`);
}
/** 新增資料夾：沒指定權限就跟上一層一樣（最上層預設「全部會員」）。 */
export async function createFolder(ctx: Ctx, s: Session, b: { name?: unknown; parent?: unknown; aud?: unknown; rule?: unknown }): Promise<{ id: string }> {
  const db = ctx.db;
  const name = nameOf(b.name) || fail(400, "name_required", "請輸入資料夾名稱");
  const parentId = typeof b.parent === "string" ? b.parent : "";
  forgetFolders();
  const all = await allFolders(db);
  const parent = parentId ? (all.find((f) => f.id === parentId) ?? fail(404, "not_found", "找不到上一層資料夾")) : null;
  if (all.length >= FM_FOLDER_MAX) fail(400, "too_many", `資料夾最多 ${FM_FOLDER_MAX} 個`);
  if (parent && depthOf(all, parent.id) >= FM_FOLDER_DEPTH) fail(400, "too_deep", `資料夾最多 ${FM_FOLDER_DEPTH} 層`);
  await assertFreeName(db, parentId, name);
  const lv = b.aud !== undefined ? await levelFromBody(ctx, b.aud, b.rule) : parent ? { level: parent.level, rule: parent.level_rule, aud: parent.aud } : await levelFromBody(ctx, undefined, undefined);
  const id = lockerId();
  await db.prepare("INSERT INTO file_folders (id, parent_id, name, aud, level, level_rule, created_by) VALUES (?, ?, ?, ?, ?, ?, ?)").bind(id, parentId, name, lv.aud, lv.level, lv.rule, s.sub).run();
  forgetFolders();
  await logFiles(db, s, [{ itemId: `folder:${id}`, name, action: "folder_new", detail: AUD_TXT[lv.aud].title }]);
  return { id };
}
/** 改名、搬到別的資料夾、改誰看得到（＝套用到裡面含子資料夾的全部檔案與子資料夾）。 */
export async function updateFolder(ctx: Ctx, id: string, b: { name?: unknown; parent?: unknown; aud?: unknown; rule?: unknown }): Promise<{ ok: true; files: number }> {
  const db = ctx.db;
  forgetFolders();
  const all = await allFolders(db);
  const cur = all.find((f) => f.id === id) ?? fail(404, "not_found", "找不到這個資料夾");
  const tree = treeIds(all, id);
  let parentId = cur.parent_id;
  if (b.parent !== undefined) {
    parentId = typeof b.parent === "string" ? b.parent : "";
    if (parentId && !all.some((f) => f.id === parentId)) fail(404, "not_found", "找不到要搬去的資料夾");
    if (tree.includes(parentId)) fail(400, "bad_parent", "不能搬進自己或自己裡面的資料夾");
    if ((parentId ? depthOf(all, parentId) : 0) + heightOf(all, id) > FM_FOLDER_DEPTH) fail(400, "too_deep", `資料夾最多 ${FM_FOLDER_DEPTH} 層`);
  }
  const name = b.name !== undefined ? nameOf(b.name) || fail(400, "name_required", "請輸入資料夾名稱") : cur.name;
  if (name !== cur.name || parentId !== cur.parent_id) await assertFreeName(db, parentId, name, id);
  const stmts: D1PreparedStatement[] = [db.prepare("UPDATE file_folders SET name = ?, parent_id = ? WHERE id = ?").bind(name, parentId, id)];
  let files = 0;
  if (b.aud !== undefined) {
    const lv = await levelFromBody(ctx, b.aud, b.rule);
    for (let i = 0; i < tree.length; i += 80) {
      const ch = tree.slice(i, i + 80);
      const marks = ch.map(() => "?").join(", ");
      files += (await db.prepare(`SELECT COUNT(*) AS n FROM file_meta WHERE folder_id IN (${marks})`).bind(...ch).first<{ n: number }>())?.n ?? 0;
      stmts.push(db.prepare(`UPDATE file_folders SET aud = ?, level = ?, level_rule = ? WHERE id IN (${marks})`).bind(lv.aud, lv.level, lv.rule, ...ch));
      // 兩邊一起改（locker_items 是實際判斷用的、file_meta.aud 是清單先過濾用的）。
      stmts.push(db.prepare(`UPDATE locker_items SET level = ?, level_rule = ?, level_pending = 0 WHERE owner_sub = ? AND id IN (SELECT item_id FROM file_meta WHERE folder_id IN (${marks}))`).bind(lv.level, lv.rule, FM_OWNER, ...ch));
      stmts.push(db.prepare(`UPDATE file_meta SET aud = ? WHERE folder_id IN (${marks})`).bind(lv.aud, ...ch));
    }
  }
  for (let i = 0; i < stmts.length; i += 40) await db.batch(stmts.slice(i, i + 40));
  forgetFolders();
  forgetFileCounts();
  await logFiles(db, ctx.session, [{ itemId: `folder:${id}`, name, action: "folder_edit", detail: [name !== cur.name ? `改名（原本「${cur.name}」）` : "", parentId !== cur.parent_id ? "搬到別的資料夾" : "", b.aud !== undefined ? `誰看得到改成「${AUD_TXT[(await folderRow(db, id))?.aud ?? cur.aud].title}」，套用到裡面 ${files} 個檔案` : ""].filter(Boolean).join("；") }]);
  return { ok: true, files };
}
/** 刪除資料夾：裡面的檔案和子資料夾移到上一層（不刪任何檔案）。 */
export async function deleteFolder(db: D1Database, id: string, by?: LogBy): Promise<{ ok: true; moved: number }> {
  const cur = (await folderRow(db, id)) ?? fail(404, "not_found", "找不到這個資料夾");
  const moved = (await db.prepare("SELECT COUNT(*) AS n FROM file_meta WHERE folder_id = ?").bind(id).first<{ n: number }>())?.n ?? 0;
  // 子資料夾移上去後撞名：加上原資料夾的名稱。
  const kids = (await db.prepare("SELECT id, name FROM file_folders WHERE parent_id = ?").bind(id).all<{ id: string; name: string }>()).results;
  const taken = new Set((await db.prepare("SELECT name FROM file_folders WHERE parent_id = ? AND id != ?").bind(cur.parent_id, id).all<{ name: string }>()).results.map((r) => r.name.toLowerCase()));
  const stmts: D1PreparedStatement[] = [db.prepare("UPDATE file_meta SET folder_id = ? WHERE folder_id = ?").bind(cur.parent_id, id)];
  for (const k of kids) {
    let name = k.name;
    for (let n = 1; taken.has(name.toLowerCase()) && n < 50; n++) name = `${k.name}（${cur.name}${n > 1 ? ` ${n}` : ""}）`.slice(0, FM_FOLDER_NAME_MAX + 20);
    taken.add(name.toLowerCase());
    stmts.push(db.prepare("UPDATE file_folders SET parent_id = ?, name = ? WHERE id = ?").bind(cur.parent_id, name, k.id));
  }
  stmts.push(db.prepare("DELETE FROM file_folders WHERE id = ?").bind(id));
  await db.batch(stmts);
  forgetFolders();
  await logFiles(db, by, [{ itemId: `folder:${id}`, name: cur.name, action: "folder_del", detail: `裡面 ${moved} 個檔案移到上一層` }]);
  return { ok: true, moved };
}
/** 把檔案搬進資料夾（''＝移出資料夾）。權限不變。 */
export async function moveFiles(db: D1Database, ids: string[], folderId: string, by?: LogBy): Promise<number> {
  const dest = folderId ? ((await folderRow(db, folderId)) ?? fail(404, "not_found", "找不到這個資料夾")) : null;
  let n = 0;
  const logs: LogEntry[] = [];
  for (let i = 0; i < ids.length; i += 80) {
    const ch = ids.slice(i, i + 80);
    n += (await db.prepare(`UPDATE file_meta SET folder_id = ? WHERE item_id IN (${ch.map(() => "?").join(", ")})`).bind(folderId, ...ch).run()).meta?.changes ?? 0;
    const names = await db.prepare(`SELECT id, name FROM locker_items WHERE owner_sub = ? AND id IN (${ch.map(() => "?").join(", ")})`).bind(FM_OWNER, ...ch).all<{ id: string; name: string }>();
    for (const r of names.results) logs.push({ itemId: r.id, name: r.name, action: "move", detail: dest ? `搬到「${dest.name}」` : "移出資料夾" });
  }
  await logFiles(db, by, logs);
  return n;
}
