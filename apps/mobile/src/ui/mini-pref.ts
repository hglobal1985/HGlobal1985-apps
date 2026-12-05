/**
 * 迷你播放器「最後一次的縮小狀態」記憶（杜杜龍 2026-12-05）：使用者最後選的是小圓圖還是小視窗，
 * 下次往下滑自動縮小（封面、影片、音檔都一樣）就照這個狀態；沒選過＝null，由各處用自己的預設（影片＝小視窗，封面與純音檔＝小圓圖）。
 * 只有使用者自己按「最小化／點圓圖恢復」才會改它（MiniWindow 內呼叫）；回到頁面頂端的自動還原不會改。
 */
const KEY = "hglobal:learn:mini-collapsed";
const KEY_AUDIO = "hglobal:learn:mini-collapsed-audio";
let pref: boolean | null = null;
let prefAudio: boolean | null = null;
try {
  if (typeof window !== "undefined") {
    const v = window.localStorage.getItem(KEY);
    pref = v === "1" ? true : v === "0" ? false : null;
    const a = window.localStorage.getItem(KEY_AUDIO);
    prefAudio = a === "1" ? true : a === "0" ? false : null;
  }
} catch {
  /* 沒有本機儲存就只記在記憶體 */
}
/** kind＝audio：純音檔另外記一份（預設小圓圖，不受影片的選擇影響；杜杜龍 2026-12-05）。 */
export const getMiniPref = (kind: "audio" | "other" = "other"): boolean | null => (kind === "audio" ? prefAudio : pref);
export function setMiniPref(v: boolean, kind: "audio" | "other" = "other") {
  if (kind === "audio") prefAudio = v;
  else pref = v;
  try {
    if (typeof window !== "undefined") window.localStorage.setItem(kind === "audio" ? KEY_AUDIO : KEY, v ? "1" : "0");
  } catch {
    /* 忽略 */
  }
}
