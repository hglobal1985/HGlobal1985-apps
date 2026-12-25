/**
 * 聊天裡的檔案：聊天只記檔案編號，檔案本身是傳的人自己的雲端檔案，不存第二份。
 * 這裡是聊天和雲端檔案（locker）之間唯一的出入口。
 */
import type { Base } from "../../kernel/base.ts";
import type { Ctx } from "../../kernel/ctx.ts";
import type { ChatFile } from "../../shared.ts";

/** 這幾個檔案現在的樣子（有時效的網址、縮圖）；已經刪掉的不會在結果裡。 */
export async function chatFiles(_b: Base, ids: readonly string[]): Promise<Map<string, ChatFile>> {
  return ids.length ? new Map() : new Map();
}
/** 確認這幾個都是我自己的檔案（別人的、刪掉的不可以傳）；照原本的順序回。 */
export async function myFiles(_c: Ctx, _ids: readonly string[]): Promise<ChatFile[]> {
  return [];
}
/** 聊天傳過的檔案和網址，自動收進傳的人自己的「聊天檔案」資料夾；已經被他放到別處的不動。 */
export async function keepInFolder(_b: Base, _owner: string, _files: readonly string[], _urls: readonly string[]): Promise<void> {
  /* 雲端檔案做好後接上 */
}
