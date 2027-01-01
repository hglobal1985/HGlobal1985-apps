/** 扭蛋最下面那一列：左邊放大按鈕（抽）或找題目，右邊固定一顆「全部」／「回扭蛋」，換頁時位置、大小都不動（杜杜龍 2027-01-01）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { gacha } from "@kit/theme/tokens.ts";
import { through } from "@kit/theme/through.ts";
import { Press, Text } from "@kit/ui";

/** 這一塊很矮（鍵盤打開、字放得很大）：按鈕小一點，中間才有地方。 */
export const isTight = (high: number): boolean => high < 430;
export const sideWidth = (tight: boolean): number => (tight ? 62 : 78);
export function Foot({ tight, onFloor, onWide, children }: { tight: boolean; /** 這一列多高、按鈕那一排多寬。 */ onFloor?: (h: number) => void; onWide?: (w: number) => void; children: ReactNode }) {
  return (
    <View onLayout={(e) => onFloor?.(Math.round(e.nativeEvent.layout.height))} style={[{ alignItems: "center", paddingHorizontal: tight ? 10 : 14, paddingTop: tight ? 8 : 18, paddingBottom: tight ? 6 : 16 }, through]}>
      <View onLayout={(e) => onWide?.(e.nativeEvent.layout.width)} style={{ width: "100%", maxWidth: 480, minHeight: tight ? 58 : 82, flexDirection: "row", alignItems: "stretch", gap: tight ? 8 : 10, marginBottom: 9 }}>
        {children}
      </View>
    </View>
  );
}
export function SideKey({ tight, label, text, icon, onPress }: { tight: boolean; label: string; text: string; icon: ReactNode; onPress: () => void }) {
  // 字多一個就小一點，一定排得下一行。
  const size = (tight ? 16 : 20) - (text.length > 2 ? (tight ? 1 : 2) : 0);
  return (
    <Press label={label} onPress={onPress} sound={false} style={{ width: sideWidth(tight), alignItems: "center", justifyContent: "center", gap: tight ? 0 : 2, borderRadius: tight ? 22 : 30, borderWidth: 4, borderColor: gacha.ink, backgroundColor: gacha.white, boxShadow: `0px 7px 0px ${gacha.edge}` }}>
      {icon}
      <Text bold fixed lines={1} style={{ color: gacha.ink, fontSize: size, lineHeight: tight ? 21 : 26, fontWeight: "900" }}>
        {text}
      </Text>
    </Press>
  );
}
