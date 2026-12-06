import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText } from "./text";
import { Icon } from "./icon";
import { fadedStyle } from "./fade-style";

/**
 * 上拉選單的「可點進去的列」（杜杜龍 2026-11-18 永久指示：所有上拉選單統一，改一次全站一起變）：
 * 左邊縮圖（`SheetThumb`）→ 標題（最多 2 行，可加副標題）→ 右邊依序是：數量膠囊（`count`，**只顯示數字**）、自訂標籤（`right`）、
 * **放大的向右箭頭**（`chevron`，預設有；25 像素）。列與列之間用細線分隔、整列最小觸控高度一致。
 * 要改列高、箭頭大小、數量膠囊樣式只改這個檔案；新增任何上拉選單的點選列一律用它，不可再自己畫「›」或「有N個…」。
 */
/**
 * 窄字體（杜杜龍 2026-12-04：日期要一列顯示完整、又不想縮小字體）：只用在數字與符號（日期）。
 * 只有副標題（第二行）用窄字體，標題（第一行）一律一般字體（杜杜龍 2026-12-06）。
 * 字體清單依序：Arial Narrow（macOS、iOS 內建）→ Roboto Condensed／sans-serif-condensed（Android 內建）→ Avenir Next Condensed（Apple）→ 一般無襯線；
 * 每個系統都至少有一款窄的，沒有就退回一般字體（此時才靠最多縮 15% 救）。
 */
export const NARROW_FONT = '"Arial Narrow", "Roboto Condensed", "sans-serif-condensed", "Avenir Next Condensed", "Helvetica Neue", sans-serif';
/** 日期文字：全形「～」換成半形「~」（窄很多）。全站顯示日期的地方共用。 */
export const narrowDate = (s: string) => s.replace(/\s*～\s*/g, "~");
export const NARROW = { fontFamily: NARROW_FONT, letterSpacing: -0.2 } as const;

export function SheetRow({ leading, title, subtitle, count, right, onPress, faded, disabled, chevron = true, accessibilityLabel, fitTitle, fitSubtitle }: { /** 標題強制一列（太長才縮小字級；標題一律用一般字體，杜杜龍 2026-12-06）。 */ fitTitle?: boolean; /** 副標題強制一列（太長才縮小字級）；副標題一律用窄字體。 */ fitSubtitle?: boolean; leading?: ReactNode; title: string; subtitle?: string; count?: number; right?: ReactNode; onPress?: () => void; faded?: boolean; disabled?: boolean; chevron?: boolean; accessibilityLabel?: string }) {
  const { c } = useTheme();
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={accessibilityLabel ?? title} disabled={disabled} onPress={onPress} style={[styles.row, { borderTopColor: c.border }, faded ? fadedStyle : null, disabled ? { opacity: 0.4 } : null]}>
      {leading}
      <View style={{ flex: 1, gap: 2 }}>
        <AppText variant="body" style={{ fontWeight: "700" }} numberOfLines={fitTitle ? 1 : 2} adjustsFontSizeToFit={fitTitle} minimumFontScale={fitTitle ? 0.85 : undefined}>
          {title}
        </AppText>
        {subtitle ? (
          <AppText variant="callout" tone="muted" numberOfLines={1} style={NARROW} adjustsFontSizeToFit={fitSubtitle} minimumFontScale={fitSubtitle ? 0.85 : undefined}>
            {subtitle}
          </AppText>
        ) : null}
      </View>
      {count !== undefined ? <CountPill count={count} /> : null}
      {right}
      {chevron ? <Icon name="chevron-forward" size={25} color={c.textMuted} /> : null}
    </Pressable>
  );
}

/** 數量膠囊：只顯示數字。 */
export function CountPill({ count }: { count: number }) {
  const { c } = useTheme();
  return (
    <View style={[styles.pill, { backgroundColor: c.surfaceMuted, borderColor: c.border }]} accessible={false}>
      <AppText variant="callout" style={{ color: c.text, fontWeight: "800" }}>
        {count}
      </AppText>
    </View>
  );
}

/** 列左邊的縮圖框（16:9 小圖，白底，透明背景的圖才不會發黑）。 */
export function SheetThumb({ children }: { children: ReactNode }) {
  return <View style={styles.thumb}>{children}</View>;
}

/** 列左邊的「圖示框」：官方圖示（YouTube 等）、播放圖示沒有縮圖底，**不可用白底**（杜杜龍 2026-11-21：深色模式不該出現白色方塊）；寬度跟 `SheetThumb` 一樣，標題才對得齊。 */
export function SheetIconBox({ children }: { children: ReactNode }) {
  return <View style={styles.iconBox}>{children}</View>;
}

const styles = StyleSheet.create({
  iconBox: { width: 64, height: 36, alignItems: "center", justifyContent: "center" },
  row: { flexDirection: "row", alignItems: "center", gap: space.sm, minHeight: minTouch + 12, borderTopWidth: StyleSheet.hairlineWidth, borderRadius: radius.sm },
  // 數量膠囊：小圓形徽章（杜杜龍 2026-11-20：原本在列裡被拉成又高又胖的橢圓），垂直置中、不隨列高拉長。
  pill: { alignSelf: "center", minWidth: 28, height: 28, paddingHorizontal: 8, borderRadius: radius.pill, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  thumb: { width: 64, height: 36, borderRadius: radius.sm, backgroundColor: "#fff", overflow: "hidden" },
});
