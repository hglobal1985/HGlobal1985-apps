/** 整理雲端檔案以前先問的：動的是誰的、能不能放東西進去、資料夾在不在。 */
import { DEPOT, type LockerFile } from "../../shared.ts";
import { audit } from "../../kernel/audit.ts";
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { type Stmt, row, rows, st } from "../../kernel/db.ts";
import { fail, notFound } from "../../kernel/http.ts";
import type { UndoInfo } from "../../kernel/undo.ts";
import { type Owner, ownerOf } from "./quota.ts";
import { type FileRow, filesOf, toFile } from "./rows.ts";
import { type Lock, eyesOf, mayEdit, mustSee } from "./see.ts";

/** 一次最多動幾個。 */
export const MANY = 3000;
export type Undone = { undo: UndoInfo | null };

/** 要整理誰的：沒寫是自己；超級管理員可以替別人整理。 */
export function whose(c: Ctx, owner?: unknown): string {
  const id = typeof owner === "string" && owner ? owner : c.me.id;
  return mayEdit(c.me, id) ? id : fail(403, "forbidden", "這不是你的雲端檔案，不能更改");
}
/** 放東西進去：要有資格。會員中心沒回答時 ownerOf 會請他等一下，不會說他不能用。 */
export async function mayAdd(c: Ctx, owner?: unknown): Promise<Owner> {
  const o = await ownerOf(c, whose(c, owner));
  return o.can ? o : fail(403, "no_rank", `「雲端檔案」目前開放給「${o.minRank}」以上的會員使用`);
}
/** 資料夾要是這一櫃的；空白＝最外層。 */
export async function folderIn(b: Base, owner: string, id: unknown): Promise<string> {
  if (typeof id !== "string" || !id) return "";
  return (await row<{ id: string }>(b.db, "SELECT id FROM locker_folders WHERE id = ? AND owner_id = ?", id, owner))?.id ?? notFound("這個資料夾");
}
export const idsIn = (v: unknown, max = MANY): string[] => (Array.isArray(v) ? [...new Set(v.filter((x): x is string => typeof x === "string" && !!x && x.length <= 64))].slice(0, max) : []);
/** 網址上的那一個檔案；要是自己可以整理的。超級管理員也看不到別人的私密檔案，看不到的就不能動。 */
export async function fileHere(c: Ctx): Promise<FileRow> {
  const r = (await filesOf(c, [c.params["id"]!]))[0] ?? notFound("這個檔案");
  if (whose(c, r.owner_id) !== c.me.id) await mustSee(c, r, true);
  return r;
}
/** 一次動很多個：替別人整理時，只留下看得到的。 */
export async function mayTouch(c: Ctx, owner: string, ids: readonly string[]): Promise<string[]> {
  if (owner === c.me.id || !ids.length) return [...ids];
  const list = await rows<Lock & { id: string }>(c.db, "SELECT id, owner_id, level, rule_json FROM locker_files WHERE owner_id = ? AND id IN (SELECT value FROM json_each(?))", owner, JSON.stringify(ids));
  const eyes = await eyesOf(c, list);
  return list.filter((x) => eyes.can(x)).map((x) => x.id);
}
/** 課程檔案下載是大家一起管的：誰改了什麼都留紀錄（會員自己的雲端檔案不用）。一次動很多個時，前 20 個各記一筆，其餘併成一筆。 */
export const noted = (c: Ctx, owner: string, action: string, ids: readonly string[], more = ""): Stmt[] =>
  owner !== DEPOT || !ids.length
    ? []
    : [
        st(c.db, "INSERT INTO audit (at, by_id, action, kind, target_id, detail) SELECT ?1, ?2, ?3, 'file', f.id, f.name || ?4 FROM json_each(?5) j CROSS JOIN locker_files f ON f.id = j.value", c.now, c.me.id, `depot.${action}`, more && `：${more}`, JSON.stringify(ids.slice(0, 20))),
        ...(ids.length > 20 ? [audit(c, `depot.${action}`, "file", "", `另外還有 ${ids.length - 20} 個檔案`)] : []),
      ];
export const notedFolder = (c: Ctx, owner: string, action: string, name: string): Stmt | null => (owner === DEPOT ? audit(c, `depot.folder.${action}`, "file", "", name) : null);
/** 改完以後給畫面看的樣子，照給的順序。 */
export async function shown(c: Ctx, ids: readonly string[]): Promise<LockerFile[]> {
  const list = new Map((await filesOf(c, ids)).map((r) => [r.id, r]));
  return Promise.all(ids.flatMap((id) => (list.has(id) ? [toFile(c.env, list.get(id)!, true)] : [])));
}
