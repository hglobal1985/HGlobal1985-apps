/** 滾輪停下來多久才算「這一次滾完了」；以及換一支至少要隔多久（等平滑捲動走完）。 */
export const WHEEL_QUIET_MS = 280;
export const WHEEL_MIN_MS = 500;

export type WheelGate = { at: number; last: number; sum: number };
export const newWheelGate = (): WheelGate => ({ at: -Infinity, last: -Infinity, sum: 0 });
/**
 * 一次滾輪動作只換一支（杜杜龍 2026-12-22：電腦滑鼠滾輪有時一次跳 2～3 支）。
 * 收到一個滾輪事件，回傳要往哪換（1 下一支、-1 上一支、0 不動）。換過之後，要等滾輪真的停下來（連續 WHEEL_QUIET_MS 沒有事件）
 * 而且至少過了 WHEEL_MIN_MS 才接受下一次——滑鼠用力一滾、觸控板的慣性都會連續送出幾十個事件，全部算同一次。
 */
export function wheelStep(g: WheelGate, dy: number, now: number): -1 | 0 | 1 {
  const quiet = now - g.last > WHEEL_QUIET_MS;
  g.last = now;
  if (quiet) g.sum = 0;
  // 換過了：同一次滾動還沒停（at 是這一次滾動換支的時間），或平滑捲動還沒走完，一律不再動。
  if (g.at > -Infinity) {
    if (!quiet || now - g.at < WHEEL_MIN_MS) return 0;
    g.at = -Infinity;
  }
  g.sum += dy;
  if (Math.abs(g.sum) < 8) return 0; // 觸控板輕輕碰到不算
  g.at = now;
  return g.sum > 0 ? 1 : -1;
}
