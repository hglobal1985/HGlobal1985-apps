/**
 * 量會員真的感受到的速度（網頁版），悄悄送給伺服器加一格次數，不記是誰。
 *   speed("play", 640);   // 按下去到影片開始動，幾毫秒
 * 打開網站、換一頁由 watch.tsx 自動量；播放器、短影音在影片真的開始動的那一刻呼叫一次。
 */
import type { SpeedKind } from "@shared/ops.ts";

let list: { k: SpeedKind; ms: number }[] = [];
export function speed(k: SpeedKind, ms: number): void {
  if (!(ms > 0) || ms > 120_000) return;
  list.push({ k, ms: Math.round(ms) });
  if (list.length >= 10) flush();
}
function flush(): void {
  if (!list.length) return;
  const body = JSON.stringify({ list });
  list = [];
  navigator.sendBeacon?.("/api/v3/speed", new Blob([body], { type: "application/json" }));
}

let shown = 0;
let pressed = 0;
let started = false;
const see = (type: string, take: (e: PerformanceEntry) => void): void => {
  try {
    new PerformanceObserver((l) => l.getEntries().forEach(take)).observe({ type, buffered: true });
  } catch {
    // 舊瀏覽器量不到這一種，就不量。
  }
};
/** 開始量：打開網站看到畫面的時間（最大的那一塊；量不到的瀏覽器用第一次有東西的時間），離開畫面時送出去。 */
export function watchSpeed(): void {
  if (started) return;
  started = true;
  // 在背後打開的分頁，看到畫面的時間不準，不算。
  const first = performance.getEntriesByType("visibility-state")[0];
  let done = first ? first.name === "hidden" : document.hidden;
  see("largest-contentful-paint", (e) => void (shown = e.startTime));
  see("paint", (e) => void (e.name === "first-contentful-paint" && !shown && (shown = e.startTime)));
  const open = () => {
    if (!done && shown) speed("open", shown);
    done ||= shown > 0;
    flush();
  };
  setTimeout(open, 10_000);
  document.addEventListener("visibilitychange", () => document.hidden && open());
  // 只量「按下去→新的一頁」；按返回鍵的不量（上一頁本來就在，一定比較快，混在一起會看不出真的速度）。
  window.addEventListener("click", () => void (pressed = performance.now()), { capture: true, passive: true });
}
/** 新的一頁畫好了：從按下去到現在。 */
export function pageShown(): void {
  const from = pressed;
  pressed = 0;
  if (!from || performance.now() - from > 20_000) return;
  requestAnimationFrame(() => requestAnimationFrame(() => speed("page", performance.now() - from)));
}
