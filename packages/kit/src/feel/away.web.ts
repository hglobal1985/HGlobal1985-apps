/**
 * 會員離開 App 了沒：縮小、切到別的 App、鎖螢幕、接電話。背景音樂和按鈕音效都靠這裡馬上停（杜杜龍 2026-12-28 回報縮小以後還在放，吵到他講電話）。
 * 手機不一定會說「看不到了」（來電蓋在上面、分割畫面、有些 iPhone 的桌面 App），所以離開焦點也算；電腦只是點別的視窗不算。
 */
/** 0 在看；1 還看得到，但是在用別的（電話、系統的視窗）；2 看不到了。 */
export type Away = 0 | 1 | 2;
let state: Away = document.hidden ? 2 : 0;
const subs: ((now: Away) => void)[] = [];
export const awayNow = (): Away => state;
/** 馬上叫，不等畫面重畫：縮小以後手機隨時會把程式凍住。 */
export const onAway = (fn: (now: Away) => void): void => void subs.push(fn);

const set = (next: Away) => {
  if (next === state) return;
  state = next;
  subs.forEach((f) => f(next));
};
const look = () => set(document.hidden ? 2 : 0);
document.addEventListener("visibilitychange", look);
document.addEventListener("freeze", () => set(2));
document.addEventListener("resume", look);
addEventListener("pagehide", () => set(2));
addEventListener("pageshow", look);
addEventListener("focus", look);
// 有些手機回來時不會說：手指碰得到就是回來了。
addEventListener("pointerdown", () => state && look(), { capture: true, passive: true });
if (matchMedia("(pointer: coarse)").matches) {
  // 點進影片的外框也會離開焦點，那時整頁還是算有焦點。
  addEventListener("blur", () => setTimeout(() => !state && !document.hasFocus() && set(1)));
}
