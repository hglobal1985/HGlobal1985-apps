import type { Ref } from "react";

export type SceneHandle = {
  /** 抽一顆：搖、彈出一顆、打開。 */
  draw: () => void;
  /** 收起打開的那一顆，回到一堆蛋。 */
  reset: () => void;
  /** 手機在晃（還不到「搖一搖」）：蛋跟著動一下。 */
  nudge: (power: number, dx: number, dy: number) => void;
  /** 手機歪了：蛋往那邊滾。 */
  lean: (x: number, y: number) => void;
};
export type SceneProps = {
  ref?: Ref<SceneHandle>;
  /** 每一顆是第幾堂。 */
  balls: readonly number[];
  /** 每一堂貼紙上寫什麼。 */
  labels: readonly (readonly string[])[];
  /** 抽出來的是第幾堂；開始抽的那一刻才問。 */
  pick: () => number;
  /** 從下面往上多高是放按鈕的地板。 */
  floor: number;
  /** 不要動來動去（系統設定的「減少動態」）。 */
  calm: boolean;
  onBeat: (beat: Beat, power?: number) => void;
};
/** hit 撞到了；mix 開始搖；lift 彈出一顆；tick 晃一下（power＝第幾下）；open 打開了；done 紙條可以看了。 */
export type Beat = "hit" | "mix" | "lift" | "tick" | "open" | "done";
