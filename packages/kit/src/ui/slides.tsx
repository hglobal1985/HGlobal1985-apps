/**
 * 輪播：手指左右滑、放著不動自動換下一張。只有前後各一張先下載。
 *   <Slides count={photos.length} ratio={2} seconds={4} render={(i) => <Img {...fromPic(photos[i])} w={800} fill />} />
 */
import { useEffect, useRef, useState, type ReactNode } from "react";
import { ScrollView, View, type ScrollViewInstance } from "react-native";
import { useReducedMotion } from "../theme/reduced.ts";
import { useTheme } from "../theme/theme.tsx";

export type SlidesProps = { count: number; ratio: number; /** 從第幾張開始。 */ start?: number; /** 幾秒換一張；0＝不自動換。 */ seconds?: number; render: (i: number) => ReactNode; label?: string };
export function Slides({ count, ratio, start = 0, seconds = 0, render, label }: SlidesProps) {
  const { c } = useTheme();
  const calm = useReducedMotion();
  const box = useRef<ScrollViewInstance>(null);
  const [w, setW] = useState(0);
  const [at, setAt] = useState(Math.min(start, Math.max(0, count - 1)));
  const placed = useRef(false);
  // 量到寬度以後才放得到「開始的那一張」。
  useEffect(() => {
    if (!w || placed.current) return;
    placed.current = true;
    box.current?.scrollTo({ x: at * w, animated: false });
  }, [w, at]);
  useEffect(() => {
    if (!seconds || count < 2 || !w || calm) return;
    const t = setTimeout(() => box.current?.scrollTo({ x: ((at + 1) % count) * w, animated: true }), seconds * 1000);
    return () => clearTimeout(t);
  }, [at, seconds, count, w, calm]);
  return (
    <View role="group" aria-label={label} onLayout={(e) => setW(e.nativeEvent.layout.width)} style={{ width: "100%", aspectRatio: ratio, overflow: "hidden", backgroundColor: c.surfaceMuted }}>
      <ScrollView
        ref={box}
        horizontal
        pagingEnabled
        scrollEnabled={count > 1}
        showsHorizontalScrollIndicator={false}
        scrollEventThrottle={64}
        onScroll={(e) => {
          const i = w ? Math.round(e.nativeEvent.contentOffset.x / w) : at;
          if (i !== at && i >= 0 && i < count) setAt(i);
        }}
        style={{ flex: 1 }}
        {...({ dataSet: { hx: "" } } as object)}
      >
        {Array.from({ length: count }, (_, i) => (
          <View key={i} style={{ width: w || "100%", height: "100%" }}>
            {Math.abs(i - at) <= 1 || (at === count - 1 && i === 0) ? render(i) : null}
          </View>
        ))}
      </ScrollView>
      {count > 1 ? (
        <View style={{ position: "absolute", left: 0, right: 0, bottom: 7, flexDirection: "row", justifyContent: "center", gap: 6, pointerEvents: "none" }}>
          {count <= 12 ? Array.from({ length: count }, (_, i) => <View key={i} style={{ width: i === at ? 16 : 6, height: 6, borderRadius: 3, backgroundColor: i === at ? "rgba(255,255,255,0.95)" : "rgba(255,255,255,0.5)" }} />) : null}
        </View>
      ) : null}
    </View>
  );
}
