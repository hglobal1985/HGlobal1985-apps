import { useMemo, useState } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { Ionicons } from "@expo/vector-icons";
import type { CourseSummary } from "@/api/client";
import { useApi, useSession } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { AppText } from "@/ui";
import { groupBySeries } from "./sort";
import { SeriesTile } from "./series-tile";

/**
 * 「我的成功之路」（杜杜龍 2026-12-06）：曾擔任分享者（名字已被超級管理員綁定到這位會員）的人，課程頁最上面多一條金黃色欄，
 * 標題配皇冠，裡面是「他分享過的那幾門課的課程卡」；同一系列的課不合併，每門課各一張卡。沒有分享過就整條不出現。
 * 資料：GET /my/success-path（伺服器依綁定關係與課程權限算出）。
 */
const GOLD = { light: { bg: "#FFF1C2", fg: "#9A6B00" }, dark: { bg: "#3E3210", fg: "#F5C84A" } };

export function SuccessPath({ width }: { width: number }) {
  const { member } = useSession();
  const { scheme } = useTheme();
  const [folded, setFolded] = useState(false);
  const res = useApi<{ courses: CourseSummary[] }>(member ? "/my/success-path" : null);
  const groups = useMemo(() => (res.data?.courses ?? []).map((c) => groupBySeries([{ ...c, series: "" }], [c])[0]!), [res.data]);
  if (!member || !groups.length) return null;
  const look = GOLD[scheme];
  return (
    <>
      <Pressable onPress={() => setFolded((v) => !v)} accessibilityRole="header" accessibilityState={{ expanded: !folded }} accessibilityLabel={`我的成功之路，${groups.length}`} style={[styles.band, { borderBottomColor: look.fg }]}>
        <AppText style={{ fontSize: 24, lineHeight: 30 }}>👑</AppText>
        <AppText variant="headline" style={{ fontWeight: "800", color: look.fg, flex: 1, fontSize: 19 }}>
          我的成功之路
        </AppText>
        <View style={[styles.count, { backgroundColor: look.bg }]}>
          <AppText variant="callout" style={{ color: look.fg, fontWeight: "800" }}>
            {groups.length}
          </AppText>
        </View>
        <View style={styles.fold}>
          <AppText variant="callout" style={{ color: look.fg, fontWeight: "800" }}>
            {folded ? "展開" : "收合"}
          </AppText>
          <Ionicons name={folded ? "chevron-down" : "chevron-up"} size={20} color={look.fg} />
        </View>
      </Pressable>
      {folded ? null : groups.map((g) => <SeriesTile key={g.key} group={g} width={width} />)}
    </>
  );
}

const styles = StyleSheet.create({
  band: { width: "100%", minHeight: 52, flexDirection: "row", alignItems: "center", gap: 10, paddingHorizontal: 4, paddingVertical: 8, borderBottomWidth: 3 },
  count: { minWidth: 32, height: 32, paddingHorizontal: 9, borderRadius: 16, alignItems: "center", justifyContent: "center" },
  fold: { minHeight: 36, flexDirection: "row", alignItems: "center", gap: 2 },
});
