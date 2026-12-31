/**
 * 搖手機：從手機的感應器看是不是「用力、連續地搖」（純計算，測試看 tests/gacha.test.ts）。數字是每秒平方幾公尺，拿著走路大約 3～6。
 * 要搖多用力、搖多久在後台「問 AI › AI 出題」（杜杜龍 2026-12-31：要用力、要一定的時間，不小心碰到不會抽）。
 */
import { SHAKE_FORCE } from "@shared/ask-rules.ts";

const NUDGE = 1.6;
/** 兩下之間最多隔多久還算「連續」：停下來就重新算。 */
const GAP = 420;
/** 抽過一次以後隔多久才能再抽。 */
const REST = 1200;
export type Felt = {
  /** 搖夠了，抽一題。 */
  shake: boolean;
  /** 已經搖到幾成（0～1）；沒有在搖是 0。 */
  done: number;
  /** 晃一下：多用力、往哪裡。 */
  nudge: { power: number; x: number; y: number } | null;
};
export function createShake(rule: { hard: number; sec: number }): (now: number, x: number, y: number, z: number) => Felt {
  const force = SHAKE_FORCE[Math.max(1, Math.min(SHAKE_FORCE.length, Math.round(rule.hard))) - 1]!;
  const need = rule.sec * 1000;
  let from = 0;
  let hit = -GAP;
  let way = 0;
  let turns = 0;
  let last = -REST;
  return (now, x, y, z) => {
    const size = Math.hypot(x, y, z);
    if (now - hit > GAP) [from, way, turns] = [now, 0, 0];
    // 來回換方向才算一下：掉到地上、放到桌上只有一下，不會抽。
    const most = Math.abs(x) >= Math.abs(y) && Math.abs(x) >= Math.abs(z) ? x : Math.abs(y) >= Math.abs(z) ? y : z;
    if (size > force && Math.sign(most) !== way) {
      if (!turns) from = now;
      [way, hit, turns] = [Math.sign(most), now, turns + 1];
    }
    const resting = now - last < REST;
    const done = resting || turns < 2 ? 0 : Math.min(1, (hit - from) / need);
    const shake = done >= 1 && turns >= 3;
    if (shake) [last, turns, hit] = [now, 0, -GAP];
    return { shake, done, nudge: size > NUDGE ? { power: Math.min(1, size / 30), x: Math.max(-1, Math.min(1, x / 15)), y: Math.max(-1, Math.min(1, -y / 15)) } : null };
  };
}
/** 手機現在往哪邊是「下面」（畫面的右、下是正的）。gx、gy＝感應器量到的重力；turn＝畫面轉了幾度。平放在桌上時蛋慢慢沉在下面，不會飄。 */
export function pullOf(gx: number, gy: number, turn = 0): { x: number; y: number } {
  const a = (turn * Math.PI) / 180;
  const [x, y] = [gx / 9.8, -gy / 9.8];
  const [sx, sy] = [x * Math.cos(a) + y * Math.sin(a), y * Math.cos(a) - x * Math.sin(a)];
  const size = Math.hypot(sx, sy);
  if (size < 0.3) return { x: sx, y: Math.max(sy, 0) + 0.3 };
  return size > 1 ? { x: sx / size, y: sy / size } : { x: sx, y: sy };
}
