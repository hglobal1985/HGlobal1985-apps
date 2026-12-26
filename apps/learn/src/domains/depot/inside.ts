/**
 * 檔名、標籤、哪一堂都沒寫到，但是檔案裡面有的：文件每一頁的字、影片裡講過的話。
 * 打不開的檔案不能說裡面有什麼（看得到檔名的人不一定看得到內容）：叫的人先把上鎖的拿掉。
 */
import type { Ctx } from "../../kernel/ctx.ts";
import { wroteKeys } from "../previews/find.ts";
import { saidFiles, saidLines } from "../speech/find.ts";
import type { Item } from "./items.ts";

/** 內文搜尋剛好不能用：照樣給檔名找到的。 */
const quiet = <T>(p: Promise<T>, none: T): Promise<T> => p.catch(() => none);
export async function insideOf(c: Ctx, q: string): Promise<(x: Item) => string | undefined> {
  const [wrote, said, lines] = await Promise.all([quiet(wroteKeys(c, q), new Map<string, string>()), quiet(saidFiles(c, q, ""), new Map()), quiet(saidLines(c, q, 60), [])]);
  const lesson = new Map(lines.map((x) => [x.lesson, x.text]));
  return (x) => {
    const on = x.key ? wrote.get(x.key) : undefined;
    if (on) return on;
    if (x.kind !== "video") return undefined;
    const main = x.uses.find((u) => u.f.main && lesson.has(u.l.id));
    return x.own ? said.get(x.id)?.text : main && lesson.get(main.l.id);
  };
}
