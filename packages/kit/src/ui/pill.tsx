/** 小標籤（狀態、分類）：`<Pill label="審核中" tone="warning" />`。 */
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Text } from "./text.tsx";

export type PillTone = "muted" | "accent" | "danger" | "warning" | "success" | "gold" | "solid" | "dangerSolid";
export function Pill({ label, tone = "muted", icon }: { label: string; tone?: PillTone; icon?: IconName }) {
  const { c, sp } = useTheme();
  const [bg, fg] = {
    muted: [c.surfaceMuted, c.textMuted],
    accent: [c.accentSoft, c.accentText],
    danger: [c.dangerSoft, c.danger],
    warning: [c.warningSoft, c.warning],
    success: [c.successSoft, c.success],
    gold: [c.gold, c.goldText],
    solid: [c.accent, c.textOnAccent],
    dangerSolid: [c.dangerFill, c.textOnAccent],
  }[tone] as [string, string];
  return (
    // 外面多包一層：直的排法貼著左邊、橫的排法跟著旁邊的字對齊。
    <View style={{ flexDirection: "row", flexShrink: 1 }}>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 4, flexShrink: 1, borderRadius: 999, paddingHorizontal: sp(9), paddingVertical: 3, backgroundColor: bg }}>
        {icon ? <Icon name={icon} size={14} color={fg} /> : null}
        <Text variant="tiny" lines={1} style={{ color: fg, flexShrink: 1 }}>
          {label}
        </Text>
      </View>
    </View>
  );
}
/** 「管理員專用」：會員看不到、只有管理的人才有的功能，標題旁邊一律放這一個（杜杜龍 2026-12-30）。 */
export const AdminTag = () => <Pill label="管理員專用" tone="gold" icon="ph-shield-check-fill" />;
