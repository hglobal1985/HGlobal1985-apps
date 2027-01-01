export type Sfx = "press" | "mix" | "lift" | "open" | "card" | "fly" | "list";
/** 音樂、音效各多大聲：1＝100%。 */
export type Volume = { song: number; sfx: number };
export type GachaSound = {
  /** 改大小聲：正在放的馬上跟著變。 */
  volume(to: Volume): void;
  /** 放扭蛋的音樂；再叫一次不會重來。 */
  music(on: boolean): void;
  play(name: Sfx): void;
  /** 兩顆撞在一起，power 0～1。 */
  hit(power: number): void;
  /** 手指點了蛋，連續第幾下（0＝沒點到蛋）：越來越高。 */
  tap(n: number, boom: boolean): void;
  /** 抽出來的那一顆晃第幾下。 */
  tick(i: number): void;
  /** 離開扭蛋：全部停掉。 */
  stop(): void;
};
