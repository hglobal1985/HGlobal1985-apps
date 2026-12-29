import type { ReactNode, Ref } from "react";

export type ScrollerHandle = {
  /** 捲到最新的一則。 */
  toEnd: (smooth?: boolean) => void;
  /** 捲到某一列（正中間）；還沒畫出來回 false。 */
  toRow: (key: string) => boolean;
};
export type ScrollerProps = {
  ref: Ref<ScrollerHandle>;
  /** 每一列最外面要有 dataSet={{ k: 編號 }}。 */
  children: ReactNode;
  /** 換一個數字＝重新決定停在哪裡（剛從伺服器拿到整份）。 */
  turn: number;
  /** 一開始停在哪一列；null＝最新的一則。 */
  start: string | null;
  /** 快捲到最上面了：該拿更舊的。 */
  onTop: () => void;
  /** 有沒有離開最下面。 */
  onAway: (away: boolean) => void;
  label: string;
  /** 疊在訊息上面、跟著一起捲的一層（選截圖範圍）。 */
  over?: ReactNode;
};
