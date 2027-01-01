/** 風景款的小裝飾：提示畫面、沒有封面時的風景、成就和排行榜的抬頭、聊天室。放在哪裡看 theme/theme.tsx 的 Trims。 */
import { View } from "react-native";
import { Pic } from "../../../kit/src/skin/pic";
import { type Trims, useTheme } from "../../../kit/src/theme/theme.tsx";
import { chatDark, chatLight } from "../../../kit/src/theme/tokens.ts";
import { blend } from "../../palette.ts";
import type { SkinColors } from "../../palette.ts";
import { art, type Scenic } from "../spec.ts";
import { act, Drift, FILL, photo, wash } from "./parts.tsx";

const still = { pointerEvents: "none", overflow: "hidden" } as const;
const scene = (x: Scenic, k: string): object => ({ backgroundImage: `linear-gradient(rgba(0,0,0,.18),rgba(0,0,0,.34)),url(${art(x, `cover-${k}`)})`, backgroundSize: "cover", backgroundPosition: "50% 50%", backgroundRepeat: "no-repeat" });

export function trimsOf(x: Scenic, c: SkinColors): Trims {
  const covers = [scene(x, "l"), scene(x, "d")] as const;
  const [main, line] = [c.plain.main, c.plain.line];
  const chatInk = blend("#3A3F4A", c.plain.ink, 0.45);
  return {
    spot: function Spot({ size }) {
      return (
        <>
          <View {...act("vpin")} style={{ position: "absolute", left: -size * 0.14, top: -size * 0.12 }}>
            <Pic svg={x.bits[0]!} w={size * 0.42} h={size * 0.42} />
          </View>
          <View {...act("vpin")} style={[{ position: "absolute", right: -size * 0.1, top: size * 0.08 }, { animationDelay: "-1.2s" } as object]}>
            <Pic svg={x.bits[1]!} w={size * 0.28} h={size * 0.28} />
          </View>
        </>
      );
    },
    cover: function Scenery() {
      return <View aria-hidden style={[FILL, still, covers[useTheme().dark ? 1 : 0]] as object} />;
    },
    crown: function Crown() {
      const { dark } = useTheme();
      const top = dark ? c.sky[1] : blend(line, main, 0.16);
      return (
        <View aria-hidden style={[{ position: "absolute", top: 0, left: 0, right: 0, height: 230 }, still, wash(`linear-gradient(${top}, ${top}99 50%, ${top}00)`)]}>
          <View style={[FILL, { bottom: 50, opacity: dark ? 0.9 : 0.8 }]}>
            <Drift x={x} n={9} />
          </View>
        </View>
      );
    },
    chat: {
      back: function ChatBack() {
        const { dark } = useTheme();
        return (
          <View aria-hidden style={[FILL, still, wash(`linear-gradient(${(dark ? x.chat.dark : x.chat.light).join(",")})`)]}>
            <View style={[{ position: "absolute", left: 0, right: 0, bottom: 56, height: 150, opacity: dark ? 0.22 : 0.4 }, photo(x, "chat")]} />
          </View>
        );
      },
      light: { ...chatLight, back: x.chat.light[0], side: chatInk, field: c.light.surfaceMuted },
      dark: { ...chatDark, back: x.chat.dark[0], theirs: c.dark.surfaceMuted, bar: c.dark.surface, field: c.dark.surfaceMuted, side: c.dark.textMuted, hint: c.dark.textMuted },
    },
  };
}
