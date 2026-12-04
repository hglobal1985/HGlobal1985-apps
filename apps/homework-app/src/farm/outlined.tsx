/**
 * 外圈深色描邊的字（2026-12-04 架構健康檢查：原本資訊卡標題 OutlinedText 與按鈕標籤 OutlinedLabel 各寫一份，合成這一個）。
 * 網頁：圓形外圈描邊——多個不同角度的 text-shadow 疊成一圈（外圈＋內圈半徑一半），轉角是圓的、不會刺刺的；
 * 不用 -webkit-text-stroke（Chrome 的轉角是尖的；杜杜龍 2026-12-04）。手機原生：複製 8 份偏移的字墊在下面。
 */
import { Platform, Text, View, type TextStyle } from "react-native";
import { INK } from "./util";

/** 圓形外圈描邊用的 text-shadow（網頁）。r＝描邊粗細（像素）。 */
export function ringShadow(r: number, color: string = INK): string {
  const pts: string[] = [];
  for (let i = 0; i < 24; i += 1) pts.push(`${(r * Math.cos((i * Math.PI) / 12)).toFixed(2)}px ${(r * Math.sin((i * Math.PI) / 12)).toFixed(2)}px 0 ${color}`);
  for (let i = 0; i < 12; i += 1) pts.push(`${((r / 2) * Math.cos((i * Math.PI) / 6)).toFixed(2)}px ${((r / 2) * Math.sin((i * Math.PI) / 6)).toFixed(2)}px 0 ${color}`);
  return pts.join(",");
}

/** weight＝描邊佔字級的比例、min＝描邊最細幾像素、diag＝原生斜向偏移、nowrap＝網頁不換行。 */
export function Outlined({ children, size, color = "#fff", style, weight, min, diag, nowrap }: { children: string; size: number; color?: string; style?: TextStyle; weight: number; min: number; diag: number; nowrap?: boolean }) {
  const base: TextStyle = { fontSize: size, fontWeight: "900", textAlign: "center", ...(nowrap && Platform.OS === "web" ? ({ whiteSpace: "nowrap" } as object) : null), ...style };
  if (Platform.OS === "web") return <Text style={[base, { color, textShadow: ringShadow(Math.max(min, size * weight)) } as object]}>{children}</Text>;
  const offs: [number, number][] = [[-2, 0], [2, 0], [0, -2], [0, 2], [-diag, -diag], [diag, -diag], [-diag, diag], [diag, diag]];
  return (
    <View>
      {offs.map(([x, y], i) => (
        <Text key={i} style={[base, { position: "absolute", left: x, top: y, right: -x, color: INK }]}>{children}</Text>
      ))}
      <Text style={[base, { color }]}>{children}</Text>
    </View>
  );
}

/** 遊戲標題字（較細的描邊）。 */
export const OutlinedText = ({ children, size, color, style }: { children: string; size: number; color?: string; style?: TextStyle }) => (
  <Outlined size={size} color={color} style={style} weight={0.09} min={1.8} diag={1.6}>{children}</Outlined>
);

/** 按鈕下方的標籤（描邊較粗、網頁不換行：「班主任回覆」曾折成兩行；杜杜龍 2026-12-03）。 */
export const OutlinedLabel = ({ children, size = 12, color }: { children: string; size?: number; color?: string }) => (
  <Outlined size={size} color={color} weight={0.14} min={1.6} diag={1.4} nowrap>{children}</Outlined>
);
