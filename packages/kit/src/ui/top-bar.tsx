/** 上方工具列。一般不用自己放，Screen 會畫；要自己排版的頁面才直接用。 */
import type { ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pressBack } from "../layers/leave.ts";
import { useTheme } from "../theme/theme.tsx";
import { barHeight, shadow } from "../theme/tokens.ts";
import { Icon, type IconName } from "./icon";
import { IconButton } from "./icon-button.tsx";
import { Press } from "./press";
import { Text } from "./text.tsx";

export type TopBarProps = {
  title: string;
  subtitle?: string;
  /** 返回鈕：前面沒有我們的頁面可以退時去哪裡；false＝不要返回鈕（分頁的第一頁）。 */
  up?: string | false;
  /** 自己處理返回（通常不用給，Screen 和面板會處理）。 */
  onBack?: () => void;
  /** 標題左邊（App 標誌、頭像）。 */
  leading?: ReactNode;
  right?: ReactNode;
  /** 透明底（疊在封面上）。 */
  clear?: boolean;
};
export function TopBar({ title, subtitle, up = "/home", onBack, leading, right, clear }: TopBarProps) {
  const { c, sz, sp } = useTheme();
  const safe = useSafeAreaInsets();
  const ink = clear ? c.textOnAccent : c.text;
  return (
    <View style={{ backgroundColor: clear ? undefined : c.bar, boxShadow: clear ? undefined : shadow.bar, paddingTop: safe.top, zIndex: 2 }}>
      <View style={{ minHeight: sz(barHeight), flexDirection: "row", alignItems: "center", gap: sp(4), paddingLeft: up === false && !onBack ? sp(16) : sp(4), paddingRight: sp(6) }}>
        {up !== false || onBack ? <IconButton icon="chevron-back" label="返回" size={28} color={ink} onPress={onBack ?? (() => pressBack(up || undefined))} /> : null}
        {leading ? <View style={{ marginRight: sp(8) }}>{leading}</View> : null}
        <View style={{ flex: 1, minWidth: 0, paddingVertical: 6 }}>
          {/* 標題放不下就縮小、再換行，不用「…」（杜杜龍的規定）。 */}
          <Text role="heading" aria-level={1} bold style={{ color: ink, fontSize: title.length > 16 ? 16 : title.length > 11 ? 18 : 19, lineHeight: title.length > 16 ? 21 : 25 }}>
            {title}
          </Text>
          {subtitle ? (
            <Text variant="caption" tone="muted" lines={1} style={clear ? { color: ink } : undefined}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {right ? <View style={{ flexDirection: "row", alignItems: "center" }}>{right}</View> : null}
      </View>
    </View>
  );
}
/** 工具列右邊的按鈕：有字的用綠色字；只有圖示就給 icon。 */
export function TopBarButton({ label, icon, onPress, href, badge, tone = "accent" }: { label: string; icon?: IconName; onPress?: () => void; href?: string; badge?: number; tone?: "accent" | "text" | "white" }) {
  const { c, sz, sp } = useTheme();
  const ink = tone === "accent" ? c.accentText : tone === "white" ? c.textOnAccent : c.text;
  if (icon) return <IconButton icon={icon} label={label} onPress={onPress} href={href} badge={badge} color={ink} />;
  return (
    <Press onPress={onPress} href={href} style={{ minHeight: sz(48), paddingHorizontal: sp(10), justifyContent: "center" }}>
      <Text variant="headline" style={{ color: ink }}>
        {label}
      </Text>
    </Press>
  );
}
/** 分頁第一頁左上角的標誌。 */
export function AppMark({ size = 38 }: { size?: number }) {
  const { c, sz } = useTheme();
  return (
    <View style={{ width: sz(size), height: sz(size), borderRadius: 9, backgroundColor: c.accent, alignItems: "center", justifyContent: "center" }}>
      <Icon name="hg-seedling" size={size * 0.66} color={c.gold} />
    </View>
  );
}
