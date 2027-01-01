/** 風景款的每一個畫面：版面都用經典校園的，只把背景和小裝飾換成那一款的。 */
import { View } from "react-native";
import { HomeView } from "../../../kit/src/skin/classic/home.tsx";
import { PassView } from "../../../kit/src/skin/classic/pass.tsx";
import { PlayerView } from "../../../kit/src/skin/classic/player.tsx";
import { ProfileView } from "../../../kit/src/skin/classic/profile.tsx";
import { RouteView } from "../../../kit/src/skin/classic/route.tsx";
import { TodayView } from "../../../kit/src/skin/classic/today.tsx";
import { Pic } from "../../../kit/src/skin/pic";
import { type HomeProps, type PassProps, PLAY_SIZE, type PlayerFrameProps, type ProfileProps, type RouteProps, type TodayProps } from "../../../kit/src/skin/types.ts";
import { useTheme } from "../../../kit/src/theme/theme.tsx";
import type { Scenic } from "../spec.ts";
import { wrap } from "../../wrap.ts";
import { Cover } from "./cover.tsx";
import { FILL, lace, photo, Plot } from "./parts.tsx";

export { ScenicGate } from "./gate.tsx";
type Own<P> = P & { x: Scenic };

/** 主畫面：最上面是這一款的風景（可以玩），小樹卡換成這一款的植物和背景。 */
export function ScenicHome({ x, ...p }: Own<HomeProps>) {
  const { dark } = useTheme();
  return <HomeView {...p} scene={<Plot x={x} />} ink={dark || x.nightPlot ? "#FFFFFF" : undefined} cover={<Cover x={x} />} />;
}
/** Am-Card 條碼：抬頭右邊是風景，下面一條亮邊。條碼、內容都一樣。 */
export function ScenicPass({ x, ...p }: Own<PassProps>) {
  return <PassView {...p} head={<View aria-hidden style={[FILL, { pointerEvents: "none", opacity: 0.75 }, photo(x, "card", "100% 62%", "420px auto")]} />} line={<View style={[{ height: 7 }, lace(x.hang), { backgroundSize: `auto 7px` } as object]} />} />;
}
/** 今天三件事：卡片上緣掛一串。 */
export function ScenicToday({ x, ...p }: Own<TodayProps>) {
  return <TodayView {...p} top={<View aria-hidden style={[{ height: x.hang.h, marginHorizontal: -20, marginTop: -4 }, lace(x.hang)]} />} />;
}
/** 課程路線：最上面一條線，小東西停在整門課看到的地方。高度和其他款一樣，伺服器先畫的課程頁才不用另外留。 */
export function ScenicRoute({ x, ...p }: Own<RouteProps>) {
  const { c } = useTheme();
  const all = p.steps.length;
  const way = all ? p.steps.reduce((n, s) => n + (s.done ? 1 : Math.min(1, Math.max(0, s.progress))), 0) / all : 0;
  return (
    <RouteView
      {...p}
      top={
        <View role="img" aria-label={`整門課看了 ${Math.round(way * 100)}%`} style={{ height: 40, marginHorizontal: 8, justifyContent: "flex-end", pointerEvents: "none" }}>
          <View style={{ height: 5, marginBottom: 6, marginRight: 20, borderRadius: 5, backgroundColor: c.track, overflow: "hidden" }}>
            <View style={{ width: `${way * 100}%`, height: "100%", borderRadius: 5, backgroundColor: c.gold }} />
          </View>
          <View style={{ position: "absolute", left: 0, right: 68, bottom: 6, top: 0 }}>
            <Pic svg={x.walker} w={32} h={32} style={{ position: "absolute", bottom: 0, left: `${way * 100}%`, transition: "left .6s" }} />
          </View>
          <Pic svg={x.goal} w={34} h={38} style={{ position: "absolute", right: 0, bottom: 2 }} />
        </View>
      }
    />
  );
}
/** 播放器外框：停著的時候大按鈕外面有一圈小東西慢慢轉。開始播就全部收起來，不擋畫面。 */
export function ScenicPlayer({ x, ...p }: Own<PlayerFrameProps>) {
  const { sz } = useTheme();
  const size = PLAY_SIZE + 52;
  const [w, at] = [sz(size), (sz(PLAY_SIZE) - sz(size)) / 2];
  return <PlayerView {...p} fill={x.bar} wreath={<Pic svg={halo(x)} w={w} h={w} x="vspin" style={{ position: "absolute", left: at, top: at }} />} />;
}
const halos = new Map<string, string>();
function halo(x: Scenic): string {
  const had = halos.get(x.id);
  if (had) return had;
  const one = (svg: string, s: number): string => {
    const [, w, h] = /viewBox="0 0 ([\d.]+) ([\d.]+)"/.exec(svg) ?? [0, 24, 24];
    const k = s / Math.max(Number(w), Number(h));
    return `<g transform="translate(${-s / 2} ${-52 - s / 2}) scale(${k.toFixed(3)})">${svg.replace(/^<svg[^>]*>|<\/svg>$/g, "")}</g>`;
  };
  const ring = wrap(120, 120, `<g transform="translate(60 60)">${Array.from({ length: 12 }, (_, i) => `<g transform="rotate(${i * 30})">${one(x.bits[i % x.bits.length]!, i % 2 ? 8 : 12)}</g>`).join("")}</g>`);
  halos.set(x.id, ring);
  return ring;
}
/** 個人頁：卡片背景和首頁同一個系列、另外畫的一張（靠右，左邊留給字），頭像角落一個小東西（不蓋住臉）。 */
export function ScenicProfile({ x, ...p }: Own<ProfileProps>) {
  return <ProfileView {...p} back={<View style={[{ flex: 1 }, photo(x, "card", "100% 100%", "auto 100%")]} />} face={<Pic svg={x.badge} w={32} h={32} x="vwig" style={{ position: "absolute", top: -13, left: -13 }} />} />;
}
