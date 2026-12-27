/** 分區：標題列（圖示＋字＋數量＋右邊的「看全部 ›」、下面一條同色的線）＋內容。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useTheme } from "../theme/theme.tsx";
import type { Tint } from "../theme/tokens.ts";
import { CountPill } from "./count-pill.tsx";
import { Icon, type IconName } from "./icon";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type SectionProps = {
  title: string;
  icon?: IconName;
  /** 分區顏色：名稱（green、red、blue…）或伺服器給的色碼；不寫＝佈景的標題色（main）。 */
  tint?: Tint | (string & {});
  count?: number | string | null;
  /** 右邊的字；預設「看全部」。 */
  more?: string;
  href?: string;
  onMore?: () => void;
  right?: ReactNode;
  /** plain＝沒有底線的小標題。 */
  look?: "line" | "plain";
  gap?: number;
  children?: ReactNode;
};
const NAMES = new Set(["main", "green", "red", "blue", "purple", "orange", "teal", "gray"]);
export function Section({ title, icon, tint = "main", count, more = "看全部", href, onMore, right, look = "line", gap = 12, children }: SectionProps) {
  const theme = useTheme();
  const { c, sz, sp } = theme;
  const ink = NAMES.has(tint) ? theme.tint(tint as Tint) : tint;
  const line = look === "line";
  return (
    <View style={{ gap: sp(gap) }}>
      <View style={{ minHeight: sz(line ? 56 : 40), flexDirection: "row", alignItems: "center", gap: sp(8), borderBottomWidth: line ? 3 : 0, borderBottomColor: ink }}>
        {icon ? <Icon name={icon} size={line ? 27 : 22} color={ink} /> : null}
        <Text variant={line ? "title" : "headline"} role="heading" lines={2} style={{ flexShrink: 1, color: line ? ink : c.text }}>
          {title}
        </Text>
        <CountPill count={count} />
        <View style={{ flex: 1 }} />
        {right}
        {href || onMore ? (
          <Press href={href} onPress={onMore} label={`${title}，${more}`} style={{ flexDirection: "row", alignItems: "center", minHeight: sz(44), paddingLeft: sp(8) }}>
            <Text variant="callout" bold tone="muted">
              {more}
            </Text>
            <Icon name="chevron-forward" size={16} color={c.textMuted} />
          </Press>
        ) : null}
      </View>
      {children}
    </View>
  );
}
