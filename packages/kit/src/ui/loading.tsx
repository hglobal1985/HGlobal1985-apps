/** 讀取中：整頁 `<Loading />`（小樹苗）、清單底部或小區塊 `<LoadingRow />`（小瓢蟲）、先占位置 `<Skeleton />`。 */
import { useEffect, useState } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Ladybug } from "./ladybug";
import { useLoadingSolo } from "./loading-solo.ts";
import { Sapling } from "./sapling";
import { Text } from "./text.tsx";

/** 很快就好的不要閃一下動畫：等 0.35 秒還沒好才出現。 */
function useLate(ms: number): boolean {
  const [late, setLate] = useState(false);
  useEffect(() => {
    const t = setTimeout(() => setLate(true), ms);
    return () => clearTimeout(t);
  }, [ms]);
  return late;
}
export function Loading({ text = "載入中" }: { text?: string }) {
  const { sp } = useTheme();
  const mine = useLoadingSolo("sapling");
  const late = useLate(350) && mine;
  return (
    <View role="status" aria-label={text} style={{ flex: 1, minHeight: 260, alignItems: "center", justifyContent: "center", gap: sp(10), padding: sp(24) }}>
      {late ? (
        <>
          <Sapling size={150} />
          <Text tone="muted">{text}</Text>
        </>
      ) : null}
    </View>
  );
}
export function LoadingRow({ size = 44 }: { size?: number }) {
  const { sp } = useTheme();
  const mine = useLoadingSolo("ladybug");
  const late = useLate(250) && mine;
  return (
    <View role="status" aria-label="載入中" style={{ alignItems: "center", justifyContent: "center", minHeight: size + 16, paddingVertical: sp(8) }}>
      {late ? <Ladybug size={size} /> : null}
    </View>
  );
}
/** 灰色的占位方塊：知道等一下會有幾列、多高時用，比轉圈舒服。 */
export function Skeleton({ height = 16, width = "100%", radius = 8, fixed }: { height?: number; width?: number | `${number}%`; radius?: number; /** 給的就是畫面上真正的高和寬（自己算好版面的地方用），不再跟著字放大一次。 */ fixed?: boolean }) {
  const { c, sz } = useTheme();
  return <View aria-hidden {...({ dataSet: { skeleton: "" } } as object)} style={{ height: fixed ? height : sz(height), width: typeof width === "number" && !fixed ? sz(width) : width, borderRadius: radius, backgroundColor: c.surfaceMuted }} />;
}
/** 一列一列的占位（清單第一次載入）。 */
export function SkeletonRows({ count = 5, picture = true }: { count?: number; picture?: boolean }) {
  const { sp, sz } = useTheme();
  return (
    <View role="status" aria-label="載入中" style={{ gap: sp(14) }}>
      {Array.from({ length: count }, (_, i) => (
        <View key={i} style={{ flexDirection: "row", gap: sp(12), alignItems: "center" }}>
          {picture ? (
            <View style={{ width: sz(116) }}>
              <Skeleton height={65} radius={10} />
            </View>
          ) : null}
          <View style={{ flex: 1, gap: 8 }}>
            <Skeleton width="86%" />
            <Skeleton width="55%" height={13} />
          </View>
        </View>
      ))}
    </View>
  );
}
