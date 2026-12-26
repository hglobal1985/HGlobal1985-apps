/**
 * 後台的每一頁：一頁一個檔放在 apps/app/pages/admin/，寫法跟 app/ 一樣、檔名就是網址，用到才下載。
 * 不放在 app/ 是因為那裡每一頁「要下載哪些檔」都寫在第一包：後台的頁一多，會員第一次打開就變慢。
 * 網址裡的名字（[day].tsx）用 useAdminParams() 拿；「?」後面的照常用 useLocalSearchParams()。
 */
import { useLocalSearchParams } from "expo-router";
import { createContext, lazy, Suspense, useContext, useMemo, type ComponentType } from "react";
import { namesIn, matcher } from "@/shell/match.ts";
import { Waiting } from "@/shell/waiting.tsx";

type Page = { default: ComponentType };
const all = require.context("../../../pages/admin", true, /\.tsx$/, "lazy") as { (key: string): Page | Promise<Page>; keys(): string[] };
const find = matcher(all.keys());
const load = async (key: string): Promise<Page> => all(key);
const made = new Map<string, ComponentType>();
function partOf(key: string): ComponentType {
  const had = made.get(key);
  if (had) return had;
  const part = lazy(() => load(key));
  made.set(key, part);
  return part;
}
/** 手指一碰到連結就先下載（shell/routes.web.ts 叫）。 */
export const warm = (path: string): Promise<unknown> => load(find(path.replace(/^\/admin/, "") || "/") ?? "./index.tsx").catch(() => undefined);

const Names = createContext<Record<string, string>>({});
export const useAdminParams = <T extends Record<string, string>>(): Partial<T> => useContext(Names) as Partial<T>;

export default function AdminPages() {
  // 只看自己這一頁的網址：蓋在下面的那幾頁，不可以跟著最上面那一頁換。
  const { page } = useLocalSearchParams<{ page?: string | string[] }>();
  const path = `/${[page ?? []].flat().map(encodeURIComponent).join("/")}`;
  const key = find(path) ?? "./[room].tsx";
  const names = useMemo(() => namesIn(key, path), [key, path]);
  const Part = partOf(key);
  return (
    <Names.Provider value={names}>
      <Suspense fallback={<Waiting />}>
        <Part />
      </Suspense>
    </Names.Provider>
  );
}
