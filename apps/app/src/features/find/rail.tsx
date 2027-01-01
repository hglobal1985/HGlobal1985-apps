/** 找課左邊那一欄：每一區的圖示、名稱，永遠不換頁（不寫數量，杜杜龍 2026-12-27）。點一下跳到那一區；按住上下滑，標籤跟著手指、右邊馬上換。搜尋時沒找到東西的那幾區變淡。
 * 看總覽時每一區都是自己的顏色；往下滑、打開一格以後，只有現在這一區留著顏色，其他的變成淡淡的灰色（杜杜龍 2026-12-31）。 */
import { memo, useEffect, useRef, useState } from "react";
import { type HostInstance, ScrollView, type ScrollViewInstance, View } from "react-native";
import { mix, useTheme } from "@kit/theme";
import { Icon, type IconName, Press, Text } from "@kit/ui";
import { fitBlock, fitLine } from "@kit/ui/fit-line.ts";
import type { HeadKey } from "@shared/gate.ts";
import type { FindHead } from "@shared/walk/find.ts";
import { Blob } from "./blob.tsx";
import type { Glide } from "./glide-types.ts";
import { HEAD_LOOK } from "./looks.ts";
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
/** 左邊的一格和右邊第一個畫面的那一排，底色是同一條顏色：一眼看得出是同一區。上下兩區要看得出差很多（杜杜龍 2026-12-27），不可以再調淡。 */
export const bandOf = (background: string, ink: string): string => mix(background, ink, 0.17);

/** 沒輪到的那幾區：很淡的灰圖示、灰字、灰底（杜杜龍 2027-01-01：還要再更淡）；字比圖示深一點，才看得懂。 */
const dimOf = (c: { surfaceMuted: string; textMuted: string }, k: number): string => mix(c.surfaceMuted, c.textMuted, k);
const DIM = { icon: 0.26, text: 0.64 } as const;
const SOFTLY = { transitionProperty: "background-color, color", transitionDuration: "200ms" } as object;

export const Rail = memo(function Rail({ zones, shape, found, lamp, glide, onPick, onSlide }: Props) {
  const { c, tint } = useTheme();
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
      <View aria-hidden style={{ position: "absolute", top: 0, left: 0, right: 0, pointerEvents: "none" }}>
        {zones.map((z) => (
          <View key={z.key} style={[{ height: row, backgroundColor: at === null ? bandOf(c.background, tint(HEAD_LOOK[z.key].tint)) : c.surfaceMuted }, SOFTLY]} />
        ))}
      </View>
      <Blob glide={glide} />
      {zones.map((z, i) => (
        <Item key={z.key} zone={z} i={i} shape={shape} on={i === at} dim={at !== null && i !== at} none={!!found && !found.get(z.key)} onPick={onPick} />
      ))}
      {lamp === null ? null : <View aria-hidden style={{ position: "absolute", top: 3, left: 4, right: 4, height: row - 6, borderRadius: 14, borderWidth: 3, borderColor: c.gold, pointerEvents: "none", transform: [{ translateY: lamp * row }] }} />}
    </ScrollView>
  );
});
/** 一區的圖示：那一區的顏色填滿的小方塊，圖示挖空。左邊、章名、搜尋結果都用這一個。 */
export function ZoneMark({ icon, ink, size }: { icon: IconName; ink: string; size: number }) {
  const { c, dark } = useTheme();
  return (
    <View style={[{ width: size, height: size, borderRadius: size * 0.3, alignItems: "center", justifyContent: "center", backgroundColor: ink }, SOFTLY]}>
      <Icon name={icon} size={size * 0.66} fixed color={dark ? c.background : c.textOnAccent} />
    </View>
  );
}
const Item = memo(function Item({ zone: z, i, shape, on, dim, none, onPick }: { zone: FindHead; i: number; shape: Shape; on: boolean; /** 現在在別區：變成淡灰。 */ dim: boolean; /** 正在搜尋，這一區沒有找到。 */ none: boolean; onPick: (i: number) => void }) {
  const { c, tint } = useTheme();
  const { w, row, look, name, chip, lines } = shape.rail;
  const { icon, tint: hue } = HEAD_LOOK[z.key];
  const ink = dim ? dimOf(c, DIM.icon) : tint(hue);
  const side = look === "side";
  const room = side ? w - chip - 34 : w - 6;
  const size = lines > 1 ? fitBlock(z.title, room, name * 1.25 * lines + 0.5, name, 10) : fitLine(z.title, room, name, 10);
  return (
    <Press
      squeeze="row"
      label={none ? `${z.title}，沒有找到` : z.title}
      aria-current={on ? "true" : undefined}
      disabled={none}
      onPress={() => onPick(i)}
      style={{ height: row, width: w, alignItems: "center", justifyContent: "center", gap: side ? 9 : 3, flexDirection: side ? "row" : "column", paddingLeft: side ? 14 : 4, paddingRight: side ? 8 : 2, opacity: none ? 0.34 : 1 }}
    >
      <ZoneMark icon={icon} ink={ink} size={chip} />
      <Text fixed bold lines={2} center={!side} style={{ fontSize: size, lineHeight: size * 1.25, color: on ? ink : dim ? dimOf(c, DIM.text) : c.text, ...(side ? { flex: 1, minWidth: 0 } : {}) }}>
        {z.title}
      </Text>
    </Press>
  );
});
