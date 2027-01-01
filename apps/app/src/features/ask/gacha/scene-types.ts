import type { Ref } from "react";

export type SceneHandle = {
  /** 抽一顆：搖、彈出一顆、打開。 */
  draw: () => void;
  /** 收起打開的那一顆，回到一堆蛋。 */
  reset: () => void;
  /** 手機在晃（還沒搖夠）：蛋跟著動一下。 */
  nudge: (power: number, dx: number, dy: number) => void;
  /** 手機歪了、轉過來：蛋往真的下面滾。 */
  lean: (x: number, y: number) => void;
};
export type SceneProps = {
  ref?: Ref<SceneHandle>;
  /** 每一顆是第幾種顏色（gacha.caps）。 */
  balls: readonly number[];
  /** 抽出來的是第幾種顏色；開始抽的那一刻才問。 */
  pick: () => number;
  /** 從下面往上多高是放按鈕的地板。 */
  floor: number;
  /** 不要動來動去（系統設定的「減少動態」）。 */
  calm: boolean;
  /** 連點怎麼算：隔幾毫秒以內算連續、每幾下放煙火、「×幾」下面多寫什麼（沒有就空白）。 */
  taps: { chain: number; boom: number; tip: (n: number) => string };
  onBeat: (beat: Beat, power?: number) => void;
};
/** tap 手指碰到畫面的那一刻（power＝連續點到蛋第幾下，一直數下去；0＝沒點到）；knock 放開，蛋彈出去；hit 撞到了；mix 開始搖；lift 彈出一顆；tick 晃一下（power＝第幾下）；open 打開了；done 紙條可以看了。 */
export type Beat = "tap" | "knock" | "hit" | "mix" | "lift" | "tick" | "open" | "done";
