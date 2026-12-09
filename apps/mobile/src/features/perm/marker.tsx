import { Pressable } from "react-native";
import type { PermPoint } from "@/lib/perm-point";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { PERM_KINDS } from "./contract";
import { openSheet, usePermState } from "./store";

/**
 * 權限編輯模式的「鑰匙標記」（杜杜龍 2026-12-10）：出現在每個可以分配權限的元素上方（標題、子標題、子分頁、分類標籤…），
 * 橘色虛線膠囊＝「這裡可以設定誰看得到」，後面寫目前狀態；點了打開權限面板。一排選項（子分頁、分類標籤）共用一個標記，點了先選是哪一個。
 */
export function PermMarker({ route, title, points }: { route: string; title: string; points: PermPoint[] }) {
  const { c } = useTheme();
  const { rules } = usePermState();
  const limited = points.filter((p) => rules.hide[`${route}#${p.id}`]?.who.length);
  const one = points.length === 1 ? points[0]! : null;
  const status = !limited.length ? "全部看得到" : one ? `${rules.hide[`${route}#${one.id}`]!.who.length} 個身分看不到` : `${limited.length} 個有限制`;
  const kind = one ? PERM_KINDS[one.kind] : points.some((p) => p.kind === "tab") ? PERM_KINDS.tab : PERM_KINDS.chip;
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={`設定「${title}」誰看得到，目前${status}`}
      hitSlop={6}
      onPress={() => openSheet(one ? { type: "point", route, point: one } : { type: "points", route, title, points })}
      style={({ pressed }) => [{ alignSelf: "flex-start", maxWidth: "100%", flexDirection: "row", alignItems: "center", gap: 6, minHeight: 34, paddingHorizontal: 10, borderRadius: radius.pill, borderWidth: 1.5, borderStyle: "dashed", borderColor: c.warning, backgroundColor: limited.length ? c.warning : c.warningSoft }, pressed && { opacity: 0.7 }]}
    >
      <Icon name="key" size={16} color={limited.length ? c.warningSoft : c.warning} />
      <AppText variant="caption" numberOfLines={1} style={{ color: limited.length ? c.warningSoft : c.warning, fontWeight: "800", flexShrink: 1 }}>
        {`${kind}｜${status}`}
      </AppText>
    </Pressable>
  );
}
