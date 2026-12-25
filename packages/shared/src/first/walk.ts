import type { Firsts } from "./def.ts";

/** 「6 走」負責的頁面：打開要先拿哪些資料。例：["/home", () => ["/home"]]。 */
export const walkFirst: Firsts = [["/home", () => ["/home"]]];
