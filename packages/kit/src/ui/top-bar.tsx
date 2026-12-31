/**
 * 上方工具列。一般不用自己放，Screen 會畫；要自己排版的頁面才直接用。
 * 高度每一頁都一樣、永遠不變；標題放不下就縮小（theme/bar-fit.ts）。
 * 最右邊一律是靜音鈕（杜杜龍 2026-12-27），其他按鈕用 right 放在它左邊；通知都在聊天的三位 AI助理那裡，工具列不放鈴鐺。
 */
import { Children, Fragment, isValidElement, type ReactNode } from "react";
import { View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { pressBack } from "../layers/leave.ts";
import { barFit, wideOf } from "../theme/bar-fit.ts";
import { useLayout } from "../theme/layout.ts";
import { useTheme, type Theme } from "../theme/theme.tsx";
import { barHeight, shadow } from "../theme/tokens.ts";
import { Icon, type IconName } from "./icon";
import { IconButton } from "./icon-button.tsx";
import { Press } from "./press";
import { SoundKey } from "./sound-key.tsx";
import { Text } from "./text.tsx";
import { useToTop } from "./to-top.ts";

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
  /** 靜音時把靜音鈕塗黃（畫面中間有「按右上角喇叭」的大提示時）。 */
  litSound?: boolean;
};
/** 工具列上的東西大概多寬：一顆圖示一格，寫字的照字數。用來算標題還剩多少位置。 */
const roomOf = (node: ReactNode, t: Theme): number =>
  Children.toArray(node).reduce<number>((n, x) => {
    if (!isValidElement<{ children?: ReactNode; label?: string; icon?: string }>(x)) return n;
    const { children, label, icon } = x.props;
    if (x.type === Fragment) return n + roomOf(children, t);
    // 有 label 又包著東西的（點了會走的大頭照）是一格；label 只是念給看不見的人聽的，不能照字數算，不然標題會被擠得很小。
    return n + (label && !icon && !children ? wideOf(label) * t.fs(17) + t.sp(24) : t.sz(48));
  }, 0);

export function TopBar({ title, subtitle, up = "/home", onBack, leading, right, clear, litSound }: TopBarProps) {
  const t = useTheme();
  const { c, sz, sp } = t;
  const { width } = useLayout();
  const safe = useSafeAreaInsets();
  const ink = clear ? c.textOnAccent : c.text;
  const toTop = useToTop();
  const back = up !== false || !!onBack;
  const start = back ? sp(4) : sp(16);
  const room = width - start - (back ? sz(48) : 0) - (leading ? roomOf(leading, t) + sp(8) : 0) - roomOf(right, t) - sz(48) - (toTop ? sz(20) : 0) - sp(6) - sp(4) * (back && leading ? 3 : 2);
  const high = sz(barHeight);
  const fit = barFit(title, subtitle ?? "", room, high, t.fit.text);
  return (
    <View {...({ dataSet: { bar: "top" } } as object)} style={{ backgroundColor: clear ? undefined : c.bar, boxShadow: clear ? undefined : shadow.bar, paddingTop: safe.top, zIndex: 2 }}>
      <View style={{ height: high, flexDirection: "row", alignItems: "center", gap: sp(4), paddingLeft: start, paddingRight: sp(6) }}>
        {back ? <IconButton icon="chevron-back" label="返回" size={28} color={ink} onPress={onBack ?? (() => pressBack(up || undefined))} /> : null}
        {leading ? <View style={{ marginRight: sp(8) }}>{leading}</View> : null}
        <Press squeeze="none" disabled={!toTop} label={toTop ? "回到最上面" : title} onPress={toTop ?? undefined} style={{ flex: 1, minWidth: 0, alignSelf: "stretch", flexDirection: "row", alignItems: "center", gap: 2 }}>
        <View style={{ flexShrink: 1, minWidth: 0 }}>
          {/* 工具列的高度永遠不變：放不下就縮小，不用「…」（杜杜龍 2026-12-28）。 */}
          <Text role="heading" aria-level={1} bold fixed style={{ color: ink, fontSize: fit.size, lineHeight: fit.line }}>
            {title}
          </Text>
          {subtitle ? (
            <Text fixed tone="muted" numberOfLines={fit.subRows} style={[{ fontSize: fit.sub, lineHeight: fit.subLine }, clear ? { color: ink } : null]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
          {toTop ? <Icon name="arrow-up" size={18} color={clear ? ink : c.accentText} /> : null}
        </Press>
        <View style={{ flexDirection: "row", alignItems: "center" }}>
          {right}
          <SoundKey color={ink} lit={litSound} />
        </View>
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
