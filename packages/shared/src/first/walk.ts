import { opens } from "../walk/opens.ts";
import type { Firsts } from "./def.ts";

/** 相簿的一類、一本、一張：網址上的字有沒有轉成 %E4 都一樣，伺服器和 App 才會拿同一份。 */
export function albumUrl(path: string): string {
  let plain = path;
  try {
    plain = decodeURIComponent(path);
  } catch {
    /* 網址壞掉就用原樣 */
  }
  return `/albums/at?path=${encodeURIComponent(plain)}`;
}

/** 找課 ?in=series:編號 → 那一格裡面的資料；網址要和 apps/app/src/features/find/tile.tsx 的 insideUrl 一樣，才會是同一份。 */
export function insideOf(v: string | null): string | null {
  const at = v?.indexOf(":") ?? -1;
  return v && at > 0 && opens(v.slice(0, at)) && at < v.length - 1 ? `/find/in?kind=${v.slice(0, at)}&id=${encodeURIComponent(v.slice(at + 1))}` : null;
}

/** 「6 走」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const walkFirst: Firsts = [
  ["/home", () => ["/home"]],
  // 蓋在找課上面的人物、依類別有自己的資料；有打字的要等搜尋結果，每一區的封面先不拿；在原地打開的那一格（?in=）裡面的也一起拿。
  ["/find", (_p, q) => (q.get("tab") === "people" ? ["/find/people"] : q.get("by") || q.get("q") ? [] : ["/find", insideOf(q.get("in"))])],
  ["/rank", () => ["/rank?span=week"]],
  ["/album", () => ["/albums"]],
  ["/album/:a", (p) => [albumUrl(p.a!)]],
  ["/album/:a/:b", (p) => [albumUrl(`${p.a}/${p.b}`)]],
  ["/album/:a/:b/:c", (p) => [albumUrl(`${p.a}/${p.b}/${p.c}`)]],
  ["/me", () => ["/me"]],
  ["/me/history", (_p, q) => [`/me/history?tab=${q.get("tab") === "done" ? "done" : "open"}`]],
  ["/me/likes", () => ["/me/likes"]],
  ["/me/stage", () => ["/me/stage"]],
  ["/me/orders", () => ["/orders"]],
  ["/recipes", () => ["/recipes"]],
  ["/recipes/:id", (p) => (p.id === "new" ? [] : [`/recipes/${p.id}`])],
  ["/recipes/:id/edit", (p) => [`/recipes/${p.id}`, "/recipes"]],
  ["/me/lists", () => ["/lists"]],
  ["/me/lists/ask", () => ["/ask/kept"]],
  ["/me/lists/:id", (p) => [`/lists/${p.id}`]],
  ["/course/:id/join", (p) => [`/courses/${p.id}/join`]],
];
