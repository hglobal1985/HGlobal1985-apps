import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { api } from "@/api/client";
import { markCourseOpened } from "@/lib/course-opens";
import { AppText } from "@/ui";
import { SubscribeButton, useSubscribe, type SubKind, type SubscribeProps } from "./subscribe";

/**
 * 封面統計模組（杜杜龍 2026-11-18：所有課程、教材清單、系列、中心的首頁封面圖，一律放同一組「訂閱鈕＋點閱次數」；
 * 之後要改樣式、位置、文字，只改這個檔案，全站一起變）：
 *  - `useCoverStats(kind, key, loginNext, noun?)`：進入頁面就把點閱 +1（訪客也算、重新整理也算），並讀取訂閱人數與狀態；
 *    kind＝中心 `center`（key＝中心名稱）／系列 `series`（key＝系列名稱）／課程與教材清單 `course`（key＝課程編號）。
 *  - `CoverBadges`：封面下緣那一排（左：訂閱鈕，右：「N 點閱」）。不再顯示課程數、章節數（杜杜龍 2026-11-18 刪除）。
 * 用在：中心頁與系列頁封面（`CenterHero`）、課程與教材清單頁封面（`EdmStage`）。新增任何有封面的頁面也一律用它。
 */
export type CoverStats = { subscribe?: SubscribeProps; views: number | null };

const VIEW_API: Record<SubKind, { path: string; body: (key: string) => object }> = {
  center: { path: "/center-views", body: (key) => ({ center: key }) },
  series: { path: "/series-views", body: (key) => ({ series: key }) },
  course: { path: "/course-views", body: (key) => ({ courseId: key }) },
};

export function useCoverStats(kind: SubKind, key: string | null, loginNext: string, noun?: string): CoverStats {
  const [views, setViews] = useState<number | null>(null);
  useEffect(() => {
    setViews(null);
    if (!key) return;
    if (kind === "course") markCourseOpened(key); // 「學習中」依最近一次開啟排序（杜杜龍 2026-12-10）
    api<{ total?: number }>("POST", VIEW_API[kind].path, VIEW_API[kind].body(key))
      .then((r) => setViews(typeof r.total === "number" ? r.total : null))
      .catch(() => undefined);
  }, [kind, key]);
  const subscribe = useSubscribe(kind, key, loginNext, noun);
  return { subscribe, views };
}

/** 封面上的留言數（杜杜龍 2026-12-10）：留言圖示＋則數，點了捲到頁面下方的留言區。 */
export type CoverComments = { count: number; onPress: () => void };

export function CoverBadges({ stats, comments }: { stats: CoverStats; comments?: CoverComments }) {
  const views = (
    <View style={styles.chip} pointerEvents="none">
      <AppText variant="caption" style={styles.chipText} {...({ dataSet: { noScale: "" } } as object)}>
        {stats.views ?? 0} 點閱
      </AppText>
    </View>
  );
  return (
    <View style={styles.row} pointerEvents="box-none">
      {/* 訂閱鈕（杜杜龍 2026-11-17）：最左邊、比標籤大、實心不透明；鈴鐺圖案與主選單「通知」一致，旁邊是訂閱人數。 */}
      {stats.subscribe ? <SubscribeButton {...stats.subscribe} /> : null}
      {comments ? (
        <View style={styles.right} pointerEvents="box-none">
          <CommentChip {...comments} />
          {views}
        </View>
      ) : (
        <View style={styles.right} pointerEvents="box-none">
          {views}
        </View>
      )}
    </View>
  );
}

/** 留言數標籤（和點閱同一種半透明膠囊）：沒有點閱列的封面（一般課程）單獨放在右下角。 */
export function CommentChip({ count, onPress }: CoverComments) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={`留言 ${count} 則，點一下到留言區`} hitSlop={8} onPress={onPress} style={({ pressed }) => [styles.chip, styles.cmChip, pressed && { opacity: 0.7 }]}>
      <Ionicons name="chatbubble-ellipses-outline" size={15} color="#fff" />
      <AppText variant="caption" style={styles.chipText} {...({ dataSet: { noScale: "" } } as object)}>
        {count}
      </AppText>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  // 訂閱鈕在左下角、點閱在右下角（杜杜龍 2026-11-21 方案 A）：外層容器左右各留 12，這一排撐滿寬度、兩端對齊。
  row: { flexDirection: "row", gap: 6, alignItems: "center", justifyContent: "space-between", alignSelf: "stretch" },
  chip: { paddingHorizontal: 10, paddingVertical: 4, borderRadius: 999, backgroundColor: "rgba(0,0,0,0.42)" },
  chipText: { color: "#fff", fontWeight: "700" },
  right: { flexDirection: "row", alignItems: "center", gap: 6, marginLeft: "auto" },
  cmChip: { flexDirection: "row", alignItems: "center", gap: 4, minHeight: 26 },
});
