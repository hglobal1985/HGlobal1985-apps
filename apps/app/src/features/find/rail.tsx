/** 找課左邊那一欄：十區的圖示、名稱、數量，永遠不換頁。點一下跳到那一區；按住上下滑，標籤跟著手指、右邊馬上換。搜尋時寫每一區找到幾個。 */
import { memo, useEffect, useRef, useState } from "react";
import { type HostInstance, ScrollView, type ScrollViewInstance, View } from "react-native";
import { useTheme } from "@kit/theme";
import { Icon, Press, Text } from "@kit/ui";
import { fitBlock } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import { count } from "@shared/text.ts";
import type { FindHead } from "@shared/walk/find.ts";
import { Blob } from "./blob.tsx";
import type { Glide } from "./glide-types.ts";
import { HEAD_LOOK, NO_COUNT } from "./looks.ts";
import type { Shape } from "./menu-shape.ts";
import { useRailDrag } from "./rail-drag";

export type Found = ReadonlyMap<HeadKey, number> | null;
type Props = {
  zones: readonly FindHead[];
  shape: Shape;
  /** 正在搜尋：每一區找到幾個。 */
  found: Found;
  /** 抽卡的光走到第幾區。 */
  lamp: number | null;
  glide: Glide;
  onPick: (i: number) => void;
  /** 按住滑動時：馬上到第幾區。 */
  onSlide: (i: number) => void;
};
export const Rail = memo(function Rail({ zones, shape, found, lamp, glide, onPick, onSlide }: Props) {
  const { c } = useTheme();
  const box = useRef<ScrollViewInstance>(null);
  const { w, row, total, fits } = shape.rail;
  // 現在在第幾區（那一格的字要變色）；第一個畫面是 null。
  const [at, setAt] = useState<number | null>(null);
  useEffect(() => glide.listen((_y, zone) => setAt(zone)), [glide]);
  const slid = useRef(-1);
  useEffect(() => {
    glide.rail(box.current);
    return () => glide.rail(null);
  }, [glide]);
  useRailDrag(box as unknown as { current: HostInstance | null }, found
    ? null
    : {
        row, count: zones.length, fits,
        onMove(i) {
          glide.hold(i);
          if (Math.round(i) === slid.current) return;
          slid.current = Math.round(i);
          onSlide(slid.current);
        },
        onEnd(i) {
          slid.current = -1;
          onSlide(i);
          glide.hold(null);
        },
      });
  return (
    <ScrollView
      ref={box}
      role="navigation"
      aria-label="找課的分區"
      style={[{ width: w, flexGrow: 0, flexShrink: 0, backgroundColor: c.surfaceMuted }, { touchAction: fits ? "none" : "pan-y", overscrollBehavior: "contain", scrollbarWidth: "none", userSelect: "none" } as object]}
      contentContainerStyle={{ height: total }}
      showsVerticalScrollIndicator={false}
    >
      <Blob glide={glide} />
      {zones.map((z, i) => (
        <Item key={z.key} zone={z} i={i} shape={shape} on={i === at} hits={found ? (found.get(z.key) ?? 0) : null} onPick={onPick} />
      ))}
      {lamp === null ? null : <View aria-hidden style={{ position: "absolute", top: 3, left: 5, right: 5, height: row - 6, borderRadius: 14, borderWidth: 3, borderColor: c.gold, pointerEvents: "none", transform: [{ translateY: lamp * row }] }} />}
    </ScrollView>
  );
});
const Item = memo(function Item({ zone: z, i, shape, on, hits, onPick }: { zone: FindHead; i: number; shape: Shape; on: boolean; /** 搜尋時找到幾個；null＝沒有在搜尋。 */ hits: number | null; onPick: (i: number) => void }) {
  const { c, tint } = useTheme();
  const { w, row, look, name, note, icon, lines } = shape.rail;
  const { icon: pic, tint: hue } = HEAD_LOOK[z.key];
  const ink = tint(hue);
  const none = hits === 0;
  // 雲端頻道、繳作業不在搜尋的範圍裡：變淡就好，不寫「沒有」。
  const num = hits === null ? (z.count === null ? (NO_COUNT[z.key] ?? "") : count(z.count)) : hits ? `${count(hits)} 個` : NO_COUNT[z.key] ? "" : "沒有";
  const room = look === "side" ? w - icon - 44 - note * 2.8 : w - 12;
  const size = fitBlock(z.title, room, name * 1.25 * lines + 0.5, name, 10);
  const title = (
    <Text fixed bold lines={2} center={look !== "side"} style={{ fontSize: size, lineHeight: size * 1.25, color: on ? ink : c.text, ...(look === "side" ? { flex: 1, minWidth: 0 } : {}) }}>
      {z.title}
    </Text>
  );
  const sum = num ? (
    <Text fixed bold={!!hits} lines={1} style={{ fontSize: note, lineHeight: note * 1.3, color: hits ? c.danger : c.textMuted }}>
      {num}
    </Text>
  ) : null;
  const face = <Icon name={pic} size={look === "flat" ? icon * 0.9 : icon} fixed color={ink} />;
  return (
    <Press
      squeeze="row"
      label={`${z.title}${hits === null ? (z.count === null ? "" : `，${z.count} ${HEAD_LOOK[z.key].unit}`) : none ? "，沒有找到" : `，找到 ${hits} 個`}`}
      aria-current={on ? "true" : undefined}
      disabled={none}
      onPress={() => onPick(i)}
      style={{ height: row, width: w, alignItems: "center", justifyContent: "center", gap: look === "side" ? 10 : 1, flexDirection: look === "side" ? "row" : "column", paddingLeft: look === "side" ? 14 : 6, paddingRight: look === "side" ? 10 : 6, opacity: none ? 0.34 : 1 }}
    >
      {look === "flat" ? (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}>
            {face}
            {sum}
          </View>
          {title}
        </>
      ) : (
        <>
          {face}
          {title}
          {sum}
        </>
      )}
    </Press>
  );
});
