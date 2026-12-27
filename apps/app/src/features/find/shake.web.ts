/** 搖一搖（網頁版）：只在找課頁、而且沒有別的東西蓋著的時候聽。要連續來回甩幾下才算，走路不會誤觸。 */
export type ShakeState = "no" | "ask" | "on";
type Ask = { requestPermission?: () => Promise<"granted" | "denied"> };
const asks = (): Ask | undefined => (globalThis as { DeviceMotionEvent?: Ask }).DeviceMotionEvent;
let allowed = false;
export function shakeState(): ShakeState {
  const m = asks();
  // 電腦也有這個功能的名稱，但是沒有東西可以搖。
  if (!m || !navigator.maxTouchPoints || !matchMedia("(pointer: coarse)").matches) return "no";
  return m.requestPermission && !allowed ? "ask" : "on";
}
/** iPhone 規定一定要他自己按一下才能問。 */
export async function allowShake(): Promise<boolean> {
  return (allowed = (await asks()?.requestPermission?.().catch(() => "denied")) === "granted");
}
/** 多用力才算、幾下、多久以內。 */
const HARD = 15;
const TIMES = 4;
const WITHIN = 1100;
export function onShake(run: () => void): () => void {
  let hits: number[] = [];
  let last: { x: number; y: number; z: number } | null = null;
  const feel = (e: DeviceMotionEvent) => {
    const a = e.accelerationIncludingGravity;
    if (a?.x == null || a.y == null || a.z == null) return;
    const now = { x: a.x, y: a.y, z: a.z };
    const by = last ? Math.hypot(now.x - last.x, now.y - last.y, now.z - last.z) : 0;
    last = now;
    if (by < HARD) return;
    const t = performance.now();
    if (hits.length && t - hits.at(-1)! < 90) return;
    hits = [...hits.filter((h) => t - h < WITHIN), t];
    if (hits.length < TIMES) return;
    hits = [];
    run();
  };
  window.addEventListener("devicemotion", feel);
  return () => window.removeEventListener("devicemotion", feel);
}
