/** 面板、選單、設定頁裡的一列：左圖示＋標題（＋小字）＋右邊（數量、開關、›）。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type SheetRowProps = {
  title: string;
  subtitle?: ReactNode;
  icon?: IconName;
  iconColor?: string;
  /** 自己畫左邊的東西（縮圖、頭像）；給了就取代 icon。 */
  leading?: ReactNode;
  count?: number | string | null;
  right?: ReactNode;
  /** 這一列右邊另外一顆按鈕（導航、刪掉…）：放在整列的按鈕外面，才不會按鈕包按鈕。 */
  action?: ReactNode;
  onPress?: () => void;
  href?: string;
  /** 目前選的這一個：淡綠底＋打勾。 */
  selected?: boolean;
  disabled?: boolean;
  /** 灰色不能按的原因。 */
  why?: string;
  /** 右邊的 ›；有 href 會自動出現。 */
  chevron?: boolean;
  danger?: boolean;
  /** 標題最多幾行；預設 2。 */
  lines?: number;
};
export function SheetRow({ title, subtitle, icon, iconColor, leading, count, right, onPress, href, selected, disabled, why, chevron = !!href, danger, lines = 2, action }: SheetRowProps) {
  const { c, sz, sp } = useTheme();
  const off = !!disabled || !!why;
  const ink = danger ? c.danger : c.text;
  const note = why ?? subtitle;
  const inner = (
    <>
      {leading ?? (icon ? <Icon name={icon} size={24} color={iconColor ?? (danger ? c.danger : c.accentText)} /> : null)}
      <View style={{ flex: 1, minWidth: 0 }}>
        <Text variant="body" bold={selected} lines={lines} style={{ color: ink }}>
          {title}
        </Text>
        {typeof note === "string" ? (
          <Text variant="caption" tone="muted">
            {note}
          </Text>
        ) : (
          note
        )}
      </View>
      {count !== undefined && count !== null ? <CountPill count={count} /> : null}
      {right}
      {selected ? <Icon name="checkmark" size={24} color={c.accentText} /> : chevron ? <Icon name="chevron-forward" size={20} color={c.textMuted} /> : null}
    </>
  );
  const style = { flexDirection: "row", alignItems: "center", gap: sp(12), minHeight: sz(56), paddingVertical: sp(8), paddingHorizontal: sp(8), borderRadius: 12, opacity: off ? 0.5 : 1, backgroundColor: selected ? c.accentSoft : undefined } as const;
  if (!onPress && !href) return <View style={style}>{inner}</View>;
  const row = (
    <Press squeeze="row" onPress={onPress} href={href} disabled={off} aria-selected={selected} style={[style, action ? { flex: 1, minWidth: 0 } : null]}>
      {inner}
    </Press>
  );
  if (!action) return row;
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: sp(4) }}>
      {row}
      {action}
    </View>
  );
}
