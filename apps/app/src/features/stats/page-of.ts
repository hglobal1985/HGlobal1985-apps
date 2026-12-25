/** 網址 → 統計用的「哪一種頁、哪一個」（純計算，測試看 tests/page-of.test.ts）。 */
import type { At } from "@shared/boot.ts";
import { asksAt, plain } from "@shared/routes.ts";

/** 這幾種有自己的編號，排行榜分得出是哪一個。 */
const KNOWN = ["course", "series", "brand", "center", "person", "locker", "list", "recipe"];
/** at＝伺服器說這個網址是什麼。回 null＝還沒問到，等一下再看；回 undefined＝這一頁不用記。 */
export function pageOf(path: string, search: string, at: At | undefined): [page: string, id: string] | null | undefined {
  const p = plain(path);
  if (p === "/") return ["reels", ""];
  if (/^\/admin(\/|$)/i.test(p)) return ["admin", p];
  if (asksAt(p, search)) return !at ? null : KNOWN.includes(at.kind) ? [at.kind, at.id ?? ""] : undefined;
  const [a = "", b = ""] = p.slice(1).split("/");
  const page = a.toLowerCase();
  if (page === "reel" || page === "r") return ["reels", ""];
  if (page === "recipes" && b && b !== "new") return ["recipe", b];
  if (page === "me" && /^[a-z]+$/.test(b)) return [`me/${b}`, ""];
  // 聊天室、檔案、邀請碼這些私人的編號不記，只記用了哪個功能。
  return /^[a-z][a-z-]{0,30}$/.test(page) ? [page, ""] : undefined;
}
