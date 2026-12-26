import type { AdminPage } from "./def.ts";
import { adminPages } from "./admin.ts";
import { idPages } from "./id.ts";
import { leadPages } from "./lead.ts";
import { studioPages } from "./studio.ts";
import { talkPages } from "./talk.ts";
import { walkPages } from "./walk.ts";
import { watchPages } from "./watch.ts";
import type { Card } from "../member.ts";
import { type Moved, mover } from "../routes.ts";

/** 全部的後台頁。要新增：放進自己那一區的檔案。 */
export const PAGES: readonly AdminPage[] = [...adminPages, ...studioPages, ...idPages, ...walkPages, ...talkPages, ...watchPages, ...leadPages];
const byCode = new Map(PAGES.map((p) => [p.code, p]));
export const pageOf = (code: string): AdminPage | undefined => byCode.get(code);
/** 這個人能不能用這一頁。沒登記的頁誰都不能用。 */
export const canPage = (v: Pick<Card, "roles"> | null | undefined, code: string): boolean => {
  const p = byCode.get(code);
  return !!p && !!v && v.roles.some((r) => p.roles.includes(r.role));
};
/** 看得到管理中心的人（至少有一頁可以用）。 */
export const canAdmin = (v: Pick<Card, "roles"> | null | undefined): boolean => !!v && PAGES.some((p) => v.roles.some((r) => p.roles.includes(r.role)));
/** 決定拿掉的功能（docs/new/list/拿掉.md），舊的網址還是有地方去：權限改看職務，檢舉在「今天」處理，其他的回到全部功能。 */
const RETIRED: readonly Moved[] = [
  ["/admin/perms", "/admin/roles"],
  ["/admin/comments", "/admin"],
  ...["elder-features", "mini-bubble-rules", "source-lab", "source-lab-reel", "ui-templates"].map((x): Moved => [`/admin/${x}`, "/admin/all"]),
];
/** 舊的後台網址換成新的（各頁登記的 old；可以寫 :id）；不用換就回 null。 */
export const movedAdmin = mover([...PAGES.flatMap((p) => (p.old ?? []).filter((o) => o !== p.path).map((o): Moved => [o, p.path])), ...RETIRED]);
export * from "./def.ts";
