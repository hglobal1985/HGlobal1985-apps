/**
 * 迷你播放器「最後一次的縮小狀態」記憶（杜杜龍 2026-12-05）：使用者最後選的是小圓圖還是小視窗，
 * 下次往下滑自動縮小（封面、影片、音檔都一樣）就照這個狀態；沒選過＝null，由各處用自己的預設（影片＝小視窗，封面與純音檔＝小圓圖）。
 * 只有使用者自己按「最小化／點圓圖恢復」才會改它（MiniWindow 內呼叫）；回到頁面頂端的自動還原不會改。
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
export const getMiniPref = (): boolean | null => pref;
export function setMiniPref(v: boolean) {
  pref = v;
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(KEY, v ? "1" : "0");
  } catch {
    /* 忽略 */
  }
}
