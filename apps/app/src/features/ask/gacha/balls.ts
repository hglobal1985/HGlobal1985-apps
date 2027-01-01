/**
 * 一堆扭蛋怎麼滾、怎麼撞（純計算，測試看 tests/gacha.test.ts）。單位是畫面上的點和秒。
 * 每一格切成四小步算，用力搖也不會穿過去。
 */
export type Ball = { x: number; y: number; vx: number; vy: number; /** 轉了多少（弧度）、轉多快。 */ a: number; w: number; r: number; /** 正在被抽出來：不參加碰撞。 */ out: boolean };
export type Box = { w: number; /** 頂端、地板的高度。 */ top: number; floor: number };
const STEP = 1 / 240;
const FALL = 2300;
const BOUNCE = 0.42;
/** 撞得比這個輕就不彈，才停得下來。 */
const SOFT = 60;

export class Balls {
  list: Ball[] = [];
  box: Box = { w: 1, top: 0, floor: 1 };
  /** 往哪個方向掉：手機歪著，蛋就往那邊滾。1＝一般的重力。用 lean() 改。 */
  pull = { x: 0, y: 1 };
  /** 手指按在哪裡；ball＝抓著的那一顆，沒抓到就用手指去推。 */
  finger: { x: number; y: number; vx: number; vy: number; ball: Ball | null } | null = null;
  /** 停好了：不再算，免得擠在一起一直抖、一直耗電。 */
  still = false;
  private was: { at: number; spots: number[] } = { at: 0, spots: [] };
  /** 撞到的時候叫一次：多用力（0～1）。 */
  onHit: (power: number) => void = () => undefined;
  private left = 0;

  fill(n: number, r: number, roll: () => number): void {
    const cols = Math.max(1, Math.floor(this.box.w / (r * 2.1)));
    this.still = false;
    this.list = Array.from({ length: n }, (_, i) => ({
      x: ((i % cols) + 0.5 + (roll() - 0.5) * 0.3) * (this.box.w / cols), y: this.box.top - r - Math.floor(i / cols) * r * 2.2 - roll() * r, vx: (roll() - 0.5) * 120, vy: 0, a: (roll() - 0.5) * 1.2, w: 0, r, out: false,
    }));
  }
  lean(x: number, y: number): void {
    if (Math.hypot(x - this.pull.x, y - this.pull.y) < 0.06) return;
    this.pull = { x, y };
    this.still = false;
  }
  /** 推一下。power 1＝用力搖一下。 */
  kick(power: number, roll: () => number, dx = 0, dy = 0): void {
    this.still = false;
    for (const b of this.list) {
      if (b.out) continue;
      b.vx += ((roll() - 0.5) * 1500 + dx * 900) * power;
      b.vy += (-420 - roll() * 900 + dy * 500) * power;
      b.w += (roll() - 0.5) * 16 * power;
    }
  }
  /** 手指碰到哪一顆（最近的）；手指有寬度，碰到邊邊、差一點點也算。 */
  at(x: number, y: number): Ball | null {
    const near = this.list.filter((b) => !b.out && Math.hypot(b.x - x, b.y - y) < b.r + 8);
    return near.sort((a, b) => Math.hypot(a.x - x, a.y - y) - Math.hypot(b.x - x, b.y - y))[0] ?? null;
  }
  /** 敲一下：敲到的那一顆從手指的反方向彈開、轉起來，旁邊的被震一下；敲在空的地方只震旁邊的。回敲得多響（0～1）。 */
  knock(x: number, y: number, power = 1): number {
    this.still = false;
    const hit = this.at(x, y);
    for (const b of this.list) {
      if (b.out) continue;
      const [dx, dy] = [b.x - x, b.y - y];
      const d = Math.hypot(dx, dy) || 1;
      const reach = b.r * 4.5;
      if (b !== hit && d > reach) continue;
      const k = power * (b === hit ? 760 : 420 * (1 - d / reach));
      b.vx += (dx / d) * k;
      // 往上彈一點才看得出來被敲到。
      b.vy += (dy / d) * k * 0.5 - k * 0.8;
      b.w += (b === hit ? 9 : 4) * power * (dx < 0 ? -1 : 1);
    }
    return hit ? 0.75 * power : 0.25 * power;
  }
  /** 手指按下、移動、放開。放開時抓著的那一顆照手的速度飛出去。 */
  touch(x: number, y: number): void {
    this.still = false;
    this.finger = { x, y, vx: 0, vy: 0, ball: this.at(x, y) };
  }
  drag(x: number, y: number, dt: number): void {
    const f = this.finger;
    if (!f) return;
    this.still = false;
    const k = 1 / Math.max(dt, 0.008);
    [f.vx, f.vy, f.x, f.y] = [f.vx * 0.5 + (x - f.x) * k * 0.5, f.vy * 0.5 + (y - f.y) * k * 0.5, x, y];
  }
  letGo(): void {
    const f = this.finger;
    this.finger = null;
    if (!f?.ball || f.ball.out) return;
    [f.ball.vx, f.ball.vy] = [f.vx, f.vy];
  }
  /** 手指這一小步做的事：抓著的跟著手指走；沒抓到的像一根棒子把蛋推開。 */
  private hold(): void {
    const f = this.finger!;
    if (f.ball && !f.ball.out) {
      const b = f.ball;
      b.vx = (f.x - b.x) * 22;
      b.vy = (f.y - b.y) * 22;
      return;
    }
    for (const b of this.list) {
      const [dx, dy] = [b.x - f.x, b.y - f.y];
      const d = Math.hypot(dx, dy) || 1;
      const need = b.r + 14;
      if (b.out || d >= need) continue;
      const [nx, ny] = [dx / d, dy / d];
      b.x += nx * (need - d) * 0.5;
      b.y += ny * (need - d) * 0.5;
      const into = Math.max(0, f.vx * nx + f.vy * ny) - (b.vx * nx + b.vy * ny);
      if (into > 0) (b.vx += nx * into * 0.6), (b.vy += ny * into * 0.6);
    }
  }
  /** 走 dt 秒；回還有沒有在動（都停了就不用再畫）。 */
  move(dt: number): boolean {
    if (this.still) return false;
    this.left = Math.min(this.left + dt, 0.05);
    while (this.left >= STEP) {
      this.left -= STEP;
      this.step();
    }
    this.was.at += dt;
    if (this.was.at < 0.45 || this.finger) return true;
    const spots = this.list.flatMap((b) => (b.out ? [] : [b.x, b.y, b.a * 14]));
    this.still = spots.length === this.was.spots.length && spots.every((x, i) => Math.abs(x - this.was.spots[i]!) < 1.6);
    this.was = { at: 0, spots };
    return true;
  }
  private step(): void {
    const { w, top, floor } = this.box;
    if (this.finger) this.hold();
    for (const b of this.list) {
      if (b.out) continue;
      b.vx += this.pull.x * FALL * STEP;
      b.vy += this.pull.y * FALL * STEP;
      // 底比較重：慢慢轉回正的，字才看得清楚。
      b.w += -Math.sin(b.a) * 26 * STEP;
      b.w *= 1 - 1.6 * STEP;
      const fast = Math.hypot(b.vx, b.vy);
      if (fast > 2600) (b.vx *= 2600 / fast), (b.vy *= 2600 / fast);
      b.x += b.vx * STEP;
      b.y += b.vy * STEP;
      b.a += b.w * STEP;
      if (b.x < b.r) (b.x = b.r), this.wall(b, 1, 0);
      else if (b.x > w - b.r) (b.x = w - b.r), this.wall(b, -1, 0);
      if (b.y > floor - b.r) (b.y = floor - b.r), this.wall(b, 0, -1);
      // 剛掉下來的還在上面外頭，往上飛的才撞得到頂。
      else if (b.y < top + b.r && b.vy < 0) (b.y = Math.max(b.y, top + b.r - 4)), this.wall(b, 0, 1);
    }
    for (let i = 0; i < this.list.length; i++) for (let j = i + 1; j < this.list.length; j++) this.pair(this.list[i]!, this.list[j]!);
    // 被別顆擠到牆裡的推回來。
    for (const b of this.list) if (!b.out) (b.x = Math.min(w - b.r, Math.max(b.r, b.x))), (b.y = Math.min(floor - b.r, b.y));
  }
  /** 撞到牆：nx、ny 是牆把它推回來的方向。 */
  private wall(b: Ball, nx: number, ny: number): void {
    const into = b.vx * nx + b.vy * ny;
    if (into >= 0) return;
    const back = -into > SOFT ? 1 + BOUNCE : 1;
    b.vx -= into * nx * back;
    b.vy -= into * ny * back;
    // 沿著牆滑的會帶著它滾；磨一下就慢下來。
    const [tx, ty] = [-ny, nx];
    const slide = b.vx * tx + b.vy * ty;
    b.w += (slide / b.r - b.w) * 0.02;
    b.vx -= tx * slide * 0.006;
    b.vy -= ty * slide * 0.006;
    if (-into > 170) this.onHit(Math.min(1, -into / 1700));
  }
  private pair(a: Ball, b: Ball): void {
    if (a.out || b.out) return;
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const need = a.r + b.r;
    const d2 = dx * dx + dy * dy;
    if (d2 >= need * need) return;
    const d = Math.sqrt(d2) || 0.01;
    const [nx, ny] = [dx / d, dy / d];
    const push = (need - d) * 0.42;
    a.x -= nx * push;
    a.y -= ny * push;
    b.x += nx * push;
    b.y += ny * push;
    const into = (b.vx - a.vx) * nx + (b.vy - a.vy) * ny;
    if (into >= 0) return;
    const hit = (-into * (-into > SOFT ? 1 + BOUNCE : 1)) / 2;
    a.vx -= hit * nx;
    a.vy -= hit * ny;
    b.vx += hit * nx;
    b.vy += hit * ny;
    const turn = ((b.vx - a.vx) * -ny + (b.vy - a.vy) * nx) / need;
    a.w += turn * 0.02;
    b.w += turn * 0.02;
    if (-into > 170) this.onHit(Math.min(1, -into / 1900));
  }
}
