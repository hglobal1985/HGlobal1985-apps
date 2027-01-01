/** 賀新年的小裝飾：提示畫面的燈籠和梅花、沒有封面時的年街、成就和排行榜的天空、聊天室的年夜。放在哪裡看 theme/theme.tsx 的 Trims。 */
import { View } from "react-native";
import { MINI_LAMP, PLUM_RED } from "../bits.ts";
import { CHAT_STREET, LAMP } from "../pics.ts";
import { chatSky, coverArt, crownSky } from "../trims.ts";
import { type Trims, useTheme } from "../../../kit/src/theme/theme.tsx";
import { chatDark, chatLight } from "../../../kit/src/theme/tokens.ts";
import { Pic } from "../../../kit/src/skin/pic";
import { act, FILL, paper } from "./marks.ts";

/** 每一格自己畫的底色都一樣，先算好。 */
const COVER = [coverArt(false), coverArt(true)] as const;
const HANG = ([[0, 8, 34, 0], [2, 20, 24, 1.4], [3, 20, 26, 2.1], [1, 8, 36, 3.2]] as const).map(([i, side, w, late], at) => ({ pic: paper(LAMP(i)), at: at < 2 ? { left: at ? 46 + side : side } : { right: at === 2 ? 46 + side : side }, w, late, top: w > 30 ? 0 : -10 }));
const still = { pointerEvents: "none", overflow: "hidden" } as const;

function Spot({ size }: { size: number }) {
  return (
    <>
      <Pic svg={MINI_LAMP} w={size * 0.3} h={size * 0.44} x="csway" style={{ position: "absolute", left: -size * 0.14, top: -size * 0.12 }} />
      <Pic svg={PLUM_RED} w={size * 0.3} h={size * 0.3} style={{ position: "absolute", right: -size * 0.1, bottom: 0 }} />
    </>
  );
}
function Cover() {
  return <View aria-hidden style={[FILL, still, COVER[useTheme().dark ? 1 : 0]] as object} />;
}
function Crown() {
  const { dark } = useTheme();
  return (
    <View aria-hidden style={[{ position: "absolute", top: 0, left: 0, right: 0, height: 230 }, still, { backgroundImage: crownSky(dark) } as object]}>
      {HANG.map(({ pic, at, w, late, top }, i) => (
        <View key={i} {...act("csway")} style={[{ position: "absolute", top, width: w, height: w * 1.5 }, at, pic, { animationDelay: `${-late}s` } as object]} />
      ))}
    </View>
  );
}
function ChatBack() {
  const { dark } = useTheme();
  return (
    <View aria-hidden style={[FILL, still, { backgroundImage: chatSky(dark) } as object]}>
      <Pic svg={CHAT_STREET(dark)} w="100%" h={130} style={{ position: "absolute", left: 0, bottom: 58 }} />
    </View>
  );
}
export const TRIMS: Trims = {
  spot: Spot,
  cover: Cover,
  crown: Crown,
  chat: {
    back: ChatBack,
    light: { ...chatLight, back: "#FAE3D4", mine: "#B9F0C8", side: "#6B3A2A", pill: "rgba(90,26,16,0.36)", field: "#FBF1E8" },
    dark: { ...chatDark, back: "#1E0D0D", theirs: "#3A201C", side: "#E0B9A8", bar: "#261513", field: "#3A201C", hint: "#D9B3A3" },
  },
};
