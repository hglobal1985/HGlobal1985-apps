import Ionicons from "@expo/vector-icons/Ionicons";
import { StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { AppText } from "./text";

/**
 * 縮圖下方的綠色來源條（杜杜龍 2026-12-21「做成共用的，以後修改才會一致」）：全站唯一一份，改這裡就全部一起變。
 * 用在：中心卡 EDM 綁定課程（「可重播」）、檔案下載頁每張縮圖（課程來源／頻道作者）。
 * kind：course＝課程（書本圖示，和課程頁「寰宇課程」同一個）、channel＝個人頻道（人頭圖示）、replay＝EDM 綁定課程。
 */
export type SourceKind = "course" | "channel" | "replay";
const ICON: Record<SourceKind, React.ComponentProps<typeof Ionicons>["name"]> = { course: "library", channel: "person", replay: "school" };

export function SourceBar({ kind, text }: { kind: SourceKind; text: string }) {
  const { c } = useTheme();
  return (
    <View style={[styles.bar, { backgroundColor: c.accent }]} pointerEvents="none">
      <Ionicons name={ICON[kind]} size={13} color="#fff" />
      <AppText variant="caption" numberOfLines={1} style={styles.text}>
        {text}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: "row", alignItems: "center", gap: 4, paddingHorizontal: 6, paddingVertical: 4, minHeight: 24 },
  text: { color: "#fff", fontSize: 12, lineHeight: 16, fontWeight: "400", flexShrink: 1 },
});
