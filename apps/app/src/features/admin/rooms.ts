/** 管理中心的房間：網址、誰看得到、目前在哪一間（純函式，測試看 tests/admin-rooms.test.ts）。 */
import { canPage, PAGES, ROOMS, type AdminPage, type Room } from "@shared/pages/index.ts";
import type { Card } from "@shared/member.ts";

type Who = Pick<Card, "roles"> | null | undefined;
export const roomPath = (r: Room): string => (r === "today" ? "/admin" : `/admin/${r}`);
/** 這個人在這個房間可以用的頁。 */
export const pagesIn = (room: Room, v: Who): AdminPage[] => PAGES.filter((p) => p.room === room && canPage(v, p.code));
/** 這個人看得到的房間：「今天」一定有，其他的至少要有一頁可以用。 */
export const roomsOf = (v: Who): (typeof ROOMS)[number][] => ROOMS.filter((r) => r.key === "today" || pagesIn(r.key, v).length > 0);
/** 網址在哪一間；「全部」那一頁和認不出來的是 null。 */
export function roomAt(path: string): Room | null {
  const clean = path.replace(/\/+$/, "") || "/admin";
  if (clean === "/admin") return "today";
  const own = ROOMS.find((r) => roomPath(r.key) === clean);
  if (own) return own.key;
  // 頁面自己的網址：比最長的那一個（/admin/files/xx 算 /admin/files）。「今天」是 /admin 本身，不可以把後面的每一頁都算成它的。
  const page = PAGES.filter((p) => p.path !== "/admin" && (clean === p.path || clean.startsWith(`${p.path}/`))).sort((a, b) => b.path.length - a.path.length)[0];
  return page?.room ?? null;
}
/** 手機下面那一列亮哪一格。 */
export const cellAt = (path: string): "today" | "content" | "people" | "all" => {
  const r = roomAt(path);
  return r === "today" || r === "content" || r === "people" ? r : "all";
};
