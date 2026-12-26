import type { Firsts } from "./def.ts";

/** 「1 會員中心」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const idFirst: Firsts = [
  ["/me/join", () => ["/id/me/profile", "/id/fields/list"]],
  ["/me/apps", () => ["/id/me/apps"]],
  ["/me/assist", () => ["/id/assist/me"]],
  ["/me/invite", () => ["/invite/mine", "/id/me/cards", "/id/me/profile"]],
  ["/join/:code", (p) => [`/invite/from/${p.code}`]],
  ["/me/settings/profile", () => ["/id/me/profile", "/id/fields/list"]],
  ["/me/settings/account", () => ["/id/login/list", "/session/list", "/id/me/profile"]],
  ["/me/settings/badges", () => ["/id/me/profile", "/id/badges/sets"]],
];
