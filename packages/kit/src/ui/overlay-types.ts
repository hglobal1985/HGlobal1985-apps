import type { ReactNode } from "react";
import type { z } from "../theme/tokens.ts";

export type OverlayProps = {
  children: ReactNode;
  /** 這是什麼（給看不到畫面的人聽）。 */
  label?: string;
  /** 疊在哪一層；看 theme/tokens.ts 的 z。 */
  level?: keyof typeof z;
  /** 只是顯示，不擋住下面的按鈕（一句話提醒、復原列）。 */
  through?: boolean;
  /** 只佔一部分畫面的面板：沒蓋到的地方（正在播的影片）照樣按得到。 */
  beside?: boolean;
};
