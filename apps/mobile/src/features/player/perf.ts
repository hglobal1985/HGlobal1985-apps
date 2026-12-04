/**
 * 播放等待時間診斷（杜杜龍 2026-12-04：安卓按播放常等 5～10 秒，要知道卡在哪一段）。
 * 現在只在記憶體裡計時，不再顯示任何提示。
 */
let t0 = 0;
let marks: string[] = [];
// 診斷提示已永久移除（杜杜龍 2026-12-04）；順便清掉舊手機記下的開關。
try {
  if (typeof window !== "undefined") window.localStorage.removeItem("hgPerf");
} catch {
  /* 忽略 */
}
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
  t0 = 0;
}
