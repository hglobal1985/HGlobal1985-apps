export type Sfx = "press" | "mix" | "lift" | "open" | "card" | "fly" | "list";
export type GachaSound = {
  /** 放扭蛋的音樂；再叫一次不會重來。 */
  music(on: boolean): void;
  play(name: Sfx): void;
  /** 兩顆撞在一起，power 0～1。 */
  hit(power: number): void;
  /** 抽出來的那一顆晃第幾下。 */
  tick(i: number): void;
  /** 離開扭蛋：全部停掉。 */
  stop(): void;
};
