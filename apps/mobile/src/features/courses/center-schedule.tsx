import { albumKey } from "@/lib/album-open";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, ScrollView, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { resolveUrl } from "@/api/client";
import { useThumb } from "@/lib/thumb";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { openCenterAlbum } from "./center-album-link";
import { EdmLightbox } from "./edm-viewer";

/**
 * 中心每月課表（杜杜龍 2026-11-21 選方案 A）：中心頁封面與廣播公告下方的課表卡（沒有標題）——縮圖、最近幾個月的月份小鈕（同一列最右邊是「歷年課表」進入鈕）；
 * 點圖用照片放大視窗（下載、分享、雙指縮放）。沒有任何課表時整張卡不顯示。資料公開（訪客也看得到）。
 * 上傳在中心頁「編輯」面板的「課表管理」（features/admin/center-schedule-editor.web.tsx）。
 */
export type Schedules = { items: { ym: string; url: string }[] };

export function useCenterSchedules(center: string) {
  return useApi<Schedules>(center ? `/center-schedules?center=${encodeURIComponent(center)}` : null);
}

/** 台灣現在的年月（YYYY-MM）。 */
export const thisYm = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 7);
export const ymLabel = (ym: string) => `${Number(ym.slice(0, 4))}年${Number(ym.slice(5))}月`;

export function ScheduleCard({ items, title, address, center }: { items: Schedules["items"]; title: string; address?: string; /** 中心原始名稱：有給才顯示「歷年課表 ›」（跳到相簿的中心課表資料夾）。 */ center?: string }) {
  const { c } = useTheme();
  const { width: winW } = useWindowDimensions();
  const thumb = useThumb();
  const [picked, setPicked] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const now = thisYm();
  // 預設顯示本月；本月沒有就用「不晚於本月」最新的一張，再沒有就用最新的。
  const def = useMemo(() => (items.find((x) => x.ym === now) ?? items.find((x) => x.ym <= now) ?? items[0])?.ym ?? "", [items, now]);
  const sel = items.find((x) => x.ym === picked) ?? items.find((x) => x.ym === def);
  // 課表圖依照片原本的比例顯示、寬度撐滿課表卡（杜杜龍 2026-12-09「課表寬度要極限最大化」）：左右只留課表卡本身的內距（和上方月份鈕、地址同一個間距）。
  const src = sel ? thumb(resolveUrl(sel.url), Math.min(winW, 720)) : "";
  const [ratio, setRatio] = useState<Record<string, number>>({});
  useEffect(() => {
    if (!src || ratio[src]) return;
    Image.getSize(src, (w, h) => (w > 0 && h > 0 ? setRatio((r) => ({ ...r, [src]: w / h })) : undefined), () => undefined);
  }, [src, ratio]);
  if (!sel) return null;
  const chipLabel = (ym: string) => (ym.slice(0, 4) === now.slice(0, 4) ? `${Number(ym.slice(5))}月` : `${ym.slice(0, 4)}/${Number(ym.slice(5))}`);
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      {items.length > 1 ? (
        // 月份小鈕在左、「歷年課表」在同一列最右邊（杜杜龍 2026-11-21）；上方不再有「本月課表」標題。
        <View style={styles.chipRow}>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ flex: 1 }} contentContainerStyle={styles.chips}>
            {/* 固定只顯示最近三個月的月份鈕（杜杜龍 2026-12-09），更早的從「歷年課表 ›」看。 */}
            {items.slice(0, 3).map((x) => {
              const on = x.ym === sel.ym;
              return (
                <Pressable key={x.ym} accessibilityRole="button" accessibilityState={{ selected: on }} accessibilityLabel={ymLabel(x.ym)} onPress={() => setPicked(x.ym)} style={[styles.chip, { backgroundColor: on ? c.accent : c.surfaceMuted, borderColor: on ? c.accent : c.border }]}>
                  <AppText variant="callout" style={{ color: on ? c.textOnAccent : c.text, fontWeight: on ? "800" : "600" }}>
                    {chipLabel(x.ym)}
                  </AppText>
                </Pressable>
              );
            })}
          </ScrollView>
          {/* 歷年課表＝跳到「課程 › 相簿 › 中心課表」這個中心的資料夾（杜杜龍 2026-12-09，取代上拉選單）；沒給中心就不顯示。 */}
          {center ? <Pressable accessibilityRole="link" accessibilityLabel="歷年課表（到課程 › 相簿）" onPress={() => openCenterAlbum(center, "schedule")} hitSlop={8} style={styles.linkBtn}>
            <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
              歷年課表 ›
            </AppText>
          </Pressable> : null}
        </View>
      ) : null}
      {/* 地址收在課表卡最下面（杜杜龍 2026-11-21 方案二）：細線分隔、小字地址、右邊「導航 ›」與「歷年課表 ›」同樣大小；點整列開啟 Google 地圖。 */}
      {address ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`中心地址：${address}，開啟導航`} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined)} style={[styles.addr, { borderTopColor: c.border }]}>
          <Icon name="location" size={14} color={c.accentText} />
          <AppText variant="caption" tone="muted" numberOfLines={1} style={{ flex: 1 }}>
            {address}
          </AppText>
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
            導航 ›
          </AppText>
        </Pressable>
      ) : null}
      {/* 課表圖放最下方（杜杜龍 2026-11-23）：月份、歷年課表、地址、導航都在圖上方。 */}
      <Pressable accessibilityRole="button" accessibilityLabel={`放大${ymLabel(sel.ym)}課表`} onPress={() => setZoom(true)} style={[styles.img, ratio[src] ? { aspectRatio: ratio[src] } : null]}>
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      </Pressable>
      {zoom ? <EdmLightbox album={center ? `schedule:${albumKey(center)}` : undefined} uri={sel.url} title={`${title} ${ymLabel(sel.ym)}課表`} items={items.map((x) => ({ uri: x.url, title: `${title} ${ymLabel(x.ym)}課表` }))} index={Math.max(0, items.findIndex((x) => x.ym === sel.ym))} onClose={() => setZoom(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.md, padding: space.md, gap: space.sm },
  chipRow: { flexDirection: "row", alignItems: "center", gap: space.sm },
  linkBtn: { minHeight: 44, justifyContent: "center" },
  img: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.sm, overflow: "hidden", backgroundColor: "#fff" },
  chips: { gap: 6, paddingVertical: 2 },
  chip: { minHeight: 36, paddingHorizontal: 14, borderRadius: 999, borderWidth: 1, alignItems: "center", justifyContent: "center" },
  addr: { flexDirection: "row", alignItems: "center", gap: 6, minHeight: 44, borderTopWidth: StyleSheet.hairlineWidth, paddingTop: 2 },
  fill: { width: "100%", height: "100%" },
});
