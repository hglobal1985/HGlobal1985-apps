/** 小裝飾：頁首一層淡淡的顏色、聊天室的底色。沒有自己畫的小東西。 */
import { View } from "react-native";
import { type Trims, useTheme } from "../../../kit/src/theme/theme.tsx";
import { chatDark, chatLight } from "../../../kit/src/theme/tokens.ts";
import type { SkinColors } from "../../colors.ts";

const none = () => null;
export function autoTrims(x: SkinColors): Trims {
  const sky = (dark: boolean) => ({ backgroundImage: dark ? `linear-gradient(${x.sky[1]},${x.sky[1]}00)` : `linear-gradient(${x.plain.line},${x.plain.line}00)` });
  function Crown() {
    return <View aria-hidden style={[{ position: "absolute", top: 0, left: 0, right: 0, height: 230, pointerEvents: "none" }, sky(useTheme().dark) as object]} />;
  }
  return { spot: none, cover: none, crown: Crown, chat: { back: none, light: { ...chatLight, back: x.plain.line, side: x.plain.ink }, dark: { ...chatDark, back: x.dark.background } } };
}
