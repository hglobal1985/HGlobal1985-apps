import Ionicons from "@expo/vector-icons/Ionicons";
import { Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { barHeight } from "@/theme/tokens";
import { useTheme } from "@/theme/theme";
import { cancelAllUploads, useUploadTasks } from "./upload-tasks";

/** 狀態列固定高度：不論同時傳幾個檔案都一樣高（杜杜龍 2026-12-18）。 */
export const UPLOAD_BAR_H = 76;
const GREEN = "#06C755";

/**
 * 全站上傳狀態列（杜杜龍 2026-12-18）：放在根版面，固定在上方工具列正下方，每一頁都看得到；
 * 字放大、檔名太長最多換兩行（超過用…），右邊大 ✕ 取消上傳。同時好幾個檔案時顯示第一個的檔名＋「另有 N 個」，總進度取平均。
 */
export function UploadStatusBar() {
  const list = useUploadTasks();
  const insets = useSafeAreaInsets();
  const { c } = useTheme();
  if (!list.length) return null;
  const first = list[0]!;
  const pct = Math.round(list.reduce((n, t) => n + (t.pct ?? 0), 0) / list.length);
  const more = list.length > 1 ? `（另有 ${list.length - 1} 個）` : "";
  return (
    <View accessibilityLiveRegion="polite" style={{ position: "absolute", left: 0, right: 0, top: insets.top + barHeight, zIndex: 40, height: UPLOAD_BAR_H, flexDirection: "row", alignItems: "center", gap: 10, paddingLeft: 14, paddingRight: 8, backgroundColor: c.surface, borderBottomWidth: 1, borderBottomColor: c.border, shadowColor: "#000", shadowOpacity: 0.15, shadowRadius: 6, shadowOffset: { width: 0, height: 2 }, elevation: 4 }}>
      <View style={{ flex: 1, gap: 6 }}>
        <Text numberOfLines={2} ellipsizeMode="middle" style={{ fontSize: 16, lineHeight: 21, color: c.text, fontWeight: "600" }}>
          {first.label}
          {more}
        </Text>
        {/* 百分比放在進度條右邊，永遠看得到（檔名再長也不會被擠掉，杜杜龍 2026-12-18） */}
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1, height: 8, borderRadius: 4, backgroundColor: c.border, overflow: "hidden" }}>
            <View style={{ width: `${Math.max(3, pct)}%`, height: 8, borderRadius: 4, backgroundColor: GREEN }} />
          </View>
          <Text style={{ minWidth: 48, textAlign: "right", fontSize: 17, fontWeight: "800", color: GREEN, fontVariant: ["tabular-nums"] }}>{`${pct}%`}</Text>
        </View>
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={list.length > 1 ? `取消全部 ${list.length} 個上傳` : "取消上傳"} hitSlop={6} onPress={cancelAllUploads} style={{ width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: c.background }}>
        <Ionicons name="close" size={28} color={c.text} />
      </Pressable>
    </View>
  );
}
