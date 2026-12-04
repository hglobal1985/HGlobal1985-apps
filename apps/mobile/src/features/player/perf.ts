import { flashText } from "@/ui/flash-notice";

/**
 * 播放等待時間診斷（杜杜龍 2026-12-04：安卓按播放常等 5～10 秒，要知道卡在哪一段）。
 * 平常完全不動作；用網址加 ?perf=1 開啟一次（記在這支手機），之後每次播放開始時顯示一行：
 * 從按下播放起算的累計秒數，例如「授權 0.8s · 清單 1.6s · 首段 6.2s · 開始 6.4s」。要關掉：網址加 ?perf=0。
 */
let t0 = 0;
let marks: string[] = [];
const on = () => {
  try {
    if (typeof window === "undefined") return false;
    const q = new URLSearchParams(window.location.search).get("perf");
    if (q === "1" || q === "0") window.localStorage.setItem("hgPerf", q);
    return window.localStorage.getItem("hgPerf") === "1";
  } catch {
    return false;
  }
};
const now = () => (typeof performance !== "undefined" ? performance.now() : Date.now());
export function perfStart() {
  t0 = now();
  marks = [];
}
export function perfMark(label: string) {
  if (!t0 || marks.some((m) => m.startsWith(label))) return;
  marks.push(`${label} ${((now() - t0) / 1000).toFixed(1)}s`);
}
export function perfDone() {
  if (!t0) return;
  perfMark("開始");
  if (on()) flashText(marks.join(" · "));
  t0 = 0;
}
