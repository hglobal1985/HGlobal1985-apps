/**
 * 正中間的黑色圓，蓋住 YouTube 自己裁不掉的那兩樣：剛開始播那 4 秒的暫停鈕（56 點）、讀取中的白圈圈。
 * 一定要實心、比它大。全站的播放器、小視窗、頻道的預覽、食譜裡的影片都用這一份。
 */
import { View } from "react-native";
import { PLAY_SIZE } from "@kit/skin/types.ts";
import { useTheme } from "@kit/theme";
import { video } from "@kit/theme/tokens.ts";
import { Icon } from "@kit/ui";
import { Ladybug } from "@kit/ui/ladybug";

/** 小地方用的（小視窗、卡片）；再小就蓋不住了。 */
export const SMALL_MASK = 60;
export function Mask({ size = PLAY_SIZE, busy, icon = "pause" }: { size?: number; busy: boolean; icon?: "play" | "pause" }) {
  const { c } = useTheme();
  return (
    <View style={{ width: size, height: size, borderRadius: size / 2, alignItems: "center", justifyContent: "center", backgroundColor: video.black, pointerEvents: "none" }}>
      {busy ? <Ladybug size={Math.round(size * 0.72)} /> : <Icon name={icon} size={Math.round(size * 0.47)} color={c.textOnAccent} fixed />}
    </View>
  );
}
