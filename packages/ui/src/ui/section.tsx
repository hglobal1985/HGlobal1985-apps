import { useState, type ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import { FoldHead, FoldNest } from "./fold";
import { usePermPoint } from "@/lib/perm-point";
import { space } from "@/theme/tokens";
import { AppText } from "./text";

/** 區塊（標題＋內容）。title 空白且沒有 action＝不顯示標題列（例如清單卡的教材區塊）。 */
export function Section({ title, action, children, fold = false, permId }: { title: string; action?: ReactNode; children: ReactNode; /** true＝可收合、預設收起（設定頁的管理頁一律用這個；杜杜龍 2026-11-26）：點標題列展開。 */ fold?: boolean; /** 功能權限模組的固定代碼：標題會跟著日期、名稱變動時才給（例如「12 月還沒上傳」給 `permId="還沒上傳"`），權限設定才不會換個月就對不上。 */ permId?: string }) {
  const [open, setOpen] = useState(!fold);
  // 功能權限模組（lib/perm-point.tsx）：設定功能頁裡有標題的區塊可以分配誰看得到（看不到就整塊不畫）。
  const perm = usePermPoint("sec", title, permId);
  if (perm.hidden) return null;
  // 可收合的區塊：標題列一律用全站統一的白色卡片樣式 FoldHead，展開後的內容放進 FoldNest（杜杜龍 2026-12-09：統一成「統計分析」頁的樣子）。
  if (fold) {
    return (
      <View style={styles.sectionFold}>
        {perm.marker}
        <FoldHead perm={false} title={title} right={action} open={open} onPress={() => setOpen((v) => !v)} />
        {open ? <FoldNest gap={space.md}>{children}</FoldNest> : null}
      </View>
    );
  }
  return (
    <View style={styles.section}>
      {perm.marker}
      {title || action ? (
        <View style={styles.head}>
          <AppText variant="title" accessibilityRole="header" style={{ flex: 1 }}>
            {title}
          </AppText>
          {action}
        </View>
      ) : null}
      {children}
    </View>
  );
}

const styles = StyleSheet.create({
  section: { gap: space.md },
  sectionFold: { gap: space.sm },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
});
