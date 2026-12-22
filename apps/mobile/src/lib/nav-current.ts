/**
 * 目前算在哪一個主選單分頁裡（杜杜龍 2026-12-22 回報：從「我」進到 LINE雲端頻道的檔案頁後，主選單的「我」沒有返回小箭頭）。
 *
 * 檔案頁、個人頁、我的空間、報名紀錄…從好幾個分頁都進得去，網址看不出屬於誰；以前就變成六個按鈕都沒亮、也沒有箭頭。
 * 規則：網址認得出來就照網址；認不出來＝沿用「從哪個分頁進來的」，那一顆維持亮著並顯示返回小箭頭，按下去回到它的主頁。
 * 直接打開分享連結進來的（這次還沒走過任何分頁）才沒有。新增頁面不用另外登記，自動適用。
 */
type TabLike = { key: string; match: (p: string) => boolean };
export const tabKeyOf = (pathname: string, tabs: TabLike[], from: string | null): string | null => tabs.find((t) => t.match(pathname))?.key ?? from;

// 記在這個瀏覽器分頁裡：重新整理、手機把分頁收起來再打開都還在，關掉分頁才清掉。
const KEY = "nav-tab-v1";
const box = () => (typeof sessionStorage === "undefined" ? null : sessionStorage);
let last: string | null | undefined;
export function lastTab(): string | null {
  if (last === undefined) {
    try {
      last = box()?.getItem(KEY) ?? null;
    } catch {
      last = null;
    }
  }
  return last;
}
export function rememberTab(key: string): void {
  if (last === key) return;
  last = key;
  try {
    box()?.setItem(KEY, key);
  } catch {
    /* 存不進去就只記在這次開啟期間 */
  }
}
