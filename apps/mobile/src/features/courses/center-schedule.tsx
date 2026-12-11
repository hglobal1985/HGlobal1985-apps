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

export function ScheduleCard({ items, title, address, parking, center }: { items: Schedules["items"]; title: string; address?: string; /** 停車資訊（杜杜龍 2026-12-11）：地址下方的獨立淡綠條，沒有就不顯示。 */ parking?: string; /** 中心原始名稱：有給才顯示「歷年課表 ›」（跳到相簿的中心課表資料夾）。 */ center?: string }) {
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
  // 方案 A（杜杜龍 2026-12-11 從五款挑選）：中間大字月份、左右箭頭換月份；
  // 2026-12-11 杜杜龍再調整：左右互換——左＝下一個月（較新）、右＝上一個月（更早）（items 由新到舊）；點中間月份標題回到本月（預設那一張）。
  // 下面課表圖（依原比例、寬度撐滿），再下面淡綠地址條（點了開導航）、停車資訊條，最下面「看歷年課表 ›」。
  const at = items.findIndex((x) => x.ym === sel.ym);
  const older = items[at + 1];
  const newer = items[at - 1];
  const yr = Number(sel.ym.slice(0, 4));
  const sub = sel.ym === now ? `${yr} 年・本月` : `${yr} 年`;
  const Arrow = ({ to, dir, kind }: { to?: { ym: string }; dir: "back" | "forward"; kind: "older" | "newer" }) => (
    <Pressable accessibilityRole="button" accessibilityLabel={to ? `${kind === "older" ? "上一個" : "下一個"}月：${ymLabel(to.ym)}` : kind === "older" ? "沒有更早的課表" : "沒有更新的課表"} accessibilityState={{ disabled: !to }} disabled={!to} onPress={() => to && setPicked(to.ym)} hitSlop={6} style={[styles.arrow, { backgroundColor: c.accentSoft, opacity: to ? 1 : 0.35 }]}>
      <Icon name={dir === "back" ? "chevron-back" : "chevron-forward"} size={26} color={c.accentText} />
    </Pressable>
  );
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <View style={styles.head}>
        <Arrow to={newer} dir="back" kind="newer" />
        <Pressable accessibilityRole="button" accessibilityLabel={sel.ym === def ? `${ymLabel(sel.ym)}課表` : `${ymLabel(sel.ym)}課表，點一下回到本月`} disabled={sel.ym === def} onPress={() => setPicked(null)} style={{ flex: 1, alignItems: "center", minHeight: 48, justifyContent: "center" }}>
          <AppText variant="title" style={{ fontWeight: "900" }} accessibilityRole="header">
            {`${Number(sel.ym.slice(5))} 月課表`}
          </AppText>
          <AppText variant="caption" tone="muted">
            {sub}
          </AppText>
        </Pressable>
        <Arrow to={older} dir="forward" kind="older" />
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
      {/* 停車資訊可以多筆（杜杜龍 2026-12-11）：每筆一條；是網址的那筆可以點（開連結），其他只顯示文字。 */}
      {(parking ?? "").split("\n").map((x) => x.trim()).filter(Boolean).map((p, i) => {
        const url = /^https?:\/\/\S+$/i.test(p);
        const body = (
          <>
            <Icon name={url ? "link" : "car"} size={18} color={c.accentText} />
            <AppText variant="callout" numberOfLines={url ? 1 : undefined} style={[{ flex: 1 }, url ? { color: c.accentText, textDecorationLine: "underline" } : null]}>
              {url ? p.replace(/^https?:\/\//i, "") : p}
            </AppText>
            {url ? (
              <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
                開啟 ›
              </AppText>
            ) : null}
          </>
        );
        return url ? (
          <Pressable key={i} accessibilityRole="link" accessibilityLabel={`停車資訊連結：${p}`} onPress={() => Linking.openURL(p).catch(() => undefined)} style={[styles.addr, { backgroundColor: c.accentSoft }]}>
            {body}
          </Pressable>
        ) : (
          <View key={i} accessible accessibilityLabel={`停車資訊：${p}`} style={[styles.addr, { backgroundColor: c.accentSoft }]}>
            {body}
          </View>
        );
      })}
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
