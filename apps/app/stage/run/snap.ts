/**
 * 手指放開之後要停在哪一支、用多快的速度（純計算）。
 * 杜杜龍：「流暢性一定要很順」——輕輕一甩就換，慢慢拖超過四分之一也換；0.2 秒內到位；一次最多換一支。
 */
export const FLICK = 0.25;
export const FAR = 0.26;

export type Drop = { /** 手指移動多少（往上是負的）。 */ dy: number; /** 放開那一刻的速度（每毫秒幾點，往上是負的）。 */ v: number; h: number };
export function stepOf({ dy, v, h }: Drop): -1 | 0 | 1 {
  if (Math.abs(dy) < 6) return 0;
  // 往上拖到一半又往回甩＝不換。
  if (Math.abs(v) >= FLICK) return v < 0 ? (dy < 0 ? 1 : 0) : dy > 0 ? -1 : 0;
  return Math.abs(dy) > h * FAR ? (dy < 0 ? 1 : -1) : 0;
}
/** 剩下的距離照放開時的速度走完：快甩就快、慢放就慢，但一定在 120～200 毫秒之間。 */
export function settleMs(left: number, v: number): number {
  const byV = Math.abs(v) > 0.05 ? (Math.abs(left) / Math.abs(v)) * 1.6 : 200;
  return Math.round(Math.min(200, Math.max(120, byV)));
}
/** 已經到頭了還拉：越拉越重。 */
export const rubber = (dy: number, h: number): number => (Math.sign(dy) * (1 - 1 / ((Math.abs(dy) * 0.5) / h + 1)) * h) / 1.6;

/** 記住手指最近 90 毫秒的位置，算放開時的速度。 */
export class Speed {
  private at: { t: number; y: number }[] = [];
  add(t: number, y: number): void {
    this.at.push({ t, y });
    while (this.at.length > 2 && t - this.at[0]!.t > 90) this.at.shift();
  }
  get(t: number): number {
    const a = this.at[0];
    const b = this.at[this.at.length - 1];
    if (!a || !b || t - b.t > 80) return 0; // 停住不動才放開：沒有速度
    return b.t > a.t ? (b.y - a.y) / (b.t - a.t) : 0;
  }
}

/** 滾輪停下來多久才算「這一次滾完了」；以及換一支至少要隔多久。 */
export const WHEEL_QUIET_MS = 280;
export const WHEEL_MIN_MS = 420;
export type WheelGate = { at: number; last: number; sum: number };
export const newWheelGate = (): WheelGate => ({ at: -Infinity, last: -Infinity, sum: 0 });
/**
 * 一次滾輪動作只換一支（杜杜龍 2026-12-22：電腦滑鼠滾輪有時一次跳 2～3 支）。
 * 滑鼠用力一滾、觸控板的慣性都會連續送出幾十個事件，全部算同一次；要真的停下來才接受下一次。
 */
export function wheelStep(g: WheelGate, dy: number, now: number): -1 | 0 | 1 {
  const quiet = now - g.last > WHEEL_QUIET_MS;
  g.last = now;
  if (quiet) g.sum = 0;
  if (g.at > -Infinity) {
    if (!quiet || now - g.at < WHEEL_MIN_MS) return 0;
    g.at = -Infinity;
  }
  g.sum += dy;
  if (Math.abs(g.sum) < 8) return 0; // 觸控板輕輕碰到不算
  g.at = now;
  return g.sum > 0 ? 1 : -1;
}
