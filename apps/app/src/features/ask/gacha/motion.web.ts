/**
 * 搖手機（網頁版）。安卓直接讀得到；iPhone 要他按一下、系統會跳出允許視窗，所以只在他按「開啟搖一搖」時才問，不自己跳出來。
 * 允許過的記在這支手機上：下次按大按鈕時順便拿回來，不用再找那一顆。
 */
import { getPrefs, kv } from "@kit/store";
import type { CanShake, Listen } from "./motion-types.ts";
import { createShake, pullOf } from "./motion-core.ts";

type Asks = { requestPermission?: () => Promise<"granted" | "denied"> };
const KEY = "hg:shake:v1";
let now: CanShake | null = null;
const asks = (): Asks["requestPermission"] => (window.DeviceMotionEvent as unknown as Asks | undefined)?.requestPermission;
export function canShake(): CanShake {
  if (now) return now;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 && matchMedia("(pointer: coarse)").matches;
  return (now = !("DeviceMotionEvent" in window) || !touch ? "none" : asks() ? "ask" : "on");
}
/** 一定要在他按下去的那一刻叫。quiet＝只有以前允許過的才問（按大按鈕時順便）。 */
export async function askShake(quiet = false): Promise<CanShake> {
  const ask = asks();
  if (canShake() !== "ask" || !ask || (quiet && kv.get(KEY) !== "on")) return canShake();
  try {
    now = (await ask.call(window.DeviceMotionEvent)) === "granted" ? "on" : "no";
  } catch {
    return "ask"; // 不是按下去的那一刻叫的：下次再問
  }
  kv.set(KEY, now);
  return now;
}
export function listenShake({ rule, onShake, onDone, onNudge, onLean }: Listen): () => void {
  const feel = createShake(rule);
  let said = 0;
  let calm = { x: 0, y: 0, z: 0 };
  // 蘋果和安卓的方向相反。
  const flip = /iPhone|iPad|iPod|Mac/.test(navigator.userAgent) ? 1 : -1;
  const read = (e: DeviceMotionEvent): void => {
    const g = e.accelerationIncludingGravity;
    if (!g || g.x === null || g.y === null || g.z === null) return;
    const [gx, gy, gz] = [g.x * flip, g.y * flip, g.z * flip];
    // 慢慢平均出來的就是重力；剩下的是手在動。
    calm = { x: calm.x + (gx - calm.x) * 0.1, y: calm.y + (gy - calm.y) * 0.1, z: calm.z + (gz - calm.z) * 0.1 };
    const a = e.acceleration;
    const [x, y, z] = a && a.x !== null && a.y !== null && a.z !== null ? [a.x * flip, a.y * flip, a.z * flip] : [gx - calm.x, gy - calm.y, gz - calm.z];
    const got = feel(performance.now(), x, y, z);
    if (got.done !== said) onDone((said = got.done));
    if (got.shake) onShake();
    else if (got.nudge) onNudge(got.nudge.power, got.nudge.x, got.nudge.y);
    // 歪著、轉過來、倒過來拿，蛋就往真的下面滾（杜杜龍 2026-12-31）。
    const to = pullOf(calm.x, calm.y, screen.orientation?.angle ?? 0);
    onLean(to.x, to.y);
  };
  window.addEventListener("devicemotion", read);
  return () => window.removeEventListener("devicemotion", read);
}
/** 震一下（安卓；iPhone 的瀏覽器沒有震動）。 */
export function buzz(how: number | number[]): void {
  if (!getPrefs().buzz) return;
  try {
    navigator.vibrate?.(how);
  } catch {
    /* 瀏覽器不准就算了 */
  }
}
