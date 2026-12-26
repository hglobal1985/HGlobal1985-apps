/**
 * 哪個網址要下載哪一個程式檔（網頁版）。每一頁都是用到才下載：手指一碰到連結就先下載，按下去時多半已經好了。
 * 名單由打包工具從 app/ 資料夾自動產生，新增頁面不用來這裡登記。
 */
import { ctx } from "expo-router/_ctx";
import { matcher } from "./match.ts";

type Page = { warm?: (path: string) => unknown };
type Ctx = ((key: string) => Page | Promise<Page>) & { keys(): string[] };
const all = ctx as unknown as Ctx;
const find = matcher(all.keys());
const got = new Set<string>();

/** 下載那一頁的程式；已經有了就回 null。後台的頁在第二層（features/admin/pages.tsx），要再往裡面抓一次。 */
export function loadPage(path: string): Promise<unknown> | null {
  const key = find(path);
  if (!key || got.has(key) || got.has(path)) return null;
  const load = async () => {
    const m = await all(key);
    await m.warm?.(path);
    got.add(m.warm ? path : key);
  };
  return load().catch(() => undefined); // 下載失敗先不管，真的換過去時會再試、也會顯示原因
}
