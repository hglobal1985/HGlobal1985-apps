import { adminFirst } from "./admin.ts";
import type { Firsts } from "./def.ts";
import { idFirst } from "./id.ts";
import { studioFirst } from "./studio.ts";
import { talkFirst } from "./talk.ts";
import { walkFirst } from "./walk.ts";
import { watchFirst } from "./watch.ts";

/** 網址只有一段或兩段、不是固定頁面的（/013、/u40/12、/TW…）：先問這是哪一門課、哪個中心、哪個人。 */
const shortPath: Firsts = [
  ["/:a", (p) => [`/at?path=/${p.a}`]],
  ["/:a/:b", (p) => [`/at?path=/${p.a}/${p.b}`]],
  ["/:a/:b/:c", (p) => [`/at?path=/${p.a}/${p.b}/${p.c}`]],
];
/** 固定的頁面優先，短網址排最後。 */
const ALL: Firsts = [...watchFirst, ...walkFirst, ...talkFirst, ...studioFirst, ...idFirst, ...adminFirst, ...shortPath];
/** 不是短網址的第一段（這些頁面沒登記就是沒有要先拿的資料）。 */
const FIXED = /^\/(home|find|chat|me|admin|course|series|brand|center|person|people|albums?|recipes?|search|settings|locker|line|studio|files|login|dev|r)(\/|$)/;
const compiled = ALL.map(([page, paths]) => {
  const names: string[] = [];
  const re = new RegExp(`^${page.replace(/:([a-z]+)/gi, (_, n: string) => (names.push(n), "([^/]+)"))}/?$`);
  return { re, names, paths, short: shortPath.some((x) => x[0] === page) };
});
export function firstData(path: string, search = ""): string[] {
  for (const x of compiled) {
    if (x.short && FIXED.test(path)) continue;
    const m = x.re.exec(path);
    if (m) return x.paths(Object.fromEntries(x.names.map((n, i) => [n, m[i + 1]!])), new URLSearchParams(search)).filter((s): s is string => !!s);
  }
  return [];
}
export type { First, Firsts } from "./def.ts";
