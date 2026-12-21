import Ionicons from "@expo/vector-icons/Ionicons";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { type GestureResponderEvent, Platform, Pressable, StyleSheet, useWindowDimensions, View } from "react-native";
import { lockerYoutubeId, resolveUrl, youtubeThumbUrl, LOCKER_KIND_LABEL, type LockerItem } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { radius } from "@/theme/tokens";
import { AppText, Icon, type IconName } from "@/ui";
import { SafeImage as Image } from "@/ui/safe-image";
import { thumbDateOf } from "@/ui/thumb-duration";
import { THUMB_TEXT_FX } from "@/ui/thumb-fx";
import { levelIcon } from "./locker-sheets";
import { durationText } from "./locker-util";

/**
 * Line儲存櫃的縮圖格（杜杜龍 2026-12-17 獨立成模組）：
 * - **兩指縮放**（電腦：按住 Ctrl 滾滾輪／觸控板兩指開合）：一共六級。放到最大＝一欄一張，而且一張完整放進一個畫面（不用上下捲就看得到整張）；
 *   預設＝手機 3 欄；再縮小依序是「週」「月」「年」三級，畫面上會出現分組標題（哪一週、哪個月、哪一年）。
 * - **每次進來都回到預設大小**（不記住上次縮放）。
 * - 縮放要順：手指開合時整塊跟著手指放大縮小（transform），跨過門檻就換一級，格子的寬高用動畫過去；換級時手指下那一張留在原位（不會跳走）。
 * - 每格：左上＝「誰看得到」圖示（只有能管理的人看得到）；右上＝影片長度＋播放三角形（和長度一樣大、靠右）；左下＝日期。格子太小時不顯示這些字。
 * - 點一格＝開「⋯」選單（選單第一顆才是播放／看大圖）。
 * - **長按一格＝進入多選編輯**（杜杜龍 2026-12-18；只有能管理的人）：之後點一下就是勾選／取消，右下角出現勾選圈；
 *   被「剪下」的檔案變淡。勾選了哪些、上方的操作列都在 `locker-body.tsx`／`locker-select-bar.tsx`，這裡只負責畫與回報。
 */
type Group = "none" | "week" | "month" | "year";
type Level = { cols: number; group: Group };
/** 六級：一欄 → 兩欄 → 預設 → 週 → 月 → 年（base＝這個螢幕寬度的預設欄數）。 */
const levelsOf = (base: number): Level[] => [
  { cols: 1, group: "none" },
  { cols: Math.max(2, Math.round(base * 0.67)), group: "none" },
  { cols: base, group: "none" },
  { cols: Math.round(base * 1.34), group: "week" },
  { cols: base * 2, group: "month" },
  { cols: base * 3, group: "year" },
];
const DEFAULT_LEVEL = 2;
const GAP = 4;
/** 格子小於這個寬度就不顯示長度、日期（放不下）；權限圖示與播放三角形每一級都顯示。 */
const INFO_MIN = 84;
const LEVEL_ICON_MIN = 11;
const LEVEL_ICON_MAX = 22; // 杜杜龍 2026-12-21 再縮小（原 30、0.3 倍），雲頻道與檔案下載共用這一份
const pad = (n: number) => String(n).padStart(2, "0");

function groupOf(date: string | null | undefined, g: Group): { key: string; label: string } {
  const d = date ? new Date(date) : null;
  if (!d || Number.isNaN(d.getTime())) return { key: "?", label: "沒有日期" };
  const y = d.getFullYear();
  if (g === "year") return { key: `${y}`, label: `${y} 年` };
  if (g === "month") return { key: `${y}-${d.getMonth()}`, label: `${y} 年 ${d.getMonth() + 1} 月` };
  // 週：星期一到星期日
  const mon = new Date(y, d.getMonth(), d.getDate() - ((d.getDay() + 6) % 7));
  const sun = new Date(mon.getFullYear(), mon.getMonth(), mon.getDate() + 6);
  return { key: `${mon.getFullYear()}-${mon.getMonth()}-${mon.getDate()}`, label: `${mon.getFullYear()}/${pad(mon.getMonth() + 1)}/${pad(mon.getDate())} ～ ${pad(sun.getMonth() + 1)}/${pad(sun.getDate())}` };
}

const dist = (e: GestureResponderEvent) => {
  const t = e.nativeEvent.touches;
  return t.length >= 2 ? Math.hypot(t[0]!.pageX - t[1]!.pageX, t[0]!.pageY - t[1]!.pageY) : 0;
};
const WEB = Platform.OS === "web";
const SMOOTH = WEB ? ({ transitionProperty: "width, height", transitionDuration: "180ms", transitionTimingFunction: "ease-out" } as object) : null;
/** 操作要絲滑（杜杜龍 2026-12-19）：畫面外的格子瀏覽器先不畫（幾千格也不卡），捲到才畫；格子有固定寬高，所以捲軸長度不會跳。 */
const LAZY = WEB ? ({ contentVisibility: "auto" } as object) : null;
/** 可以長按的格子：手機瀏覽器長按不要選到字、不要跳出「儲存圖片」選單（和相簿複選同一招）。 */
const NO_SELECT = WEB ? ({ userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as object) : null;
/** 長按多久算長按（毫秒；和相簿複選一樣）。 */
const LONG_PRESS_MS = 350;

export function LockerGrid({ items, width, baseCols, canEdit, dateBy, onPick, onLongPick, picked, cut, badgeOf, levelIconOf, iconOf, showName, footerOf }: { /** 縮圖正下方連成一張卡的綠色來源條（檔案下載頁，杜杜龍 2026-12-21；用共用的 SourceBar）。 */ footerOf?: (it: LockerItem) => React.ReactNode; /** 右上角的檔案類型小標（PDF、KEY…；檔案總管用，杜杜龍 2026-12-19）。沒給＝不顯示。 */ badgeOf?: (it: LockerItem) => string | null; /** 左上角「誰看得到」圖示改用別的對照（檔案總管的五種分類）。 */ levelIconOf?: (it: LockerItem) => React.ComponentProps<typeof Ionicons>["name"]; /** 沒有縮圖時中間的圖示（沒給＝影片／圖片兩種）。 */ iconOf?: (it: LockerItem) => IconName; /** 沒有縮圖的格子在圖示下面顯示檔名（文件、簡報認得出是哪一個）。 */ showName?: boolean; /** 長按一格（沒給＝不能長按）。 */ onLongPick?: (it: LockerItem) => void; /** 多選編輯中勾了哪些（null／沒給＝一般模式）。 */ picked?: ReadonlySet<string> | null; /** 被「剪下」、等著貼到別的資料夾的檔案（變淡）。 */ cut?: ReadonlySet<string> | null; items: LockerItem[]; /** 可用寬度。 */ width: number; /** 這個螢幕寬度的預設欄數。 */ baseCols: number; canEdit: boolean; /** 分組用哪個日期（跟著排序；縮圖上不再顯示日期，杜杜龍 2026-12-21）。 */ dateBy: "up" | "file"; onPick: (it: LockerItem) => void }) {
  const { c } = useTheme();
  const win = useWindowDimensions();
  const levels = levelsOf(baseCols);
  const [lv, setLv] = useState(DEFAULT_LEVEL); // 每次進來都是預設（不記住）
  const lvRef = useRef(lv);
  lvRef.current = lv;
  const { cols, group } = levels[lv]!;
  const tile = Math.floor((width - GAP * (cols - 1)) / cols);
  // 一欄一張：一張最多佔一個畫面的高度（扣掉上方工具列、分類標籤、底部選單），完整顯示不裁切。
  const maxH = Math.max(220, Math.round(win.height - 250));
  const dateOf = (it: LockerItem) => (dateBy === "file" ? thumbDateOf(it) : it.createdAt);

  const grid = useRef<View>(null);
  const node = () => (WEB ? (grid.current as unknown as HTMLElement | null) : null);
  const pinch = useRef<{ dist: number } | null>(null);
  const pinchedAt = useRef(0);
  /** 換級前記下「手指下那一張」在畫面上的位置，換級後捲回同一個位置。 */
  const anchor = useRef<{ id: string; top: number } | null>(null);
  const remember = (x: number, y: number) => {
    if (!WEB) return;
    const el = (document.elementFromPoint(x, y) as HTMLElement | null)?.closest<HTMLElement>("[data-lk]");
    anchor.current = el ? { id: el.dataset.lk!, top: el.getBoundingClientRect().top } : null;
  };
  const step = (d: -1 | 1, x: number, y: number): boolean => {
    const next = Math.min(levels.length - 1, Math.max(0, lvRef.current + d));
    if (next === lvRef.current) return false;
    remember(x, y);
    lvRef.current = next;
    setLv(next);
    return true;
  };
  useLayoutEffect(() => {
    const a = anchor.current;
    anchor.current = null;
    const root = node();
    if (!a || !root) return;
    const el = root.querySelector<HTMLElement>(`[data-lk="${a.id}"]`);
    if (!el) return;
    let sc: HTMLElement | null = root.parentElement;
    while (sc && !(/(auto|scroll)/.test(getComputedStyle(sc).overflowY) && sc.scrollHeight > sc.clientHeight)) sc = sc.parentElement;
    const delta = el.getBoundingClientRect().top - a.top;
    if (sc) sc.scrollTop += delta;
    else window.scrollBy(0, delta);
  }, [lv]); // eslint-disable-line react-hooks/exhaustive-deps
  const setScale = (s: number, smooth = false) => {
    const el = node();
    if (!el) return;
    el.style.transition = smooth ? "transform 160ms ease-out" : "none";
    el.style.transform = s === 1 ? "" : `scale(${s})`;
  };
  const touch = {
    onTouchStart: (e: GestureResponderEvent) => {
      const d = dist(e);
      pinch.current = d ? { dist: d } : null;
      if (d) pinchedAt.current = Date.now();
    },
    onTouchMove: (e: GestureResponderEvent) => {
      const d = dist(e);
      if (!d) return;
      pinchedAt.current = Date.now();
      if (!pinch.current) pinch.current = { dist: d };
      const s = d / pinch.current.dist;
      const t = e.nativeEvent.touches;
      const cx = (t[0]!.pageX + t[1]!.pageX) / 2 - (WEB ? window.scrollX : 0);
      const cy = (t[0]!.pageY + t[1]!.pageY) / 2 - (WEB ? window.scrollY : 0);
      // 手指張開超過 1.3 倍＝放大一級；捏到 0.77 倍以下＝縮小一級。換級後從目前的指距重新算，所以可以一路連續縮放。
      if (s > 1.3 || s < 0.77) {
        if (step(s > 1 ? -1 : 1, cx, cy)) setScale(1);
        pinch.current = { dist: d };
      } else setScale(Math.min(1.25, Math.max(0.8, s)));
    },
    onTouchEnd: (e: GestureResponderEvent) => {
      if (e.nativeEvent.touches.length < 2) {
        if (pinch.current) setScale(1, true);
        pinch.current = null;
      }
    },
  };
  // 電腦：Ctrl＋滾輪（觸控板兩指開合也是這個事件）。
  useEffect(() => {
    const el = node();
    if (!el) return;
    let acc = 0;
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey) return;
      e.preventDefault();
      acc += e.deltaY;
      if (Math.abs(acc) < 40) return;
      step(acc > 0 ? 1 : -1, e.clientX, e.clientY);
      acc = 0;
    };
    el.addEventListener("wheel", onWheel, { passive: false });
    return () => el.removeEventListener("wheel", onWheel);
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // 分組（週／月／年）：照目前的排序把連續同一組的排在一起。
  const sections: { key: string; label: string; items: LockerItem[] }[] = [];
  for (const it of items) {
    const g = group === "none" ? { key: "all", label: "" } : groupOf(dateOf(it), group);
    const last = sections[sections.length - 1];
    if (last && last.key === g.key) last.items.push(it);
    else sections.push({ ...g, items: [it] });
  }
  const showInfo = tile >= INFO_MIN;
  const single = cols === 1;
  // 圖示大小跟著格子大小等比例調整（杜杜龍 2026-12-17）：權限圖示約格子的 30%（11～30）、小格的播放三角形約 20%（9～16）。
  const levelSize = Math.max(LEVEL_ICON_MIN, Math.min(LEVEL_ICON_MAX, Math.round(tile * 0.22)));
  const miniPlay = Math.max(9, Math.min(16, Math.round(tile * 0.2)));
  // 多選的勾選圈：跟著格子大小（14～26），放右下角（左上是權限、右上是檔案類型、右下是影片長度）。
  const markSize = Math.max(14, Math.min(26, Math.round(tile * 0.24)));
  return (
    <View ref={grid as never} {...touch} style={[{ gap: GAP * 2 }, WEB ? ({ touchAction: "pan-y", transformOrigin: "50% 0" } as object) : null]}>
      {sections.map((sec) => (
        <View key={sec.key} style={{ gap: GAP }}>
          {sec.label ? <AppText style={{ fontWeight: "800", color: c.accentText, marginTop: 2 }}>{sec.label}・{sec.items.length} 個</AppText> : null}
          <View style={{ flexDirection: "row", flexWrap: "wrap", gap: GAP }}>
            {sec.items.map((it) => {
              const ytId = lockerYoutubeId(it);
              const isVideo = it.kind === "video" || !!ytId || !!it.embedUrl;
              // 一欄、兩欄的大圖用原圖（縮圖放大會糊）；影片、YouTube 用預覽圖。
              const big = cols <= 2 && it.kind === "image" && it.url;
              const src = ytId ? youtubeThumbUrl(ytId) : big ? resolveUrl(it.url) : it.thumbUrl ? resolveUrl(it.thumbUrl) : null;
              const ratio = ytId ? 9 / 16 : it.width && it.height ? it.height / it.width : 1;
              const h = single ? Math.min(maxH, Math.max(120, Math.round(tile * ratio))) : tile;
              const on = !!picked?.has(it.id);
              const badge = badgeOf?.(it) ?? null;
              const foot = footerOf?.(it) ?? null;
              const r = single ? radius.md : radius.sm;
              const cell = (
                <Pressable
                  key={it.id}
                  {...({ dataSet: { lk: it.id } } as object)}
                  accessibilityRole="button"
                  accessibilityState={picked ? { selected: on } : undefined}
                  accessibilityLabel={`${ytId ? "YouTube 影片" : LOCKER_KIND_LABEL[it.kind]}：${it.name}${picked ? (on ? "，已選取，點一下取消" : "，點一下選取") : onLongPick ? "，點一下開啟，長按可以選取" : "，點一下開啟"}`}
                  onPress={() => (Date.now() - pinchedAt.current < 500 ? undefined : onPick(it))}
                  // 剛做完兩指縮放、或兩指還在畫面上：不算長按。
                  onLongPress={onLongPick ? () => (Date.now() - pinchedAt.current < 600 || pinch.current ? undefined : onLongPick(it)) : undefined}
                  delayLongPress={LONG_PRESS_MS}
                  style={[{ width: tile, height: h, borderRadius: r, overflow: "hidden", backgroundColor: single ? "#000" : c.surfaceMuted }, SMOOTH, LAZY, { containIntrinsicSize: `${tile}px ${h}px` } as object, onLongPick ? NO_SELECT : null]}
                >
                  {src ? <Image source={{ uri: src }} style={{ width: "100%", height: "100%", opacity: on ? 0.55 : cut?.has(it.id) ? 0.3 : 1 }} resizeMode={single ? "contain" : "cover"} accessibilityIgnoresInvertColors /> : <View style={[styles.center, cut?.has(it.id) && { opacity: 0.3 }]}><Icon name={iconOf ? iconOf(it) : isVideo ? "videocam-outline" : "image-outline"} size={Math.min(34, Math.round(tile * 0.5))} color={c.textMuted} />{showName && showInfo ? <AppText variant="caption" numberOfLines={2} style={{ textAlign: "center", paddingHorizontal: 6, marginTop: 2, color: c.textMuted }}>{it.name}</AppText> : null}</View>}
                  {showInfo ? (
                    <View style={styles.top} pointerEvents="none">
                      {canEdit ? <Ionicons name={levelIconOf ? levelIconOf(it) : levelIcon(it.level)} size={levelSize} color="#fff" style={THUMB_TEXT_FX} /> : null}
                      <View style={{ flex: 1 }} />
                      {/* 檔案類型小標（檔案總管）：右上角最右邊，一眼看出是 PDF、Keynote 還是簡報。 */}
                      {badge ? <View style={styles.badge}><AppText variant="caption" numberOfLines={1} style={styles.badgeText}>{badge}</AppText></View> : null}
                    </View>
                  ) : isVideo ? (
                    <View style={styles.miniPlay} pointerEvents="none">
                      <Ionicons name="play" size={miniPlay} color="#fff" style={THUMB_TEXT_FX} />
                    </View>
                  ) : null}
                  {/* 格子很小（不顯示長度與日期）時，左上角的權限圖示照樣顯示（杜杜龍 2026-12-17：不論縮放到哪一級都要有）。 */}
                  {!showInfo && canEdit ? (
                    <View style={styles.miniLevel} pointerEvents="none">
                      <Ionicons name={levelIconOf ? levelIconOf(it) : levelIcon(it.level)} size={levelSize} color="#fff" style={THUMB_TEXT_FX} />
                    </View>
                  ) : null}
                  {/* 右下角：影片長度＋播放三角形（杜杜龍 2026-12-21 從右上角移過來；縮圖上的日期已移除）。有來源綠條就往上讓開，多選時讓出勾選圈。 */}
                  {showInfo && isVideo ? (
                    <View style={[styles.bottomRight, { bottom: (foot ? FOOT_H : 0) + 4, right: picked ? markSize + Math.round(markSize / 5) + 6 : 6 }]} pointerEvents="none">
                      {it.durationSec > 0 ? <AppText variant="caption" numberOfLines={1} style={[styles.dur, THUMB_TEXT_FX]}>{durationText(it.durationSec)}</AppText> : null}
                      <Ionicons name="play" size={PLAY_SIZE} color="#fff" style={THUMB_TEXT_FX} />
                    </View>
                  ) : null}
                  {/* 多張照片組（食譜等，杜杜龍 2026-12-21）：右下角寫「N 張」＋疊圖小圖示。 */}
                  {showInfo && !isVideo && (it.photoCount ?? 0) > 1 ? (
                    <View style={[styles.bottomRight, { bottom: (foot ? FOOT_H : 0) + 4, right: picked ? markSize + Math.round(markSize / 5) + 6 : 6 }]} pointerEvents="none">
                      <AppText variant="caption" numberOfLines={1} style={[styles.dur, THUMB_TEXT_FX]}>{`${it.photoCount} 張`}</AppText>
                      <Ionicons name="images" size={PLAY_SIZE} color="#fff" style={THUMB_TEXT_FX} />
                    </View>
                  ) : null}
                  {/* 來源綠條疊在縮圖裡面的最下面（杜杜龍 2026-12-21「比照中心卡 EDM，綠條要在圖片內」）。 */}
                  {foot ? <View style={{ position: "absolute", left: 0, right: 0, bottom: 0 }} pointerEvents="none">{foot}</View> : null}
                  {/* 多選編輯（杜杜龍 2026-12-18）：每格右下角一個勾選圈，勾了的變綠色打勾、外面加一圈框。 */}
                  {picked ? (
                    <>
                      {on ? <View style={[StyleSheet.absoluteFill, { borderWidth: Math.max(2, Math.round(markSize / 8)), borderColor: PICK_COLOR, borderRadius: single ? radius.md : radius.sm }]} pointerEvents="none" /> : null}
                      <View style={[styles.mark, { width: markSize, height: markSize, borderRadius: markSize / 2, right: Math.round(markSize / 5), bottom: Math.round(markSize / 5) }, on && { backgroundColor: PICK_COLOR, borderColor: PICK_COLOR }]} pointerEvents="none">
                        {on ? <Ionicons name="checkmark" size={Math.round(markSize * 0.7)} color="#fff" /> : null}
                      </View>
                    </>
                  ) : null}
                </Pressable>
              );
              return cell;
            })}
          </View>
        </View>
      ))}
    </View>
  );
}

/** 來源綠條的高度（影片長度要往上讓開這麼多）。 */
const FOOT_H = 24;
/** 播放三角形的大小＝影片長度那行字的大小。 */
const PLAY_SIZE = 14;
/** 勾選圈的綠色（和相簿複選同一個顏色）。 */
const PICK_COLOR = "#2e7d32";
const styles = StyleSheet.create({
  center: { position: "absolute", top: 0, left: 0, right: 0, bottom: 0, alignItems: "center", justifyContent: "center" },
  top: { position: "absolute", left: 5, top: 4, right: 6, flexDirection: "row", alignItems: "center", gap: 4 },
  dur: { color: "#fff", fontWeight: "700", fontSize: PLAY_SIZE, lineHeight: PLAY_SIZE + 4 },
  badge: { backgroundColor: "rgba(0,0,0,0.62)", borderRadius: 4, paddingHorizontal: 4, height: 16, justifyContent: "center" },
  badgeText: { color: "#fff", fontWeight: "800", fontSize: 10, lineHeight: 12 },
  miniPlay: { position: "absolute", bottom: 2, right: 2 },
  bottomRight: { position: "absolute", flexDirection: "row", alignItems: "center", gap: 4 },
  miniLevel: { position: "absolute", top: 2, left: 2 },
  mark: { position: "absolute", borderWidth: 2, borderColor: "#fff", alignItems: "center", justifyContent: "center", backgroundColor: "rgba(0,0,0,0.3)" },
});
