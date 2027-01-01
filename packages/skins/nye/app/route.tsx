/** 課程路線：最上面一條線，火花停在整門課看到的地方，終點是亮著燈的 101。 */
import { View } from "react-native";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import { RouteView } from "../../../kit/src/skin/classic/route.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import type { RouteProps } from "../../../kit/src/skin/types.ts";
import { SPARKLER, TOWER } from "../pics.ts";

/** 這一條多高：和雪夜耶誕一樣，伺服器先畫的課程頁才不用另外留。 */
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
          <View style={{ height: 5, marginBottom: 6, marginRight: 14, borderRadius: 5, backgroundColor: c.track, overflow: "hidden" }}>
            <View style={{ width: `${way * 100}%`, height: "100%", borderRadius: 5, backgroundColor: c.gold }} />
          </View>
          <View style={{ position: "absolute", left: 0, right: 46, bottom: 4, top: 0 }}>
            <Pic svg={SPARKLER} w={28} h={28} style={{ position: "absolute", bottom: 2, left: `${way * 100}%`, transition: "left .6s" }} />
          </View>
          <Pic svg={TOWER} w={16} h={40} style={{ position: "absolute", right: 0, bottom: 1 }} />
        </View>
      }
    />
  );
}
