/**
 * 佈景換新了，手機先拿出來的卻是上次存的舊畫面：馬上整頁換成新的，不用再開一次（杜杜龍 2026-12-27：「每次更新佈景主題時，全員登入時都能強制更新換新」）。
 * 只有佈景真的換了才會這樣；平常更新別的功能，照樣等他換頁時才順便換。
 */
import { lookOld, type Run } from "../../../../packages/shared/src/festival.ts";

const root = document.documentElement;
/** 剛打開的這幾秒：還沒開始看，整頁換掉不算打斷他。 */
export const JUST = 6000;
/** 伺服器現在的佈景（live），這一頁換不過去：要整頁重新拿。 */
export function lookChanged(live = root.dataset.live ?? ""): boolean {
  try {
    return lookOld(root.dataset.look ?? "", live, JSON.parse(root.dataset.fest ?? "[]") as Run[], Date.now());
  } catch {
    return false;
  }
}
/** 同一款只強制換一次：萬一換完還是一樣（手機的時間不對、新舊兩版同時在線上），不會一直重新整理。記不起來就不換。 */
export function onceFor(live: string): boolean {
  try {
    if (sessionStorage.getItem("hg:look") === live) return false;
    sessionStorage.setItem("hg:look", live);
    return true;
  } catch {
    return false;
  }
}
/** 離線程式說伺服器現在是哪一款（sw/store.ts 的 tellLook）。過了那幾秒才知道的先記著，App 等他換頁時再換（src/shell/watch.web.ts）。 */
export function hearLook(): void {
  const sw = navigator.serviceWorker;
  sw?.addEventListener("message", ({ data }: MessageEvent<{ hg?: string; live?: string } | null>) => {
    if (data?.hg !== "look" || !data.live) return;
    root.dataset.live = data.live;
    if (performance.now() < JUST && lookChanged() && onceFor(data.live)) location.reload();
  });
  sw?.startMessages?.();
}
