import { useEffect, useSyncExternalStore } from "react";

/**
 * 「轉橫式會自動全螢幕／不再提醒」（杜杜龍 2026-12-05；2026-12-23 改位置）：以前整片暗底蓋在影片正中央 3 秒，影片剛開始就看不到。
 * 現在顯示在播放器正下方「正在播的教材名稱」那一列（features/likes/like-pill.tsx 的 NowLikeBar），3 秒後變回教材名稱，完全不碰影片。
 * 沒有那一列的地方（附件影音、雲端頻道單一檔案頁…）才退回影片上緣一條小膠囊（player-layer.web.tsx）。
 */
const OFF = "hglobal:learn:rotate-hint-off";
let on = false;
let bars = 0;
const subs = new Set<() => void>();
const tell = () => subs.forEach((f) => f());
const sub = (f: () => void) => {
  subs.add(f);
  return () => void subs.delete(f);
};

export function setRotateHint(v: boolean): void {
  if (on === v) return;
  on = v;
  tell();
}
export function rotateHintOff(): boolean {
  try {
    return localStorage.getItem(OFF) === "1";
  } catch {
    return false; // 讀不到就照常提醒
  }
}
/** 「不再提醒」：記在這支手機，永久關閉。 */
export function neverRotateHint(): void {
  try {
    localStorage.setItem(OFF, "1");
  } catch {
    /* 存不了就只關這一次 */
  }
  setRotateHint(false);
}
/** 播放器下方那一列用：登記「這裡會顯示」，並拿到現在要不要顯示。 */
export function useRotateHintBar(): boolean {
  useEffect(() => {
    bars++;
    tell();
    return () => {
      bars--;
      tell();
    };
  }, []);
  return useSyncExternalStore(sub, () => on, () => false);
}
/** 影片上緣的小膠囊用：只有畫面上沒有那一列時才顯示。 */
export const useRotateHintPill = (): boolean => useSyncExternalStore(sub, () => on && bars === 0, () => false);
