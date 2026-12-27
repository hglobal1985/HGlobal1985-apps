/** 找課的動作：左邊流動的標籤、封面的反光、捲到哪一區。畫面只說「現在看哪一塊、那一塊第幾區」，怎麼動都在 glide.web.ts。 */
import type { ScrollViewInstance } from "react-native";

/** 標籤跟著誰走：哪一個捲動區、捲到 y 是第幾區（可以在兩區中間；null＝不顯示標籤）。box 是 null 就照 spot(0) 停著。 */
export type Source = { box: ScrollViewInstance | null; spot: (y: number) => number | null };
export type Paint = {
  /** 左邊一格多高、總共多高、看得到多高。 */
  row: number;
  total: number;
  view: number;
  /** 每一區：標籤的底色、左邊那一條的顏色。 */
  soft: readonly string[];
  ink: readonly string[];
  /** 手機設定「減少動態」：不流動、不反光，直接到。 */
  calm: boolean;
  /** 左邊放不下、要自己捲時，右邊捲到 y 左邊該到哪。放得下是 null。 */
  rail: ((y: number, at: number | null) => number) | null;
};
export interface Glide {
  paint(p: Paint): void;
  /** 左邊的捲動區、裡面的標籤（blob.tsx）。 */
  rail(box: ScrollViewInstance | null): void;
  blob(el: unknown): void;
  follow(s: Source | null): void;
  /** 分區那一條的捲動區：反光、跳到哪一區都是它。 */
  base(box: ScrollViewInstance | null): () => void;
  jump(y: number, now?: boolean): void;
  /** 版面換了（多了幾格、手機轉方向）：現在捲到的 y，新的版面在哪裡。 */
  shift(to: (y: number) => number): void;
  /** 分區那一條現在捲到哪。 */
  spot(): number;
  /** 手指按著左邊：標籤跟著手指（第幾區，可以在兩區中間）；放開給 null。 */
  hold(at: number | null): void;
  /** 每動一下都會叫：捲到哪、第幾區；正在自己捲過去的時候 y 是終點、from 是起點，平常 from 是 null。 */
  listen(fn: (y: number, at: number | null, from: number | null) => void): () => void;
  /** 登記一張封面的那道光：y 封面中間在第幾點、x 在左右的哪裡（0～1）。 */
  shine(el: unknown, y: number, x: number): () => void;
  /** 手機 App 沒有網頁的捲動事件，由畫面告訴它。 */
  tell(y: number): void;
  /** 按住偷看時分區那一條先不能捲。 */
  lock(on: boolean): void;
}
