/** 大按鈕上的圖示：一支螢幕裡有扭蛋的手機左右搖，兩邊的震動線跟著亮（動畫在 kit.css 的 data-rock；系統設了「減少動態」就不動）。 */
import { View } from "react-native";
import { gacha } from "@kit/theme/tokens.ts";
import { Egg } from "./key.tsx";

const mark = (rock: string) => ({ dataSet: { rock } }) as object;
export function Shaky({ size }: { size: number }) {
  const [high, wide] = [size * 0.92, size * 0.54];
  const line = Math.max(2, size * 0.075);
  const arc = (side: -1 | 1, far: boolean) => {
    const r = size * (far ? 0.62 : 0.42);
    return (
      <View key={`${side}${far}`} {...mark(far ? "far" : "line")} style={{ position: "absolute", top: (size - r) / 2, left: side < 0 ? (far ? 0 : size * 0.13) : undefined, right: side > 0 ? (far ? 0 : size * 0.13) : undefined, width: r * 0.3, height: r, borderColor: gacha.ink, borderLeftWidth: side < 0 ? line : 0, borderRightWidth: side > 0 ? line : 0, borderTopLeftRadius: side < 0 ? r : 0, borderBottomLeftRadius: side < 0 ? r : 0, borderTopRightRadius: side > 0 ? r : 0, borderBottomRightRadius: side > 0 ? r : 0 }} />
    );
  };
  return (
    <View aria-hidden style={{ width: size * 1.24, height: size, alignItems: "center", justifyContent: "center" }}>
      {[arc(-1, true), arc(-1, false), arc(1, false), arc(1, true)]}
      <View {...mark("body")} style={{ width: wide, height: high, borderRadius: size * 0.13, borderWidth: line, borderColor: gacha.ink, backgroundColor: gacha.tip, alignItems: "center", justifyContent: "center" }}>
        <Egg size={size * 0.34} />
        <View style={{ position: "absolute", bottom: size * 0.045, width: size * 0.14, height: Math.max(1.5, size * 0.035), borderRadius: 4, backgroundColor: gacha.ink }} />
      </View>
    </View>
  );
}
