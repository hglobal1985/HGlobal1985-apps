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

/** 「6 走」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const walkFirst: Firsts = [
  ["/home", () => ["/home"]],
  // 蓋在找課上面的人物、依類別有自己的資料；有打字的要等搜尋結果，標題列先不拿。
  ["/find", (_p, q) => [q.get("tab") === "people" ? "/find/people" : q.get("by") || q.get("q") ? null : "/find"]],
  ["/rank", () => ["/rank?span=week"]],
  ["/album", () => ["/albums"]],
  ["/album/:a", (p) => [albumUrl(p.a!)]],
  ["/album/:a/:b", (p) => [albumUrl(`${p.a}/${p.b}`)]],
  ["/album/:a/:b/:c", (p) => [albumUrl(`${p.a}/${p.b}/${p.c}`)]],
  ["/me", () => ["/me"]],
  ["/me/history", (_p, q) => [`/me/history?tab=${q.get("tab") === "done" ? "done" : "open"}`]],
  ["/me/likes", () => ["/me/likes"]],
  ["/me/stage", () => ["/me/stage"]],
  ["/me/team", () => ["/me/team"]],
  ["/me/orders", () => ["/orders"]],
  ["/recipes", () => ["/recipes"]],
  ["/recipes/:id", (p) => (p.id === "new" ? [] : [`/recipes/${p.id}`])],
  ["/recipes/:id/edit", (p) => [`/recipes/${p.id}`, "/recipes"]],
  ["/me/lists", () => ["/lists"]],
  ["/me/lists/:id", (p) => [`/lists/${p.id}`]],
  ["/course/:id/join", (p) => [`/courses/${p.id}/join`]],
];
