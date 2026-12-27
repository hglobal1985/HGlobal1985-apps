/** 收起的樣子：一區一格的抽屜，最新課程的封面從上面露出一點點。 */
import { View } from "react-native";
import { useLayout, useTheme } from "@kit/theme";
import { CardGrid, fromPic, Img } from "@kit/ui";
import type { HeadKey } from "@shared/gate.ts";
import type { FindHead } from "@shared/walk/find.ts";
import { HeadTile } from "./head-tile.tsx";

/** 封面露出來多高。 */
const OUT = 11;
/** 手機兩欄、平板和電腦四欄；字放得很大時自己變少欄。 */
export const drawerGrid = (large: boolean) => ({ gap: 14, min: large ? 120 : 130, max: large ? 4 : 2 });
export function Drawers({ heads, onOpen }: { heads: FindHead[]; onOpen: (k: HeadKey) => void }) {
  const { large } = useLayout();
  return (
    <View style={{ paddingTop: OUT - 4 }}>
      <CardGrid {...drawerGrid(large)}>
        {heads.map((h) => (
          <View key={h.key} style={{ flexGrow: 1 }}>
            {h.peeks?.length ? <Covers pics={h.peeks} /> : null}
            <HeadTile head={h} fill href={h.tiles.length ? undefined : (h.href ?? undefined)} onPress={h.tiles.length ? () => onOpen(h.key) : undefined} />
          </View>
        ))}
      </CardGrid>
    </View>
  );
}
function Covers({ pics }: { pics: NonNullable<FindHead["peeks"]> }) {
  const { c } = useTheme();
  const mid = (pics.length - 1) / 2;
  return (
    <View aria-hidden style={{ position: "absolute", top: -OUT, right: 18, height: 30, flexDirection: "row" }}>
      {pics.map((p, i) => (
        <View key={p.src} {...({ dataSet: { in: "rise" } } as object)} style={[{ width: 36, marginLeft: i ? -6 : 0 }, { animationDelay: `${60 + i * 60}ms` } as object]}>
          <View style={{ borderRadius: 5, borderWidth: 1.5, borderColor: c.surface, overflow: "hidden", transform: [{ rotate: `${(i - mid) * 7}deg` }, { translateY: Math.abs(i - mid) * 2 }] }}>
            <Img {...fromPic(p)} w={40} ratio={4 / 3} fallback="none" />
          </View>
        </View>
      ))}
    </View>
  );
}
