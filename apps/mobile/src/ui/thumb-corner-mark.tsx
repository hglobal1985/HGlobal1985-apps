import Ionicons from "@expo/vector-icons/Ionicons";
import { View } from "react-native";
import { THUMB_TEXT_FX } from "@/ui/thumb-duration";

/** 縮圖右上角的標記種類：主題（學士帽）、總結（電源）。 */
export type ThumbMarkKind = "speaker" | "summary";

const ICON: Record<ThumbMarkKind, { name: "school" | "power"; label: string }> = {
  speaker: { name: "school", label: "主題" },
  summary: { name: "power", label: "總結與銷售課程" },
};

/** 教材要在縮圖右上角顯示哪些標記（標了主題＝學士帽、標了總結＝電源，兩個都標就兩個都顯示）。 */
export const lessonMarks = (l: { isSpeaker?: boolean; isSummary?: boolean }): ThumbMarkKind[] => [...(l.isSpeaker ? (["speaker"] as const) : []), ...(l.isSummary ? (["summary"] as const) : [])];

/**
 * 縮圖內右上角的白色小圖示（杜杜龍 2026-12-08）：清單列標題前面不再放綠色的學士帽（主題）／電源（總結），改成縮圖右上角的白色小圖示，
 * 描邊與陰影和縮圖上的白字（影片長度）完全一樣（`THUMB_TEXT_FX`）。放在縮圖容器（relative、overflow hidden）裡；鎖住時也照樣顯示。
 */
export function ThumbCornerMark({ kinds, size = 14 }: { kinds: ThumbMarkKind[]; size?: number }) {
  if (!kinds.length) return null;
  return (
    <View pointerEvents="none" style={{ position: "absolute", top: 3, right: 4, flexDirection: "row", gap: 2 }}>
      {kinds.map((k) => (
        <Ionicons key={k} name={ICON[k].name} size={size} color="#fff" accessibilityLabel={ICON[k].label} style={THUMB_TEXT_FX} />
      ))}
    </View>
  );
}
