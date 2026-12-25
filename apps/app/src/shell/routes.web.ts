/**
 * 哪個網址要下載哪一個程式檔（網頁版）。每一頁都是用到才下載：手指一碰到連結就先下載，按下去時多半已經好了。
 * 名單由打包工具從 app/ 資料夾自動產生，新增頁面不用來這裡登記。
 */
import { ctx } from "expo-router/_ctx";
import { matcher } from "./match.ts";

type Ctx = ((key: string) => unknown) & { keys(): string[] };
const all = ctx as unknown as Ctx;
const find = matcher(all.keys());
const got = new Set<string>();

/** 下載那一頁的程式；已經有了就回 null。 */
export function loadPage(path: string): Promise<unknown> | null {
  const key = find(path);
  if (!key || got.has(key)) return null;
  return Promise.resolve(all(key)).then(
    () => void got.add(key),
    () => undefined, // 下載失敗先不管，真的換過去時會再試、也會顯示原因
  );
}
