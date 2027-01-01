/** 台北 101 煙火夜的小裝飾：提示畫面的火花、沒有封面時的城市、成就和排行榜的天空、聊天室的夜景。放在哪裡看 theme/theme.tsx 的 Trims。 */
import { View } from "react-native";
import { CHAT_CITY, SPARK } from "../pics.ts";
import { chatSky, coverArt, crownSky } from "../trims.ts";
import { type Trims, useTheme } from "../../../kit/src/theme/theme.tsx";
import { chatDark, chatLight } from "../../../kit/src/theme/tokens.ts";
import { Pic } from "../../../kit/src/skin/pic";
import { CROWN_SHOTS, Fireworks } from "./fireworks.tsx";
import { FILL } from "./marks.ts";

/** 每一格自己畫的底色都一樣，先算好。 */
const COVER = [coverArt(false), coverArt(true)] as const;
const still = { pointerEvents: "none", overflow: "hidden" } as const;

function Spot({ size }: { size: number }) {
  return (
    <>
      <Pic svg={SPARK} w={size * 0.4} h={size * 0.4} x="npin" style={{ position: "absolute", left: -size * 0.12, top: -size * 0.12, color: "#E0A21B" }} />
      <Pic svg={SPARK} w={size * 0.24} h={size * 0.24} x="npin" style={{ position: "absolute", right: -size * 0.1, top: size * 0.1, color: "#E2548A", animationDelay: "-.9s" }} />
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
      <View style={[FILL, { bottom: 60, opacity: dark ? 0.9 : 0.75 }]}>
        <Fireworks list={CROWN_SHOTS} day={!dark} />
      </View>
    </View>
  );
}
function ChatBack() {
  const { dark } = useTheme();
  return (
    <View aria-hidden style={[FILL, still, { backgroundImage: chatSky(dark) } as object]}>
      <Pic svg={CHAT_CITY(dark)} w="100%" h={130} style={{ position: "absolute", left: 0, bottom: 58 }} />
    </View>
  );
}
export const TRIMS: Trims = {
  spot: Spot,
  cover: Cover,
  crown: Crown,
  chat: {
    back: ChatBack,
    light: { ...chatLight, back: "#DAD4F2", mine: "#B9F0C8", side: "#453F70", pill: "rgba(30,26,77,0.34)", field: "#EFEDF8" },
    dark: { ...chatDark, back: "#12102A", theirs: "#262249", side: "#B7B0DC", bar: "#1A1733", field: "#25214A", hint: "#B7B0DC" },
  },
};
