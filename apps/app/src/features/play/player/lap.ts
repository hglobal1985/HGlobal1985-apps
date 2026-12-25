/** 學習時數的純計算（測試看 tests/lap.test.ts）：哪些秒數算「真的播過」、沒送出去的怎麼合成一筆。 */
import { addCells, NO_CELLS, Walk } from "@shared/watch/cells.ts";
import type { WatchSend } from "@shared/watch/course.ts";

/** 邊播邊記：每聽到一次「現在第幾秒」就算一步。秒數是影片原始的秒數。 */
export class Steps {
  walk: Walk;
  /** 從上次歸零到現在，真的播了幾秒（照時鐘，不是影片的秒數：2 倍速看一分鐘就是一分鐘）。 */
  sec = 0;
  /** 上次歸零以後有沒有新打勾的格子。 */
  more = false;
  private readonly start: number;
  private last: number;
  private heard: number;
  constructor(start: number, at: number, long: number, had: string, now: number) {
    this.start = start;
    this.walk = new Walk(long, had || NO_CELLS);
    this.last = at;
    this.heard = now;
  }
  get at(): number {
    return this.last;
  }
  /** 到了第 time 秒。走的比「經過的時間 × 倍速」多太多＝拉過去的，那一段不算。 */
  tick(time: number, rate: number, now: number): void {
    const real = Math.max(0, now - this.heard) / 1000;
    const step = time - this.last;
    if (step > 0 && step <= real * rate + 1.5) {
      this.more = this.walk.play(this.last - this.start, time - this.start) || this.more;
      this.sec += Math.min(real, step / rate);
    }
    this.last = time;
    this.heard = now;
  }
  jump(to: number, now: number): void {
    this.last = to;
    this.heard = now;
  }
  /** 播完了：最後不到兩秒的（播放程式不一定會報到最後一秒）補上。 */
  finish(end: number, now: number): void {
    if (end > this.last && end - this.last < 2) this.tick(end, 100, now);
  }
  /** 打開以後才知道這一段多長。 */
  long(sec: number): void {
    if (sec > 0 && Math.abs(sec - this.walk.long) > 1) this.walk = new Walk(sec, this.walk.cells);
  }
  /** 伺服器說的（別支手機也在看同一堂）：一起算進來。 */
  add(cells: string): void {
    const all = addCells(this.walk.cells, cells);
    if (all !== this.walk.cells) this.walk = new Walk(this.walk.long, all);
  }
  reset(): void {
    this.sec = 0;
    this.more = false;
  }
}

/** 還沒送到的一筆。me＝誰看的（同一支手機換人登入，不可以算到別人頭上）；n＝第幾次改。 */
export type Todo = WatchSend & { me: string; n: number };
/** 同一個人、同一筆教材只留一筆：格子合起來、秒數相加、位置用最後的；憑據用舊的（它的時間早，伺服器才收得下全部）。 */
export function keepTodo(list: readonly Todo[], x: WatchSend, me: string): Todo[] {
  const same = (y: Todo) => y.me === me && y.lesson === x.lesson;
  const old = list.find(same);
  const next: Todo = old ? { ...x, me, key: old.key, cells: addCells(old.cells, x.cells), sec: old.sec + x.sec, n: old.n + 1 } : { ...x, me, n: 1 };
  return [...list.filter((y) => !same(y)), next].slice(-100);
}
/** 伺服器收到了：送出去以後又改過的留著，其他拿掉。 */
export const sentTodo = (list: readonly Todo[], sent: readonly Todo[]): Todo[] => list.filter((y) => !sent.some((s) => s.me === y.me && s.lesson === y.lesson && s.n === y.n));
