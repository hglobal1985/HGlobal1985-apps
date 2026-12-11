import { albumKey } from "@/lib/album-open";
import { useEffect, useMemo, useState } from "react";
import { Linking, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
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
 * 中心每月課表（杜杜龍 2026-12-11 從五款設計選方案 A「左右切換月份」，取代 2026-11-21 的月份小鈕版）：中心頁封面與廣播公告下方的課表卡——中間大字月份、左右箭頭換月份、課表圖、淡綠地址條（導航）、「看歷年課表 ›」；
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
  // 方案 A（杜杜龍 2026-12-11 從五款挑選）：中間大字月份、左右箭頭換月份（左＝更早、右＝較新；items 由新到舊），
  // 下面課表圖（依原比例、寬度撐滿），再下面淡綠地址條（點了開導航），最下面「看歷年課表 ›」。
  const at = items.findIndex((x) => x.ym === sel.ym);
  const older = items[at + 1];
  const newer = items[at - 1];
  const yr = Number(sel.ym.slice(0, 4));
  const sub = sel.ym === now ? `${yr} 年・本月` : `${yr} 年`;
  const Arrow = ({ to, dir }: { to?: { ym: string }; dir: "back" | "forward" }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={to ? `${dir === "back" ? "上一個" : "下一個"}月：${ymLabel(to.ym)}` : dir === "back" ? "沒有更早的課表" : "沒有更新的課表"} accessibilityState={{ disabled: !to }} disabled={!to} onPress={() => to && setPicked(to.ym)} hitSlop={6} style={[styles.arrow, { backgroundColor: c.accentSoft, opacity: to ? 1 : 0.35 }]}>
      <Icon name={dir === "back" ? "chevron-back" : "chevron-forward"} size={26} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.head}>
        <Arrow to={older} dir="back" />
        <View style={{ flex: 1, alignItems: "center" }}>
          <AppText variant="title" style={{ fontWeight: "900" }} accessibilityRole="header">
            {`${Number(sel.ym.slice(5))} 月課表`}
          </AppText>
          <AppText variant="caption" tone="muted">
            {sub}
          </AppText>
        </View>
        <Arrow to={newer} dir="forward" />
      </View>
      <Pressable accessibilityRole="button" accessibilityLabel={`放大${ymLabel(sel.ym)}課表`} onPress={() => setZoom(true)} style={[styles.img, { borderColor: c.border }, ratio[src] ? { aspectRatio: ratio[src] } : null]}>
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      </Pressable>
      {address ? (
        <Pressable accessibilityRole="link" accessibilityLabel={`中心地址：${address}，開啟導航`} onPress={() => Linking.openURL(`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address)}`).catch(() => undefined)} style={[styles.addr, { backgroundColor: c.accentSoft }]}>
          <Icon name="location" size={18} color={c.accentText} />
          <AppText variant="callout" style={{ flex: 1 }}>
            {address}
          </AppText>
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
            導航 ›
          </AppText>
        </Pressable>
      ) : null}
      {/* 歷年課表＝跳到「課程 › 相簿 › 中心課表」這個中心的資料夾（杜杜龍 2026-12-09）；沒給中心就不顯示。 */}
      {center ? (
        <Pressable accessibilityRole="link" accessibilityLabel="看歷年課表（到課程 › 相簿）" onPress={() => openCenterAlbum(center, "schedule")} style={styles.linkBtn}>
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
            看歷年課表 ›
          </AppText>
        </Pressable>
      ) : null}
      {zoom ? <EdmLightbox album={center ? `schedule:${albumKey(center)}` : undefined} uri={sel.url} title={`${title} ${ymLabel(sel.ym)}課表`} items={items.map((x) => ({ uri: x.url, title: `${title} ${ymLabel(x.ym)}課表` }))} index={Math.max(0, at)} onClose={() => setZoom(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  arrow: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  img: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", backgroundColor: "#fff" },
  addr: { flexDirection: "row", alignItems: "center", gap: 8, minHeight: 48, borderRadius: radius.md, paddingHorizontal: space.md, paddingVertical: 10 },
  linkBtn: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
