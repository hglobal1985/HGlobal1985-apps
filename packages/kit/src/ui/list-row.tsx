/** 清單的一列（通知、設定入口、紀錄）：左邊方格圖示或自己畫、中間兩三行字、右邊任意。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { RowEnd } from "./row-end.tsx";
import { Text } from "./text.tsx";

export type ListRowProps = {
  title: string;
  subtitle?: string;
  /** 第三行小字（時間、地點）。 */
  note?: string;
  icon?: IconName;
  iconColor?: string;
  leading?: ReactNode;
  right?: ReactNode;
  /** 這一列右邊另外一顆按鈕（刪掉、導航…）：放在整列的按鈕外面，才不會按鈕包按鈕。 */
  action?: ReactNode;
  onPress?: () => void;
  href?: string;
  /** 沒讀過：左邊一個點、字加粗。 */
  unread?: boolean;
  /** 標亮（從通知點進來的那一筆）。 */
  highlight?: boolean;
  dense?: boolean;
  titleLines?: number;
  /** 每一列下面一條線。 */
  line?: boolean;
};
export function ListRow({ title, subtitle, note, icon, iconColor, leading, right, onPress, href, unread, highlight, dense, titleLines = 2, line, action }: ListRowProps) {
  const { c, sz, sp } = useTheme();
  const style = { flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(dense ? 52 : 64), paddingVertical: sp(dense ? 6 : 9), paddingHorizontal: sp(4), borderRadius: highlight ? 12 : 0, backgroundColor: highlight ? c.warningSoft : undefined, borderBottomWidth: line ? 1 : 0, borderBottomColor: c.border } as const;
  const inner = (
    <>
      {unread ? <View aria-label="還沒看過" style={{ width: 9, height: 9, borderRadius: 9, backgroundColor: c.dangerFill, marginRight: -4 }} /> : null}
      {leading ??
        (icon ? (
          <View style={{ width: sz(40), height: sz(40), borderRadius: 12, backgroundColor: c.accentSoft, alignItems: "center", justifyContent: "center" }}>
            <Icon name={icon} size={22} color={iconColor ?? c.accentText} />
          </View>
        ) : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text bold={unread || !!subtitle} lines={titleLines}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="callout" tone="muted" lines={2}>
            {subtitle}
          </Text>
        ) : null}
        {note ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : null}
      </View>
      {/* 多包一層：小標籤（Pill）自己會靠上，包起來才會跟著整列置中。 */}
      {right ? <View style={{ flexShrink: 0 }}>{right}</View> : href || onPress ? <Icon name="chevron-forward" size={20} color={c.textMuted} /> : null}
    </>
  );
  if (action)
    return (
      <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
        <View style={{ flex: 1, minWidth: 0 }}>
          <ListRow {...{ title, subtitle, note, icon, iconColor, leading, right: right ?? <View />, onPress, href, unread, highlight, dense, titleLines, line }} />
        </View>
        <RowEnd>{action}</RowEnd>
      </View>
    );
  return href || onPress ? (
    <Press squeeze="row" href={href} onPress={onPress} style={style}>
      {inner}
    </Press>
  ) : (
    <View style={style}>{inner}</View>
  );
}
