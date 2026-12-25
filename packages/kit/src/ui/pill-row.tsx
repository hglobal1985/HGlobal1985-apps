/**
 * 並排的膠囊：一定排在同一列，放不下就一起縮、尾巴顯示「…」，不會掉到第二列（杜杜龍 2026-12-11 永久規定）。
 *   <PillRow><OutlinePill icon="people-outline" text="中正中心" /><OutlinePill text="3 位講師" keep /></PillRow>
 */
import type { ReactNode } from "react";
import { View, type StyleProp, type ViewStyle } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export function PillRow({ children, style }: { children: ReactNode; style?: StyleProp<ViewStyle> }) {
  const { sp } = useTheme();
  return <View style={[{ flexDirection: "row", flexWrap: "nowrap", alignItems: "center", gap: sp(8), minWidth: 0, maxWidth: "100%" }, style]}>{children}</View>;
}

export type OutlinePillProps = {
  icon?: IconName;
  text: string;
  tone?: "muted" | "text" | "accent";
  trailIcon?: IconName;
  trailColor?: string;
  onPress?: () => void;
  href?: string;
  label?: string;
  /** 這一顆不縮，讓別顆縮。 */
  keep?: boolean;
};
export function OutlinePill({ icon, text, tone = "muted", trailIcon, trailColor, onPress, href, label, keep }: OutlinePillProps) {
  const { c, sz } = useTheme();
  const ink = tone === "accent" ? c.accentText : tone === "text" ? c.text : c.textMuted;
  const style: ViewStyle = { flexDirection: "row", alignItems: "center", gap: 4, flexShrink: keep ? 0 : 1, minWidth: 0, borderWidth: 1, borderColor: ink, borderRadius: 999, paddingHorizontal: 10, minHeight: sz(36) };
  const body = (
    <>
      {icon ? <Icon name={icon} size={18} color={ink} /> : null}
      <Text variant="caption" bold lines={1} style={{ color: ink, flexShrink: 1, minWidth: 0 }}>
        {text}
      </Text>
      {trailIcon ? <Icon name={trailIcon} size={18} color={trailColor ?? ink} /> : null}
    </>
  );
  return onPress || href ? (
    <Press onPress={onPress} href={href} label={label ?? text} style={style}>
      {body}
    </Press>
  ) : (
    <View aria-label={label} style={style}>
      {body}
    </View>
  );
}
