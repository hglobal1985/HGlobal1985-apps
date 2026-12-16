import Ionicons from "@expo/vector-icons/Ionicons";
import { ThumbDate } from "@/ui/thumb-duration";
import { useEffect, useRef, useState, type ReactNode } from "react";
import { Platform, type GestureResponderEvent, Pressable, ScrollView, StyleSheet, useWindowDimensions, View, type ScrollViewInstance } from "react-native";
import { SafeImage as Image } from "@/ui/safe-image";
import { useInsets } from "@/lib/inline-page";
import { resolveUrl } from "@/api/client";
import { downloadImages, shareImages } from "@/lib/share";
import { trackUsage } from "@/lib/usage";
import { useThumb } from "@/lib/thumb";
import { space } from "@/theme/tokens";
import { AppText, ShareIcon } from "@/ui";
import { flashText } from "@/ui/flash-notice";
import type { LightboxItem } from "./lightbox";
import { useAlbumInk } from "./album-ink";

const UI_ONLY = { uiOnly: true } as object;
const UI_ONLY_TEXT = { dataSet: { uiOnly: "" } } as object;
/** 兩指縮放後的欄數（這次開啟網站期間記住，換資料夾不重來；杜杜龍 2026-12-09）。0＝用預設。小縮圖抓小尺寸的圖，一次顯示很多張也不會太慢。 */
let colsMemory = 0;
/** 照片寬高比（寬÷高）快取：一列一張時依原始比例排版用，這次開啟網站期間記住，回到資料夾不會再跳動一次。 */
const ratioMemory = new Map<string, number>();
/** 從圖片載入事件取原始寬高比：App 版在 nativeEvent.source，網頁版在 nativeEvent.target（img 元素）。 */
const ratioOfLoad = (e: unknown): number => {
  const n = (e as { nativeEvent?: { source?: { width?: number; height?: number }; target?: { naturalWidth?: number; naturalHeight?: number } } })?.nativeEvent;
  const sw = n?.source?.width ?? n?.target?.naturalWidth ?? 0;
  const sh = n?.source?.height ?? n?.target?.naturalHeight ?? 0;
  return sw > 0 && sh > 0 ? sw / sh : 0;
};
const NO_SELECT = Platform.OS === "web" ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as object) : null;

/**
 * 全螢幕看圖的「檢視全部」（杜杜龍 2026-11-25）：一格一張縮圖。
 * 點一下＝回到單張看那一張；長按一張＝進入複選（之後點一下就是勾選／取消），可全選、下載、分享給其他 App。
 */
/**
 * 相簿頁左右留白（杜杜龍 2026-12-15「上下拉的捲軸位置不同，請統一模組化」）：相簿裡每一種畫面的捲動區一律撐滿到畫面右緣，
 * 留白放在捲動區「裡面」，捲軸才會都貼在最右邊、位置一致。新增相簿畫面時用這個值，不要在捲動區外面再包一層有左右留白的 View。
 */
export const ALBUM_PAD_X = 16;

export function LightboxGrid({ list, current, onPick, onClose, heading, extra, actions, embedded = false, noHeading = false, parent, onMove, padX = 0 }: { /** 不顯示資料夾名稱那一列（相簿頁：名稱在上方工具列、排序鈕在搜尋列右邊，杜杜龍 2026-12-16）；複選時照樣出現複選工具列。 */ noHeading?: boolean; /** 嵌在相簿裡時左右留白（放在捲動區裡面，捲軸貼最右邊；見 ALBUM_PAD_X）。 */ padX?: number; /** 標題上方的小字（區塊相簿的子資料夾：上層區塊名稱）。 */ parent?: string; /** 複選時多一顆「移到資料夾」鈕（有管理權限的區塊相簿用）；回傳選取的照片編號。 */ onMove?: (ids: string[]) => void; /** 標題列右邊的圖示按鈕（例如排序）。 */ actions?: ReactNode; /** 嵌在相簿資料夾檢視裡（不蓋滿畫面、不自帶黑底）：左邊是返回鈕（杜杜龍 2026-11-25）。 */ embedded?: boolean; list: LightboxItem[]; current: number; onPick: (i: number) => void; onClose: () => void; /** 相簿資料夾名稱（從「相簿」進來時顯示在標籤上）。 */ heading?: string; /** 格子上方的額外內容（例如有權限者的「上傳照片」按鈕）。 */ extra?: ReactNode }) {
  const thumb = useThumb();
  const ink = useAlbumInk(); // 相簿頁跟著全站配色（album-ink.tsx）
  const win = useWindowDimensions();
  const insets = useInsets();
  const [sel, setSel] = useState<Set<number> | null>(null); // null＝一般模式；Set＝複選模式
  const [busy, setBusy] = useState(false);
  const gap = 4;
  const [boxW, setBoxW] = useState(0); // 嵌在相簿裡時，格子寬度看容器寬度（側邊欄會讓它變窄）
  const areaW = embedded && boxW ? boxW - padX * 2 : win.width - insets.left - insets.right;
  // 預設欄數＝最多（最小的縮圖）；兩指張開＝縮圖變大、欄數變少，最大到一列一張（杜杜龍 2026-12-09）；兩指捏合＝變回小縮圖。
  // 欄數範圍（杜杜龍 2026-12-09 交給開發者決定）：預設＝原本的大小（約 140 點一格，至少 3 欄）；
  // 兩指捏合可以一直縮小到「每格約 30 點」為止（再小就看不出內容），但手機直式至少一排 10 張；螢幕越寬（橫式、平板、電腦）就排得越多越小。
  // 兩指張開最大到一列一張。
  const defCols = Math.max(3, Math.floor(areaW / 140));
  const maxCols = Math.max(10, defCols, Math.floor((areaW - gap) / (30 + gap)));
  const [pickCols, setPickCols] = useState(colsMemory);
  const cols = pickCols ? Math.min(maxCols, Math.max(1, pickCols)) : defCols;
  const pinch = useRef<{ dist: number; cols: number } | null>(null);
  const pinchedAt = useRef(0); // 剛用兩指縮放過：這次放開不算點一下／長按
  const touchDist = (e: GestureResponderEvent) => {
    const t = e.nativeEvent.touches;
    if (!t || t.length < 2) return 0;
    return Math.hypot(t[0]!.pageX - t[1]!.pageX, t[0]!.pageY - t[1]!.pageY) || 1;
  };
  const pinchProps = {
    onTouchStart: (e: GestureResponderEvent) => {
      const d = touchDist(e);
      pinch.current = d ? { dist: d, cols } : null;
      if (d) pinchedAt.current = Date.now();
    },
    onTouchMove: (e: GestureResponderEvent) => {
      const d = touchDist(e);
      if (!d) return;
      pinchedAt.current = Date.now();
      if (!pinch.current) pinch.current = { dist: d, cols };
      const next = Math.min(maxCols, Math.max(1, Math.round(pinch.current.cols / (d / pinch.current.dist))));
      if (next !== cols) {
        colsMemory = next === defCols ? 0 : next;
        setPickCols(colsMemory);
      }
    },
    onTouchEnd: () => {
      pinch.current = null;
    },
  };
  const cell = Math.floor((areaW - gap * (cols + 1)) / cols);
  // 放到最大＝一列一張（杜杜龍 2026-12-09）：不再是固定的正方形格子，每張照片依自己的原始比例決定高度，上下照片緊接著排（只留格子間距）。
  // 手機（窄畫面）：寬度撐滿、高度跟著比例；平板、電腦（寬 600 以上）：一張照片要完整放進目前看得到的範圍，不跨頁（寬、高都不超過可視區，置中）。
  const single = cols === 1;
  const fitView = single && areaW >= 600;
  const [viewH, setViewH] = useState(0);
  const [extraH, setExtraH] = useState(0);
  const [scrollW, setScrollW] = useState(0);
  const [ratios, setRatios] = useState<Record<string, number>>({});
  const ratioOf = (it: LightboxItem) => ratios[it.uri] ?? ratioMemory.get(it.uri) ?? 1; // 還沒載入的先當正方形，載入後馬上換成真正比例
  const boxOf = (it: LightboxItem) => {
    const r = ratioOf(it);
    if (!fitView) return { w: cell, h: Math.round(cell / r) };
    const maxH = Math.max(120, Math.min(viewH || win.height, win.height) - gap * 2);
    const w = Math.min(cell, Math.round(maxH * r));
    return { w, h: Math.round(w / r) };
  };
  // 每張照片載入時都記下比例（小格子時也記，只存起來不重畫）：放大到一列一張時，網址沒變的圖片不會再載入一次，要靠先記好的比例。
  const keepRatio = (it: LightboxItem, r: number) => {
    if (!r || Math.abs((ratioMemory.get(it.uri) ?? 0) - r) < 0.001) return;
    ratioMemory.set(it.uri, r);
    if (single) setRatios((m) => ({ ...m, [it.uri]: r }));
  };
  // 網頁版的載入事件在圖片解碼後已拿不到尺寸（target 變成空的），改用 Image.getSize 讀（圖片已在瀏覽器快取，不會多花流量）。
  const onLoaded = (it: LightboxItem, src: string, e: unknown) => {
    const r = ratioOfLoad(e);
    if (r) keepRatio(it, r);
    else if (!ratioMemory.has(it.uri)) Image.getSize(src, (w, h) => keepRatio(it, w > 0 && h > 0 ? w / h : 0), () => undefined);
  };
  // 從單張看圖按 ✕ 回到縮圖清單：自動捲到剛剛那張照片的位置，不跳回最上面（杜杜龍 2026-11-25）。
  const scroller = useRef<ScrollViewInstance | null>(null);
  const focused = useRef(false);
  useEffect(() => {
    if (focused.current || current < 0 || !list.length || cell <= 0 || (embedded && !boxW) || (extra && !sel && !extraH)) return;
    focused.current = true;
    // 一列一張時每張高度不同：把前面每張的高度加起來。
    const y = single ? list.slice(0, current).reduce((t, it) => t + boxOf(it).h + gap, 0) : Math.max(0, Math.floor(current / cols) * (cell + gap) - Math.round(cell * 0.6));
    const t = setTimeout(() => scroller.current?.scrollTo({ y: y + (extra && !sel ? extraH : 0), animated: false }), 30);
    return () => clearTimeout(t);
  }, [current, list.length, cols, cell, boxW, extraH]); // eslint-disable-line react-hooks/exhaustive-deps
  const picked = sel ? [...sel].sort((a, b) => a - b) : [];
  const toggle = (i: number) =>
    setSel((s) => {
      const n = new Set(s ?? []);
      if (n.has(i)) n.delete(i);
      else n.add(i);
      return n;
    });
  const urls = () => picked.map((i) => list[i]!.uri);
  const name = list[0]?.title || "照片";
  const run = async (fn: () => Promise<unknown>, fail: string) => {
    if (!picked.length || busy) return;
    setBusy(true);
    try {
      const r = await fn();
      if (r === "copied") flashText("已複製連結");
    } catch {
      flashText(fail);
    } finally {
      setBusy(false);
    }
  };
  const btn = (label: string, onPress: () => void, icon: React.ReactNode, disabled?: boolean) => (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} disabled={disabled} style={[styles.tool, { backgroundColor: ink.soft,  opacity: disabled ? 0.45 : 1 }]}>
      {icon}
    </Pressable>
  );
  return (
    <View style={embedded ? { flex: 1, minHeight: 0 } : [StyleSheet.absoluteFill, { backgroundColor: ink.bg }]} pointerEvents="auto" onLayout={embedded ? (e) => setBoxW(Math.floor(e.nativeEvent.layout.width)) : undefined}>
      {noHeading && embedded && !sel ? null : (
      <View style={{ paddingTop: embedded ? 8 : insets.top + 16, paddingHorizontal: embedded ? padX : 16, paddingBottom: 8, flexDirection: "row", alignItems: "center", gap: space.xs }}>
        {/* 資料夾名稱（杜杜龍 2026-11-25）：沒有張數統計、太長自動變兩行；右邊的排序按鈕固定顯示，不會被名稱擠掉。 */}
        <View style={[styles.label, { backgroundColor: ink.soft }, embedded && heading && !sel ? { flex: 1, minWidth: 0, maxWidth: undefined } : null]}>
          {parent && !sel ? <AppText {...UI_ONLY_TEXT} numberOfLines={1} style={{ color: ink.muted, fontSize: 12 }}>{parent}</AppText> : null}
          <AppText variant="callout" {...UI_ONLY_TEXT} numberOfLines={embedded && heading && !sel ? 2 : 1} style={{ color: ink.text, fontWeight: ink.themed ? ink.headWeight : "800" }}>
            {sel ? `已選 ${picked.length} 張` : heading ? heading : `全部 ${list.length} 張・長按可複選`}
          </AppText>
        </View>
        {embedded && heading && !sel ? null : <View style={{ flex: 1 }} />}
        {sel ? (
          <>
            {btn(picked.length === list.length ? "取消全選" : "全選", () => setSel(picked.length === list.length ? new Set() : new Set(list.map((_, i) => i))), <Ionicons name={picked.length === list.length ? "checkmark-done-circle" : "checkmark-done-outline"} size={26} color={ink.icon} {...UI_ONLY} />)}
            {onMove ? btn("移到資料夾", () => onMove(picked.map((i) => list[i]!.id ?? "").filter(Boolean)), <Ionicons name="folder-open-outline" size={24} color={ink.icon} {...UI_ONLY} />, !picked.length) : null}
            {btn("下載", () => (trackUsage("album_download", "複選"), void run(() => downloadImages(urls(), name), "下載失敗，請稍後再試")), <Ionicons name="download-outline" size={24} color={ink.icon} {...UI_ONLY} />, !picked.length || busy)}
            {btn("分享", () => (trackUsage("album_share", "複選"), void run(() => shareImages(name, urls()), "分享失敗，請稍後再試")), <ShareIcon size={24} color={ink.icon} uiOnly />, !picked.length || busy)}
            {btn("取消複選", () => setSel(null), <Ionicons name="close" size={26} color={ink.icon} {...UI_ONLY} />)}
          </>
        ) : embedded ? (
          actions ? <View style={{ flexShrink: 0 }}>{actions}</View> : null
        ) : (
          btn("回到單張檢視", onClose, <Ionicons name="close" size={26} color={ink.icon} {...UI_ONLY} />)
        )}
      </View>
      )}
      <ScrollView ref={scroller} {...pinchProps} onLayout={(e) => (setViewH(Math.floor(e.nativeEvent.layout.height)), setScrollW(Math.floor(e.nativeEvent.layout.width)))} style={Platform.OS === "web" ? ({ touchAction: "pan-y" } as object) : undefined} contentContainerStyle={{ padding: gap, paddingLeft: embedded ? gap + padX : gap + insets.left, paddingRight: embedded ? gap + padX : gap, paddingBottom: insets.bottom + 24, flexDirection: "row", flexWrap: "wrap", gap }}>
        {/* 格子上方的額外內容（子相簿、提示…）放在捲動區裡面一起捲（杜杜龍 2026-12-15 回報「Line儲存櫃」資料夾很多時整頁卡住拉不動）。
            內嵌時寬度要和捲動區一樣寬、抵掉格子的左右留白，否則一列兩張會被擠成一列一張（杜杜龍 2026-12-15 回報）。 */}
        {/* 嵌在相簿裡時，上方內容（例如 Line儲存櫃的會員資料夾）要和相簿首頁一樣寬：電腦網頁版用「內容寬＋左右間距」，不用整個捲動區寬（含捲軸，會超出右邊被裁掉、卡片比首頁大，杜杜龍 2026-12-15）。 */}
        {extra && !sel ? <View onLayout={(e) => setExtraH(Math.ceil(e.nativeEvent.layout.height) + gap)} style={{ width: embedded ? (Platform.OS === "web" ? (`calc(100% + ${gap * 2}px)` as unknown as number) : scrollW ? scrollW - padX * 2 : "100%") : "100%", marginLeft: embedded ? -gap : 0, paddingHorizontal: embedded ? 0 : 16 - gap, paddingBottom: 8 - gap > 0 ? 8 - gap : 0 }}>{extra}</View> : null}
        {list.map((it, i) => {
          const on = !!sel?.has(i);
          const box = single ? boxOf(it) : { w: cell, h: cell };
          const src = thumb(resolveUrl(it.uri), cell < 100 ? cell : Math.max(320, cell));
          const tile = (
            <Pressable
              key={`${it.id ?? it.uri}-${i}`}
              accessibilityRole="button"
              accessibilityState={{ selected: on }}
              accessibilityLabel={`第 ${i + 1} 張${on ? "，已選取" : ""}`}
              onPress={() => (Date.now() - pinchedAt.current < 600 ? undefined : sel ? toggle(i) : onPick(i))}
              onLongPress={() => (Date.now() - pinchedAt.current < 600 || pinch.current ? undefined : sel ? toggle(i) : setSel(new Set([i])))}
              delayLongPress={350}
              style={[{ width: box.w, height: box.h, backgroundColor: ink.tile2, overflow: "hidden" }, NO_SELECT]}
            >
              <Image source={{ uri: src }} onLoad={(e) => onLoaded(it, src, e)} style={{ width: "100%", height: "100%", opacity: on ? 0.55 : 1 }} resizeMode={single ? "contain" : "cover"} accessibilityIgnoresInvertColors />
              {/* 日期（杜杜龍 2026-12-16）：左下角純文字 2026/12/12，和縮圖上的影片分鐘數同一個模組；一列一張的大圖用大字。 */}
              {it.date ? <ThumbDate date={it.date} big={single} /> : null}
              {i === current && !sel ? <View style={[StyleSheet.absoluteFill, { borderWidth: 3, borderColor: ink.themed ? ink.icon : "#fff" }]} pointerEvents="none" /> : null}
              {sel ? (
                <View style={[styles.mark, on && { backgroundColor: "#2e7d32", borderColor: "#2e7d32" }]} pointerEvents="none">
                  {on ? <Ionicons name="checkmark" size={18} color="#fff" {...UI_ONLY} /> : null}
                </View>
              ) : null}
            </Pressable>
          );
          // 一列一張：外面包一層整列寬度，照片比畫面窄時（平板、電腦的直式照片）置中，也不會和下一張擠在同一列。
          return single ? (
            <View key={`${it.id ?? it.uri}-${i}`} style={{ width: cell, alignItems: "center" }}>
              {tile}
            </View>
          ) : (
            tile
          );
        })}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  tool: { width: 50, height: 50, borderRadius: 25, backgroundColor: "rgba(255,255,255,0.18)", alignItems: "center", justifyContent: "center" },
  // 高度至少和右邊圓形按鈕（50）一樣（杜杜龍 2026-12-09：排序圓鈕要和左邊膠囊同高才美觀）。
  label: { minHeight: 50, justifyContent: "center", paddingHorizontal: 16, paddingVertical: 6, borderRadius: 25, backgroundColor: "rgba(255,255,255,0.18)", maxWidth: 240 },
  mark: { position: "absolute", right: 6, top: 6, width: 26, height: 26, borderRadius: 13, borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" },
});
