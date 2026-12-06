/**
 * 迷你播放器「最後一次的縮小狀態」記憶（杜杜龍 2026-12-06 全 APP 統一）：預設優先縮成最小圓形（小圓圖）；
 * 使用者自己改過（按「最小化」變圓形／點圓圖展開成小視窗）就記住最後的習慣，下次往下滑自動縮小（封面、影片、音檔都一樣）照這個狀態。
 * 沒選過＝null，各處一律用 `?? true`（圓形）。只有使用者自己操作才會改它（MiniWindow 內呼叫）；回到頁面頂端的自動還原不會改。
 * 影片、音檔、封面共用同一份記憶（不再分開記）；`kind` 參數保留只是相容舊呼叫，已不分類。
 */
const KEY = "hglobal:learn:mini-collapsed";
let pref: boolean | null = null;
try {
  if (typeof window !== "undefined") {
    const v = window.localStorage.getItem(KEY);
    pref = v === "1" ? true : v === "0" ? false : null;
  }
} catch {
  /* 沒有本機儲存就只記在記憶體 */
}
export const getMiniPref = (_kind: "audio" | "other" = "other"): boolean | null => pref;
export function setMiniPref(v: boolean, _kind: "audio" | "other" = "other") {
  pref = v;
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* 忽略 */
  }
}
