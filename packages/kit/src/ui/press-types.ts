import type { ReactNode } from "react";
import type { PressableProps, StyleProp, ViewStyle } from "react-native";
import type { Feel } from "../feel/feel.ts";

export type PressProps = Omit<PressableProps, "children" | "style" | "onPress" | "href"> & {
  children?: ReactNode;
  style?: StyleProp<ViewStyle>;
  onPress?: () => void;
  /** 按了要去的頁面（自己網站的路徑，例如 /courses/abc）。電腦上可以右鍵開新分頁；手指一碰到就先下載那一頁。 */
  href?: string;
  /** 按下去怎麼縮：button＝明顯縮一下（預設）；row＝整列、整張卡片，縮一點點；none＝不縮。 */
  squeeze?: "button" | "row" | "none";
  /** 按的聲音；預設 tap，false＝不出聲。 */
  sound?: Feel | false;
  /** 給看不到畫面的人聽的說明；裡面已經有字就不用給。 */
  label?: string;
};
