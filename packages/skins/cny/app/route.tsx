/** 課程路線：最上面一條線，小羊走到整門課看到的地方，終點是舞獅。 */
import { View } from "react-native";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { RouteView } from "../../../kit/src/skin/classic/route.tsx";
import type { RouteProps } from "../../../kit/src/skin/types.ts";
import { LION } from "../big.ts";
import { LAMB } from "../pieces.ts";
import { act, piece } from "./marks.ts";

const SHEEP = piece([LAMB, 0, 0, 1]).at;
const HEAD = piece([LION, 0, 0, 1]).at;
/** 這一條多高：和其他款一樣，伺服器先畫的課程頁才不用另外留。 */
const ROAD = 40;
export default function Route(p: RouteProps) {
  const { c } = useTheme();
  const all = p.steps.length;
  const way = all ? p.steps.reduce((n, s) => n + (s.done ? 1 : Math.min(1, Math.max(0, s.progress))), 0) / all : 0;
  return (
    <RouteView
      {...p}
      top={
        <View role="img" aria-label={`整門課看了 ${Math.round(way * 100)}%`} style={{ height: ROAD, marginHorizontal: 8, justifyContent: "flex-end", pointerEvents: "none" }}>
          <View style={{ height: 5, marginBottom: 6, marginRight: 30, borderRadius: 5, backgroundColor: c.track, overflow: "hidden" }}>
            <View style={{ width: `${way * 100}%`, height: "100%", borderRadius: 5, backgroundColor: c.gold }} />
          </View>
          <View style={{ position: "absolute", left: 0, right: 76, bottom: 4, top: 0 }}>
            <View {...act("chop")} style={[{ position: "absolute", bottom: 4, left: `${way * 100}%`, width: 36, height: 30, transition: "left .6s" } as object, SHEEP]} />
          </View>
          <View style={[{ position: "absolute", right: 0, bottom: 1, width: 37, height: 38 }, HEAD]} />
        </View>
      }
    />
  );
}
