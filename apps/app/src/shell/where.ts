/** 哪一頁要不要分頁列、亮哪一顆（純函式，測試看 tests/shell.test.ts）。 */
import { asksAt, tabOf, type TabKey } from "@shared/routes.ts";

/**
 * 自己佔滿整個畫面的頁：大門、邀請連結的歡迎頁、第一次填資料、編輯工作室、管理中心（它有自己的選單）、LINE 綁定。
 * 聊天室不算：和會員聊天打字的畫面，最下面的分頁列不可以藏起來（杜杜龍 2026-12-18，docs/old-rules/chat.md）；鍵盤打開時才會自己收起。
 */
const ALONE = /^\/(gate|auth|admin|studio|line\/bind|join|me\/join)(\/|$)/;
export const isAlone = (path: string): boolean => ALONE.test(path);
/**
 * 亮哪一顆：分頁自己的頁就亮自己；從別的分頁點進來的頁（課程、中心…），亮的還是「從哪個分頁進來的」那一顆。
 * from＝剛剛停在哪個分頁；直接打開網址進來的沒有，照網址猜（短網址都是課程、中心、人物，算找課；和伺服器先畫的一樣）。
 */
export function litTab(path: string, from: TabKey | null): TabKey {
  const own = tabOf(path);
  if (own && own !== "find") return own;
  if (path === "/find") return "find";
  return from ?? own ?? (asksAt(path) ? "find" : "home");
}
