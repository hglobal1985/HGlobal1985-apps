import type { IconName } from "./icons/names.ts";

export type { IconName };
export type IconProps = {
  /** Ionicons 原本的名字；`ph-` 開頭是 Phosphor（後面加 -fill、-bold）；`hg-` 是自己畫的。 */
  name: IconName;
  size?: number;
  color?: string;
  /** 大小固定，不跟著平板、簡單畫面放大（疊在圖片上、版面固定的地方）。 */
  fixed?: boolean;
  /** 圖示自己就有意思時給一句說明；旁邊已經有字就不用給。 */
  label?: string;
};
