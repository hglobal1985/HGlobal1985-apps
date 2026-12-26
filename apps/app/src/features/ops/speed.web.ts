/**
 * 量會員真的感受到的速度（網頁版），悄悄送給伺服器加一格次數，不記是誰。
 *   speed("play", 640);   // 按下去到影片開始動，幾毫秒
 * 打開網站、換一頁由 watch.tsx 自動量；縮小以後回來在 shell/resume.web.ts；播放器、短影音在影片真的開始動的那一刻呼叫一次。
 * 沒有網路、畫面卡住自動救回來，也用同一條路送（只數次數）。
 */
import { RELOADED } from "@kit/data/reload.web.ts";
import { kv, tabKv } from "@kit/store";
import { type MishapKind, MISHAPS, type SpeedKind } from "@shared/ops.ts";

type Kind = SpeedKind | MishapKind;
let list: { k: Kind; ms: number }[] = [];
export function speed(k: Kind, ms: number): void {
  if (!(ms > 0) || ms > 120_000) return;
  list.push({ k, ms: Math.round(ms) });
  // 只數次數的馬上送：等一下可能就重新打開了。
  if (list.length >= 10 || Object.hasOwn(MISHAPS, k)) flush();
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
/** 這次打開是哪一種：短影音第一次來、來過了（由離線程式接手的）、直接打開其他頁。 */
function opened(nav: PerformanceNavigationTiming | undefined): SpeedKind {
  if (new URL(nav?.name || location.href).pathname !== "/") return "open";
  return nav?.workerStart || navigator.serviceWorker?.controller ? "again" : "first";
}
const LOST = "hg-offline-at";
/** 斷線的時候送不出去：先記在手機，有網路了（或下次打開）再算一次。 */
function watchNet(): void {
  const back = () => {
    if (!navigator.onLine || !kv.get(LOST)) return;
    kv.del(LOST);
    speed("offline", 1);
  };
  window.addEventListener("offline", () => kv.set(LOST, "1"));
  window.addEventListener("online", back);
  back();
}
/** 開始量：打開網站看到畫面的時間（最大的那一塊；量不到的瀏覽器用第一次有東西的時間），離開畫面時送出去。 */
export function watchSpeed(): void {
  if (started) return;
  started = true;
  const nav = performance.getEntriesByType("navigation")[0] as PerformanceNavigationTiming | undefined;
  const kind = opened(nav);
  // 網站剛更新、舊的程式檔不見了，剛才自己重新打開過：現在真的又打開了，算救回來一次。
  if (nav?.type === "reload" && Date.now() - Number(tabKv.get(RELOADED) ?? 0) < 30_000) speed("saved", 1);
  watchNet();
  // 在背後打開的分頁，看到畫面的時間不準，不算。
  const first = performance.getEntriesByType("visibility-state")[0];
  let done = first ? first.name === "hidden" : document.hidden;
  see("largest-contentful-paint", (e) => void (shown = e.startTime));
  see("paint", (e) => void (e.name === "first-contentful-paint" && !shown && (shown = e.startTime)));
  const open = () => {
    if (!done && shown) speed(kind, shown);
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
