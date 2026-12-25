/** 一句字幕。w、h＝播放畫面多大（決定要不要縮放）；style 不給就用我自己調的那一份。 */
import { Text } from "react-native";
import { useTablet } from "@kit/theme/device";
import { ccStyle } from "./look.ts";
import { ccCss, ccScale, type CcStyle } from "./style.ts";
import { useCcFont } from "./fonts";

export function CcLine({ text, w = 0, h = 0, style }: { text: string; w?: number; h?: number; style?: CcStyle }) {
  const mine = ccStyle.use();
  const s = style ?? mine;
  const tablet = useTablet();
  useCcFont(s.font);
  return <Text style={[{ textAlign: "center", maxWidth: "100%" }, ccCss(s, Math.round(s.size * ccScale(w, h, s.size, tablet))) as object]}>{text}</Text>;
}
