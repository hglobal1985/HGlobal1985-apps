import { asksAt, atUrl } from "../routes.ts";
import { adminFirst } from "./admin.ts";
import type { Firsts } from "./def.ts";
import { idFirst } from "./id.ts";
import { studioFirst } from "./studio.ts";
import { talkFirst } from "./talk.ts";
import { walkFirst } from "./walk.ts";
import { watchFirst } from "./watch.ts";

const ALL: Firsts = [...watchFirst, ...walkFirst, ...talkFirst, ...studioFirst, ...idFirst, ...adminFirst];
const compiled = ALL.map(([page, paths]) => {
  const names: string[] = [];
  const re = new RegExp(`^${page.replace(/:([a-z]+)/gi, (_, n: string) => (names.push(n), "([^/]+)"))}/?$`);
  return { re, names, paths };
});
/**
 * 打開 path 要先拿哪些資料。短網址（/013、/u40/12、/TW…）先問這是哪一門課、哪個中心、哪個人，
 * 知道以後那一頁的資料由回答裡的 first 接著拿。
 */
export function firstData(path: string, search = ""): string[] {
  if (asksAt(path, search)) return [atUrl(path, search)];
  for (const x of compiled) {
    const m = x.re.exec(path);
    if (m) return x.paths(Object.fromEntries(x.names.map((n, i) => [n, m[i + 1]!])), new URLSearchParams(search)).filter((s): s is string => !!s);
  }
  return [];
}
export type { First, Firsts } from "./def.ts";
