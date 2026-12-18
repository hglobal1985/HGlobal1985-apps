import { albumKey } from "@/lib/album-open";
import { useEffect, useMemo, useRef, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { type GestureResponderEvent, Linking, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { resolveUrl } from "@/api/client";
import { useThumb } from "@/lib/thumb";
import { useApi } from "@/state/session";
import { useTheme } from "@/theme/theme";
import { radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import { openCenterAlbum } from "./center-album-link";
import { EdmLightbox } from "./edm-viewer";
import { artBlocked, useArtGate } from "./art-gate";
import { swipeSide, touchPoint, type TouchPoint } from "./schedule-swipe";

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

/** 複製地址到剪貼簿並顯示「已複製」（杜杜龍 2026-12-11）。 */
async function copyAddress(text: string) {
  try {
    await Clipboard.setStringAsync(text);
    flashText("已複製");
  } catch {
    flashText("無法複製，請長按文字手動複製");
  }
}

/**
 * 交通資訊卡（杜杜龍 2026-12-11）：地址與停車合成一個淡綠框、細線分隔；課表卡下方與寰宇總部「交通方式」分頁共用同一個。
 * 地址／停車都沒有時回傳 null。
 */
export function TrafficBox({ address, addressUrl, parking }: { address?: string; addressUrl?: string; parking?: string }) {
  const { c } = useTheme();
  const parks = parseParking(parking);
  if (!(address || addressUrl || parks.length)) return null;
  return (
    <View style={{ gap: space.sm }}>
      {/* 只有地址列是淡綠底（杜杜龍 2026-12-11）；停車資訊沒有底色、沒有「地址」小標。 */}
      {address || addressUrl ? (
        <View style={[styles.box, { backgroundColor: c.accentSoft }]}>
          {/* 地址列特別規則（杜杜龍 2026-12-11）：點地址文字＝複製到剪貼簿並顯示「已複製」；右邊「導航 ›」才開導航。停車資訊維持整列點擊開導航。 */}
          <View style={styles.infoRow}>
            <Pressable accessibilityRole="button" accessibilityLabel={`中心地址：${address ?? ""}，點一下複製`} disabled={!address} onPress={() => void copyAddress(address ?? "")} style={styles.addrCopy}>
              <View style={[styles.dot, { backgroundColor: c.accent }]}>
                <Icon name="location" size={18} color={c.textOnAccent} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText variant="callout">{address || "導航"}</AppText>
              </View>
            </Pressable>
            <Pressable accessibilityRole="link" accessibilityLabel="開啟導航" hitSlop={8} onPress={() => Linking.openURL(addressUrl || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(address ?? "")}`).catch(() => undefined)} style={styles.navBtn}>
              <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>導航 ›</AppText>
            </Pressable>
          </View>
        </View>
      ) : null}
      {parks.length ? (
      <View style={styles.box}>
        {parks.map((p, i) => {
          const sep = i > 0 ? <View style={[styles.sep, { backgroundColor: c.border }]} /> : null;
          const dot = (
            <View style={[styles.dot, { borderWidth: 1.5, borderColor: c.accent }]}>
              {p.url ? <AppText variant="callout" style={{ color: c.accentText, fontWeight: "900" }}>P</AppText> : <Icon name="information" size={18} color={c.accentText} />}
            </View>
          );
          // 步行到中心幾分鐘（杜杜龍 2026-12-16 選第一款）：名稱下方一行綠色小字；沒填就不顯示。
          const walk = p.walk ? (
            <View style={styles.walk}>
              <Icon name="walk" size={14} color={c.accentText} />
              <AppText variant="caption" style={{ color: c.accentText, fontWeight: "700" }}>步行約 {p.walk} 分鐘到中心</AppText>
            </View>
          ) : null;
          return (
            <View key={i}>
              {sep}
              {p.url ? (
                <Pressable accessibilityRole="link" accessibilityLabel={`停車：${p.name}${p.walk ? `，步行約 ${p.walk} 分鐘` : ""}，開啟導航`} onPress={() => Linking.openURL(p.url!).catch(() => undefined)} style={styles.infoRow}>
                  {dot}
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout">{p.name}</AppText>
                    {walk}
                  </View>
                  <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>導航 ›</AppText>
                </Pressable>
              ) : (
                <View accessible accessibilityLabel={`停車資訊：${p.name}${p.walk ? `，步行約 ${p.walk} 分鐘` : ""}`} style={styles.infoRow}>
                  {dot}
                  <View style={{ flex: 1 }}>
                    <AppText variant="callout" tone="muted">{p.name}</AppText>
                    {walk}
                  </View>
                </View>
              )}
            </View>
          );
        })}
      </View>
      ) : null}
    </View>
  );
}

/**
 * 停車資訊一筆：「名稱｜網址」、只有名稱、或只有網址（自動叫「停車場 N」）。
 * 最後一段是 1～2 位數字＝步行到中心幾分鐘（杜杜龍 2026-12-16，例如「嘉豐停車場｜https://…｜5」「名稱｜｜3」），可省略。
 */
export type ParkingItem = { name: string; url: string | null; walk: number | null };
const isUrl = (x: string) => /^https?:\/\/\S+$/i.test(x);
/** 拆出最後一段的步行分鐘（1～60）；沒有就是 null。 */
export function splitWalk(line: string): { rest: string[]; walk: number | null } {
  const parts = line.split("｜");
  const last = (parts[parts.length - 1] ?? "").trim();
  if (parts.length >= 2 && /^\d{1,2}$/.test(last) && +last >= 1 && +last <= 60) return { rest: parts.slice(0, -1), walk: +last };
  return { rest: parts, walk: null };
}
export function parseParking(raw?: string | null): ParkingItem[] {
  let n = 0;
  return (raw ?? "").split("\n").map((x) => x.trim()).filter(Boolean).map((line) => {
    const { rest: parts, walk } = splitWalk(line);
    const [a, ...rest] = parts;
    const name = (a ?? "").trim();
    const url = rest.join("｜").trim();
    if (rest.length && url && isUrl(url)) return { name: name || `停車場 ${++n}`, url, walk };
    if (isUrl(name)) return { name: `停車場 ${++n}`, url: name, walk };
    return { name: rest.length ? `${name}${url ? ` ${url}` : ""}`.trim() : name, url: null, walk };
  }).filter((x) => x.name);
}

export function ScheduleCard({ items, title, address, addressUrl, parking, center }: { items: Schedules["items"]; title: string; address?: string; /** 地址的地圖網址：有就直接開它導航（杜杜龍 2026-12-11）。 */ addressUrl?: string; /** 停車資訊（杜杜龍 2026-12-11）：地址下方的獨立淡綠條，沒有就不顯示。 */ parking?: string; /** 中心原始名稱：有給才顯示「歷年課表 ›」（跳到相簿的中心課表資料夾）。 */ center?: string }) {
  const { c } = useTheme();
  const { width: winW } = useWindowDimensions();
  const thumb = useThumb();
  const [picked, setPicked] = useState<string | null>(null);
  const [zoom, setZoom] = useState(false);
  const swipe = useRef<{ start: TouchPoint | null; swipedAt: number }>({ start: null, swipedAt: 0 });
  const gate = useArtGate(); // 非寰宇限制：不能放大的原因（null＝可以）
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
  // 2026-12-16 杜杜龍：課表圖放最上面，月份與左右箭頭移到課表圖下方；再下面淡綠地址條（點了開導航）、停車資訊條，最下面「看歷年課表 ›」。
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
  // 課表縮圖左右滑動換月份（杜杜龍 2026-12-17）：方向和下面的箭頭一致——往右滑＝左箭頭（較新）、往左滑＝右箭頭（更早）；
  // 橫向滑超過 40 點、而且明顯比直向多才算（上下捲動頁面不會誤換）；滑完那一下不算「點一下放大」。
  // 2026-12-18 杜杜龍回報「不小心點到課表圖就變成上一個月」：手機網頁版的觸控事件沒有 pageX，原本算出來不是數字、每點一下都被當成往左滑。
  // 現在手指位置一律用 touchPoint() 讀（App 版、網頁版都讀得到），讀不到就當成「不是滑動」；只有真的左右滑才換月份，點一下＝全螢幕放大（EdmLightbox）。
  const onSwipeStart = (e: GestureResponderEvent) => {
    swipe.current.start = touchPoint(e.nativeEvent);
  };
  const onSwipeEnd = (e: GestureResponderEvent) => {
    const side = swipeSide(swipe.current.start, touchPoint(e.nativeEvent));
    swipe.current.start = null;
    if (!side) return;
    swipe.current.swipedAt = Date.now();
    const to = side === "right" ? newer : older;
    if (to) setPicked(to.ym);
  };
  const tapImg = () => {
    // 剛滑完換月份的那一下（半秒內）不算「點一下放大」。
    if (Date.now() - swipe.current.swipedAt < 500) return;
    if (!artBlocked(gate)) setZoom(true);
  };
  return (
    <View style={[styles.card, { backgroundColor: c.surface, borderColor: c.border }]}>
      <Pressable accessibilityRole="button" accessibilityLabel={gate ? `${ymLabel(sel.ym)}課表（${gate}）` : `點一下全螢幕放大${ymLabel(sel.ym)}課表，左右滑動換月份`} onTouchStart={onSwipeStart} onTouchEnd={onSwipeEnd} onPress={tapImg} style={[styles.img, { borderColor: c.border }, ratio[src] ? { aspectRatio: ratio[src] } : null]}>
        <Image source={{ uri: src }} style={StyleSheet.absoluteFill} resizeMode="contain" />
      </Pressable>
      {/* 非寰宇限制：不能放大時，圖下方直接寫原因（杜杜龍 2026-12-16）。 */}
      {gate ? (
        <AppText variant="caption" tone="danger" style={{ textAlign: "center", fontWeight: "800", marginTop: space.xs }}>
          {gate}
        </AppText>
      ) : null}
      {/* 月份標題與左右切換整塊放在課表圖下方（杜杜龍 2026-12-16）。 */}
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
      {/* 交通資訊卡（杜杜龍 2026-12-11 選方案 4）：地址與停車合成一個淡綠框、細線分隔。
          停車每筆＝「名稱｜網址」（有網址右邊「導航 ›」可點）、只有名稱（純文字提醒，i 圖示）、或只有網址（自動叫「停車場 N」）。 */}
      <TrafficBox address={address} addressUrl={addressUrl} parking={parking} />
      {/* 歷年課表＝跳到「課程 › 相簿 › 中心課表」這個中心的資料夾（杜杜龍 2026-12-09）；沒給中心就不顯示。 */}
      {center ? (
        <Pressable accessibilityRole="link" accessibilityLabel="看歷年課表（到課程 › 相簿）" onPress={() => openCenterAlbum(center, "schedule")} style={styles.linkBtn}>
          <AppText variant="callout" style={{ color: c.accentText, fontWeight: "800" }}>
            看歷年課表 ›
          </AppText>
        </Pressable>
      ) : null}
      {zoom && !gate ? <EdmLightbox album={center ? `schedule:${albumKey(center)}` : undefined} uri={sel.url} title={`${title} ${ymLabel(sel.ym)}課表`} items={items.map((x) => ({ uri: x.url, title: `${title} ${ymLabel(x.ym)}課表` }))} index={Math.max(0, at)} onClose={() => setZoom(false)} /> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: 1, borderRadius: radius.lg, padding: space.md, gap: space.md },
  head: { flexDirection: "row", alignItems: "center", gap: space.sm },
  arrow: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center" },
  img: { width: "100%", aspectRatio: 16 / 9, borderRadius: radius.sm, borderWidth: StyleSheet.hairlineWidth, overflow: "hidden", backgroundColor: "#fff" },
  box: { borderRadius: radius.md, overflow: "hidden" },
  addrCopy: { flex: 1, flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44 },
  navBtn: { minHeight: 44, justifyContent: "center", paddingLeft: 8 },
  infoRow: { flexDirection: "row", alignItems: "center", gap: 10, minHeight: 56, paddingHorizontal: space.md, paddingVertical: 8 },
  walk: { flexDirection: "row", alignItems: "center", gap: 4, marginTop: 2 },
  dot: { width: 34, height: 34, borderRadius: 17, alignItems: "center", justifyContent: "center" },
  sep: { height: StyleSheet.hairlineWidth * 2, marginHorizontal: space.md },
  linkBtn: { minHeight: 44, alignItems: "center", justifyContent: "center" },
});
