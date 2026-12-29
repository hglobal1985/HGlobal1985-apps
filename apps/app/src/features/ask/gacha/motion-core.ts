/** 搖手機：從手機的感應器看是不是「搖一搖」（純計算，測試看 tests/gacha.test.ts）。數字是每秒平方幾公尺，拿著走路大約 3～6。 */
const HARD = 13;
const NUDGE = 4;
/** 這麼久以內來回甩幾下才算；抽過一次以後隔多久才能再抽。 */
const WITHIN = 900;
const TURNS = 3;
const REST = 1200;
export type Felt = { /** 搖一搖。 */ shake: boolean; /** 晃一下：多用力、往哪裡。 */ nudge: { power: number; x: number; y: number } | null };
export function createShake(): (now: number, x: number, y: number, z: number) => Felt {
  let hits: number[] = [];
  let way = 0;
  let last = -REST;
  return (now, x, y, z) => {
    const size = Math.hypot(x, y, z);
    // 來回換方向才算一下：掉到地上、放到桌上只有一下，不會抽。
    const most = Math.abs(x) >= Math.abs(y) && Math.abs(x) >= Math.abs(z) ? x : Math.abs(y) >= Math.abs(z) ? y : z;
    if (size > HARD && Math.sign(most) !== way) {
      way = Math.sign(most);
      hits = [...hits.filter((t) => now - t < WITHIN), now];
    }
    const shake = hits.length >= TURNS && now - last > REST;
    if (shake) {
      hits = [];
      last = now;
    }
    return { shake, nudge: size > NUDGE ? { power: Math.min(1, size / 30), x: Math.max(-1, Math.min(1, x / 15)), y: Math.max(-1, Math.min(1, -y / 15)) } : null };
  };
}
