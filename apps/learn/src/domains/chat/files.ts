/**
 * 聊天裡的檔案：聊天只記檔案編號，檔案本身是傳的人自己的雲端檔案，不存第二份。
 * 這裡是聊天和雲端檔案（locker）之間唯一的出入口。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import { st, write } from "../../kernel/db.ts";
import type { ChatFile, FileKind } from "../../shared.ts";
import { chatFolder } from "../locker/folders.ts";
import { levelFor, ownerOf } from "../locker/quota.ts";
import { rawUrl } from "../locker/raw.ts";
import { type FileRow, filesOf, thumbOf } from "../locker/rows.ts";
import { type From, linkOf, saveLink } from "../locker/save.ts";

const KIND: Partial<Record<FileKind, ChatFile["kind"]>> = { image: "image", video: "video", audio: "audio" };
async function toChat(b: Base, r: FileRow): Promise<ChatFile> {
  const [url, thumb] = await Promise.all([rawUrl(b.env, r.file_key, { name: r.name }), thumbOf(b.env, r)]);
  return {
    id: r.id, name: r.name, kind: r.file_key ? (KIND[r.kind] ?? "file") : "link", size: r.bytes,
    ...(url ? { url } : {}), ...(thumb ? { thumb } : {}), ...(r.width > 0 && r.height > 0 ? { ratio: Math.round((r.width / r.height) * 1000) / 1000 } : {}), ...(r.seconds ? { seconds: r.seconds } : {}),
    ...(r.file_key || !r.url ? {} : { link: r.url }),
  };
}
/** 這幾個檔案現在的樣子（有時效的網址、縮圖）；已經刪掉的不會在結果裡。在同一個聊天室裡就看得到，不看檔案自己的「誰看得到」。 */
export async function chatFiles(b: Base, ids: readonly string[]): Promise<Map<string, ChatFile>> {
  return new Map((await Promise.all((await filesOf(b, ids)).map((r) => toChat(b, r)))).map((f) => [f.id, f]));
}
/** 確認這幾個都是我自己的檔案（別人的、刪掉的不可以傳）；照原本的順序回。 */
export async function myFiles(c: Ctx, ids: readonly string[]): Promise<ChatFile[]> {
  const mine = new Map((await filesOf(c, ids)).filter((r) => r.owner_id === c.self.id).map((r) => [r.id, r]));
  return Promise.all(ids.flatMap((id) => mine.get(id) ?? []).map((r) => toChat(c, r)));
}

/**
 * 聊天傳過的檔案和網址，自動收進傳的人自己的「聊天檔案」資料夾：放在最外層的搬進去，已經被他放到別處的不動。
 * 創辦人的檔案只搬從聊天傳的：他原本放在外面給白金以上看的，搬進去就沒有人看得到了。
 */
export async function keepInFolder(b: Base, owner: string, files: readonly string[], urls: readonly string[]): Promise<void> {
  const o = await ownerOf(b, owner);
  if (!o.can) return;
  const folder = await chatFolder(b, owner);
  const from: From = { owner: o, by: owner, source: "chat", level: levelFor(o, "chat"), folder };
  const had = [...files];
  for (const u of urls) {
    // 一個網址存不進去（例如空間對不到），不影響其他的。
    const s = linkOf(u) ? await saveLink(b, from, u).catch((e) => (console.error("聊天裡的網址沒有存成：", (e as Error).message), null)) : null;
    if (s?.had) had.push(s.id);
  }
  if (had.length) await write(b.db, [st(b.db, `UPDATE locker_files SET folder_id = ? WHERE owner_id = ? AND folder_id = ''${o.card.founder ? " AND source = 'chat'" : ""} AND id IN (SELECT value FROM json_each(?))`, folder, owner, JSON.stringify(had))]);
}
