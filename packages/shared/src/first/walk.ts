import type { Firsts } from "./def.ts";

/** 「6 走」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const walkFirst: Firsts = [
  ["/home", () => ["/home"]],
  // 蓋在找課上面的人物、依類別有自己的資料；有打字的要等搜尋結果，標題列先不拿。
  ["/find", (_p, q) => [q.get("tab") === "people" ? "/find/people" : q.get("by") || q.get("q") ? null : "/find"]],
  ["/rank", () => ["/rank?span=week"]],
  ["/me/orders", () => ["/orders"]],
  ["/recipes", () => ["/recipes"]],
  ["/recipes/:id", (p) => (p.id === "new" ? [] : [`/recipes/${p.id}`])],
  ["/recipes/:id/edit", (p) => [`/recipes/${p.id}`, "/recipes"]],
  ["/me/lists", () => ["/lists"]],
  ["/me/lists/:id", (p) => [`/lists/${p.id}`]],
  ["/course/:id/join", (p) => [`/courses/${p.id}/join`]],
];
