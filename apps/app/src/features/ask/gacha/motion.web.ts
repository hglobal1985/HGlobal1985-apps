/**
 * 搖手機（網頁版）。安卓直接讀得到，一進扭蛋就能搖。
 * iPhone 規定：這次打開瀏覽器以後第一次讀，一定要在他手指碰畫面的那一刻問，系統會跳出允許視窗，沒有辦法跳過。
 * 所以一進來先安靜地拿一次（這次打開瀏覽器以後允許過的，直接就能搖），拿不到就接在他碰扭蛋的第一下，不另外放按鈕（杜杜龍 2027-01-01）。
 */
import { getPrefs, kv } from "@kit/store";
import type { CanShake, Listen } from "./motion-types.ts";
import { createShake, pullOf } from "./motion-core.ts";

type Asks = { requestPermission?: () => Promise<"granted" | "denied"> };
/** 他按過「不允許」是什麼時候：一個月內不再跳視窗煩他，用按的。 */
const KEY = "hg:shake:v1";
const LEAVE_MS = 30 * 86_400_000;
let now: CanShake | null = null;
const asks = (): Asks["requestPermission"] => (window.DeviceMotionEvent as unknown as Asks | undefined)?.requestPermission;
export function canShake(): CanShake {
  if (now) return now;
  const touch = (navigator.maxTouchPoints ?? 0) > 0 && matchMedia("(pointer: coarse)").matches;
  return (now = !("DeviceMotionEvent" in window) || !touch ? "none" : asks() ? "ask" : "on");
}
/** 跟系統要一次。不是手指碰畫面的那一刻叫的，沒允許過就拿不到（不會跳視窗），回 ask。 */
async function ask(): Promise<CanShake> {
  const want = asks();
  if (canShake() !== "ask" || !want) return canShake();
  try {
    now = (await want.call(window.DeviceMotionEvent)) === "granted" ? "on" : "no";
  } catch {
    return "ask";
  }
  kv.set(KEY, now === "no" ? String(Date.now()) : "on");
  return now;
}
/** 瀏覽器承認的「他碰了畫面」：手指放開、點一下。 */
const TOUCHES = ["touchend", "click"] as const;
const leftAlone = (): boolean => Date.now() - (Number(kv.get(KEY)) || 0) < LEAVE_MS;
/** 他按了扭蛋鈕要進來的那一刻：順便問，進來就能搖。 */
export const wakeShake = (): void => void (canShake() === "ask" && !leftAlone() && ask());
/** 進了扭蛋：能搖就馬上告訴 tell，不能就等他碰扭蛋（標了 data-gacha 的那一塊）的第一下。回傳的叫一次就不等了。 */
export function readyShake(tell: (can: CanShake) => void): () => void {
  let gone = false;
  let busy = false;
  const off = () => {
    gone = true;
    for (const t of TOUCHES) window.removeEventListener(t, touch, true);
  };
  const take = (can: CanShake) => {
    if (gone || can === "ask") return;
    off();
    tell(can);
  };
  function touch(e: Event): void {
    if (busy || !(e.target as Element | null)?.closest?.("[data-gacha]")) return;
    busy = true;
    void ask().then((can) => ((busy = false), take(can)));
  }
  void ask().then((can) => {
    take(can);
    if (gone || leftAlone()) return;
    for (const t of TOUCHES) window.addEventListener(t, touch, true);
  });
  return off;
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
