import { useEffect, useMemo, useRef, useState } from "react";
import { pageZoom } from "@/lib/page-zoom";
import { PanResponder, Pressable, StyleSheet, View, type ViewStyle } from "react-native";
import type { MediaType } from "@/api/client";
import { useTheme } from "@/theme/theme";
import { minTouch, radius, space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { fromHms, toHms, type Hms } from "@/features/uploads/hms";
import { RangePreview } from "./range-preview";

const STRIP_H = 72;
/** 拖曳時間軸不可選取文字（網頁版；杜杜龍 2026-12-04：手指按住滑動會變成選取分秒文字）。 */
const NO_SELECT = { userSelect: "none", WebkitUserSelect: "none", WebkitTouchCallout: "none" } as unknown as ViewStyle;
/**
 * 只有「膠卷」與「放大鏡滑桿」這兩個要用手指拖的地方才關掉瀏覽器的觸控捲動（杜杜龍 2026-12-05：滑到剪輯面板整個卡住滑不動）。
 * 原本整塊面板都關掉，手指放在預覽、按鈕上也滑不動頁面；其他地方要能正常上下捲動。
 */
const DRAG_AREA = { ...(NO_SELECT as object), touchAction: "none" } as unknown as ViewStyle;
const ZOOM_STEP = 0.12; // 放大鏡 − ＋ 每按一下移動的滑桿比例
const STEPS = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600, 1800, 3600];
const clock = (s: number) => {
  const h = Math.floor(s / 3600);
  const m = Math.floor((s % 3600) / 60);
  const sec = Math.floor(s % 60);
  const mm = String(m).padStart(2, "0");
  const ss = String(sec).padStart(2, "0");
  return h ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
};

/**
 * 時間軸拖曳設定（杜杜龍 2026-11-16 選定「影格膠卷＋固定中線」加「預覽＋微調按鈕」）：
 * 畫面中央有一條固定的紅線，左右拖曳下方的膠卷刻度＝移動時間；上方預覽視窗（網頁版）停在紅線那一秒；
 * 按「設為開始」「設為結束」就把紅線的時間填進欄位；−5／−1／+1／+5 秒微調（手機上不必精準拖到秒）。
 * 開始與結束的位置會以綠旗、橘旗標在膠卷上，中間的區段加底色。duration＝影片總長（秒，抓不到就先給 3 小時）。
 * 縮放（杜杜龍 2026-11-17）：獨立的「放大鏡」滑桿專門控制時間軸縮放，預設拉到最左＝整支影片完整顯示在膠卷上（拖一下就能大範圍移動）；
 * 往右拉逐步放大到可以精準到秒。膠卷本身可以左右拖曳，也可以直接點一下膠卷，紅線就跳到那個位置。
 */
/** 逐格微調：1 格＝1/30 秒（影片實際幀率 24～30，差距很小）。 */
const FRAME = 1 / 30;

export function TimeRangePicker({
  kind,
  ytId,
  audioFile,
  hlsUrl,
  onDuration,
  duration,
  start,
  end,
  onChange,
  onUseCover,
  coverNote,
  coverAt,
}: {
  kind: MediaType;
  ytId: string | null;
  audioFile: Blob | null;
  hlsUrl?: string | null;
  onDuration?: (sec: number) => void;
  duration: number | null;
  start: Hms;
  end: Hms;
  onChange: (patch: { start?: Hms; end?: Hms; toEnd?: boolean }) => void;
  /** 「設為封面圖」：把紅線這一秒記成封面圖（伺服器擷取那一格；YouTube、Mux 都有；杜杜龍 2026-12-05，2026-12-10 補回 YouTube）。 */
  onUseCover?: (sec: number) => void;
  /** 目前縮圖秒數的說明文字（顯示在按鈕下方）。 */
  coverNote?: string;
  /** 已設定的封面圖秒數：每次打開編輯，紅線與預覽畫面先停在這一格（杜杜龍 2026-12-10）；沒有就停在開始時間。 */
  coverAt?: number | null;
}) {
  const { c } = useTheme();
  const total = duration && duration > 0 ? Math.floor(duration) : 3 * 3600;
  const s = fromHms(start);
  const e = fromHms(end);
  const sSec = typeof s === "number" ? s : null;
  const eSec = typeof e === "number" ? e : null;
  const [pos, setPos] = useState(coverAt ?? sSec ?? 0);
  const [zoom, setZoom] = useState(0); // 0＝完整顯示（整支影片剛好塞滿膠卷），1＝最大
  const [w, setW] = useState(320);
  const [playing, setPlaying] = useState(false);
  // 使用者正在拖曳、點選、微調時（含放開後約 1.2 秒，等預覽跳到新位置），播放回報的時間不能把紅線拉回去（杜杜龍 2026-11-17）。
  const hold = useRef(0);
  const touch = () => void (hold.current = Date.now() + 2500);
  // 手指按住時一律不接受播放回報（2026-12-04：拖曳常彈回其他秒數），放開後才再等 2.5 秒讓預覽跳到新位置。
  const lock = () => void (hold.current = Date.now() + 1e9);
  // 每秒幾個像素：最小＝整支影片剛好塞滿膠卷；最大＝約每秒 30 像素（以對數連續變化，拉起來手感平均）。
  // 杜杜龍 2026-12-10「放大倍數太大，減半」：原本最大每秒 60 像素（手機上一整條約 5 秒），改成 30 像素（約 10 秒）。
  const ppsMin = Math.max(0.0001, w / total);
  const ppsMax = Math.max(30, ppsMin * 2);
  const pps = ppsMin * Math.pow(ppsMax / ppsMin, zoom);
  // 完整顯示（放大鏡在最左）＝總覽模式：整支影片鋪滿膠卷，紅線跟著手指（拖曳或點一下）。
  // 放大後（杜杜龍 2026-12-04 改版）：紅線不再固定在中間——點一下膠卷的任何位置，紅線就移到那裡；抓住紅線拖曳＝連續移動時間（拖到邊緣自動捲動）；
  // 抓住膠卷其他地方左右拖曳＝平移膠卷（看別的時間範圍）。vs＝畫面最左邊對應的秒數。
  const full = zoom < 0.02;
  const span = w / pps; // 畫面寬度涵蓋幾秒
  const [vs, setVs] = useState(0);
  const vsC = full ? 0 : Math.min(Math.max(0, total - span), Math.max(0, vs));
  const geo = useRef({ pos: 0, pps, total, w, left: 0, full, vs: 0, sSec: null as number | null, eSec: null as number | null });
  geo.current = { pos, pps, total, w, left: geo.current.left, full, vs: vsC, sSec, eSec };
  // 一律讀 geo.current.total（杜杜龍 2026-12-13「時間軸卡在 3:00:00 拖不過去」）：拖曳處理（PanResponder）只在第一次畫面時建立，
  // 那時影片長度還沒讀到、total 是預設的 3 小時；直接用 total 會一直被舊的 3 小時擋住。
  const clamp = (v: number) => Math.min(geo.current.total, Math.max(0, v));
  // 紅線不自動吸附「始」「終」旗子（杜杜龍 2026-12-08 移除 2026-12-04 的自動吸附：手指放到哪一秒就是哪一秒）。
  const move = (v: number) => setPos(clamp(Math.round(v * 1000) / 1000)); // 紅線精準到毫秒：逐格微調後設開始、結束、封面都停在那一格（杜杜龍 2026-12-13）
  const clampVs = (v: number) => Math.min(Math.max(0, geo.current.total - geo.current.w / geo.current.pps), Math.max(0, v));
  const drag = useRef({ mode: "pan" as "pan" | "scrub", baseVs: 0, px: 0, timer: null as ReturnType<typeof setInterval> | null });
  const stopTimer = () => {
    if (drag.current.timer) clearInterval(drag.current.timer);
    drag.current.timer = null;
  };
  const pan = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        lock();
        const gx = geo.current;
        gx.left = e.nativeEvent.pageX - e.nativeEvent.locationX; // 膠卷左緣的位置（算手指點在哪個時間用）
        const px = (e.nativeEvent.pageX - gx.left) / pageZoom();
        drag.current.px = px;
        drag.current.baseVs = gx.vs;
        const redPx = (gx.pos - gx.vs) * gx.pps;
        // 總覽模式、或抓住紅線：手指按到哪，紅線就在哪（連續移動）；否則平移膠卷。
        drag.current.mode = gx.full || Math.abs(px - redPx) <= 24 ? "scrub" : "pan";
        if (gx.full) move(px / gx.pps);
        stopTimer();
        if (drag.current.mode === "scrub" && !gx.full) {
          // 抓著紅線拖到邊緣：膠卷自動往那個方向捲動（手指不動也會繼續）。
          drag.current.timer = setInterval(() => {
            const g2 = geo.current;
            const x2 = drag.current.px;
            const edge = 32;
            const dir = x2 < edge ? -1 : x2 > g2.w - edge ? 1 : 0;
            if (!dir) return;
            const nv = clampVs(g2.vs + (dir * 24) / g2.pps);
            setVs(nv);
            move(nv + x2 / g2.pps);
            lock();
          }, 50);
        }
      },
      onPanResponderMove: (e, g) => {
        lock();
        const gx = geo.current;
        const px = (e.nativeEvent.pageX - gx.left) / pageZoom();
        drag.current.px = px;
        if (gx.full || drag.current.mode === "scrub") move(gx.vs + px / gx.pps);
        else setVs(clampVs(drag.current.baseVs - g.dx / gx.pps));
      },
      onPanResponderRelease: (e, g) => {
        touch();
        stopTimer();
        const gx = geo.current;
        if (gx.full || drag.current.mode === "scrub" || Math.abs(g.dx) > 6 || Math.abs(g.dy) > 6) return;
        // 放大後點一下（幾乎沒移動）＝紅線直接移到點的位置，膠卷不動。
        const px = (e.nativeEvent.pageX - gx.left) / pageZoom();
        move(gx.vs + px / gx.pps);
      },
      onPanResponderTerminate: () => {
        stopTimer();
        touch();
      },
    }),
  ).current;
  useEffect(() => stopTimer, []);
  useEffect(() => {
    if (pos > total) setPos(total);
  }, [total]); // eslint-disable-line react-hooks/exhaustive-deps
  // 縮放、微調或播放讓紅線跑出畫面時：把紅線帶回畫面中央。
  useEffect(() => {
    if (full) return;
    if (drag.current.timer) return; // 抓著紅線拖曳中不重新置中
    if (pos < vsC || pos > vsC + span) setVs(clampVs(pos - span / 2));
  }, [pos, zoom, full, span]); // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => {
    if (!full) setVs(clampVs(pos - span / 2)); // 縮放時以紅線為中心
  }, [zoom]); // eslint-disable-line react-hooks/exhaustive-deps
  const at = Math.round(pos * 1000) / 1000; // 開始、結束、封面圖都用紅線精準的那一格（杜杜龍 2026-12-13：秒數要定位到「格」）
  const x = (t: number) => (t - vsC) * pps;
  const redX = (pos - vsC) * pps;
  const step = STEPS.find((v) => v * pps >= 52) ?? 3600;
  const ticks = useMemo(() => {
    const lo = vsC;
    const from = Math.max(0, Math.floor(lo / step) * step);
    const to = Math.min(total, vsC + w / pps);
    const out: number[] = [];
    for (let t = from; t <= to + step; t += step) if (t <= total) out.push(t);
    return out;
  }, [vsC, pps, w, step, total]);
  // 打開面板後第一次按播放（杜杜龍 2026-12-04）：有設定開始時間就從開始時間播，不管紅線停在哪；之後照紅線位置播。
  const playedOnce = useRef(false);
  const togglePlay = () => {
    if (!playing && !playedOnce.current && sSec != null) setPos(sSec);
    if (!playing) playedOnce.current = true;
    setPlaying((v) => !v);
  };
  const setStart = () => onChange({ start: toHms(at), ...(eSec != null && eSec <= at ? { end: toHms(null) } : {}) });
  const setEnd = () => onChange({ end: toHms(at), toEnd: false });
  const fine = (d: number) => (touch(), move(pos + d));
  const btn = (label: string, onPress: () => void, tone: "plain" | "start" | "end" | "cover" = "plain") => (
    <Pressable
      key={label}
      accessibilityRole="button"
      accessibilityLabel={label}
      onPress={onPress}
      style={[styles.btn, { borderColor: c.border, backgroundColor: tone === "start" ? c.accent : tone === "end" ? c.warning : c.surface }, tone !== "plain" && { flex: 1.4, paddingHorizontal: 4 }]}
    >
      <AppText variant="callout" style={{ fontWeight: "700", color: tone === "plain" || tone === "cover" ? c.text : "#fff", textAlign: "center" }}>
        {label}
      </AppText>
    </Pressable>
  );
  const rangeL = sSec != null ? Math.max(0, x(sSec)) : 0;
  const rangeR = eSec != null ? Math.min(w, x(eSec)) : sSec != null ? w : 0;
  return (
    <View style={[styles.box, { borderColor: c.border, backgroundColor: c.surfaceMuted }, NO_SELECT]}>
      <RangePreview
        kind={kind}
        ytId={ytId}
        audioFile={audioFile}
        hlsUrl={hlsUrl}
        onDuration={onDuration}
        at={at}
        playing={playing}
        onTime={(sec) => {
          if (Date.now() < hold.current) return; // 使用者正在操作時間軸，不被播放位置蓋掉
          // 試播跨過「結束」位置就自動停在結束點。
          if (eSec != null && sec >= eSec && pos < eSec) {
            setPlaying(false);
            setPos(eSec);
          } else setPos(clamp(Math.round(sec * 10) / 10));
        }}
        onStop={() => setPlaying(false)}
      />
      <View style={styles.readout}>
        {kind === "youtube" || kind === "audio" || kind === "mux" || kind === "odysee" ? (
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? "暫停試播" : !playedOnce.current && sSec != null ? "從開始時間試播" : "從紅線位置開始試播"} onPress={togglePlay} style={[styles.play, { backgroundColor: c.accent }]}>
            <Icon name={playing ? "pause" : "play"} size={26} color="#fff" />
          </Pressable>
        ) : null}
        <AppText style={{ fontSize: 28, lineHeight: 34, fontWeight: "800", fontVariant: ["tabular-nums"], color: c.text }}>
          {clock(at)}
          <AppText style={{ fontSize: 16, lineHeight: 34, fontWeight: "600", fontVariant: ["tabular-nums"], color: c.textMuted }}> / {clock(total)}</AppText>
        </AppText>
      </View>
      {/* 膠卷：左右拖曳；固定的紅線＝目前時間 */}
      <View style={[styles.strip, { borderColor: c.border, backgroundColor: c.surface }, DRAG_AREA]} onLayout={(ev) => setW(Math.max(1, ev.nativeEvent.layout.width))} accessibilityRole="adjustable" accessibilityLabel="時間軸，拖曳或點一下" {...pan.panHandlers}>
        {rangeR > rangeL ? <View pointerEvents="none" style={{ position: "absolute", left: rangeL, width: rangeR - rangeL, top: 0, bottom: 0, backgroundColor: c.accentSoft }} /> : null}
        <View pointerEvents="none" style={[styles.holes, { top: 4 }]} />
        <View pointerEvents="none" style={[styles.holes, { bottom: 4 }]} />
        {ticks.map((t) => (
          // 刻度線與時間文字分開：文字放在一條 1px 寬的線裡會被切成看不見（網頁的 numberOfLines 會把寬度限制成父層的 100%）。
          <View key={t} pointerEvents="none" style={{ position: "absolute", left: x(t), top: 14, bottom: 14, width: 64 }}>
            <View style={{ position: "absolute", left: 0, top: 0, bottom: 0, width: 1, backgroundColor: c.border }} />
            <AppText variant="caption" tone="muted" numberOfLines={1} style={{ position: "absolute", top: 12, left: 4, width: 58, fontSize: 11 }}>
              {clock(t)}
            </AppText>
          </View>
        ))}
        {sSec != null ? <Flag left={x(sSec)} color={c.accent} label="始" /> : null}
        {eSec != null ? <Flag left={x(eSec)} color={c.warning} label="終" /> : null}
        {redX >= -2 && redX <= w + 2 ? <View pointerEvents="none" style={[styles.center, { left: redX - 1, backgroundColor: c.danger }]} /> : null}
      </View>
      {/* 放大鏡：專門縮放時間軸；預設最左＝完整顯示 */}
      <View style={styles.zoomRow}>
        <Pressable accessibilityRole="button" accessibilityLabel="縮小時間軸" onPress={() => setZoom((z) => Math.max(0, z - ZOOM_STEP))} style={styles.lens}>
          <Icon name="search" size={22} color={c.text} />
          <AppText style={{ fontSize: 20, lineHeight: 22, fontWeight: "800", color: c.text }}>−</AppText>
        </Pressable>
        <ZoomSlider value={zoom} onChange={setZoom} />
        <Pressable accessibilityRole="button" accessibilityLabel="放大時間軸" onPress={() => setZoom((z) => Math.min(1, z + ZOOM_STEP))} style={styles.lens}>
          <Icon name="search" size={22} color={c.text} />
          <AppText style={{ fontSize: 20, lineHeight: 22, fontWeight: "800", color: c.text }}>+</AppText>
        </Pressable>
      </View>
      <View style={styles.row}>
        {btn("−5秒", () => fine(-5))}
        {btn("−1秒", () => fine(-1))}
        {btn("+1秒", () => fine(1))}
        {btn("+5秒", () => fine(5))}
      </View>
      {/* 「設為封面圖」放在「設為開始」與「設為結束」中間（杜杜龍 2026-12-10）。 */}
      <View style={styles.row}>
        {btn("設為開始", setStart, "start")}
        {onUseCover ? btn("設為封面圖", () => (setPlaying(false), onUseCover(Math.round(pos * 1000) / 1000)), "cover") : null}
        {btn("設為結束", setEnd, "end")}
      </View>
      {onUseCover ? (
        <>
          <View style={styles.row}>
            {btn("−1格", () => fine(-FRAME))}
            {btn("+1格", () => fine(FRAME))}
            {btn("−0.1秒", () => fine(-0.1))}
            {btn("+0.1秒", () => fine(0.1))}
          </View>
          {coverNote ? <AppText variant="caption" tone="muted">{coverNote}</AppText> : null}
        </>
      ) : null}
    </View>
  );
}

/** 放大鏡滑桿：手指按住左右拖曳會即時縮放時間軸（0＝完整顯示、1＝最大）；觸控區高 48、圓點直徑 26。 */
function ZoomSlider({ value, onChange }: { value: number; onChange: (v: number) => void }) {
  const { c } = useTheme();
  const [width, setWidth] = useState(1);
  const geo = useRef({ left: 0, width: 1 });
  geo.current.width = width;
  const cb = useRef(onChange);
  cb.current = onChange;
  const frac = (pageX: number) => Math.min(1, Math.max(0, (pageX - geo.current.left) / pageZoom() / geo.current.width));
  const responder = useRef(
    PanResponder.create({
      onStartShouldSetPanResponder: () => true,
      onMoveShouldSetPanResponder: () => true,
      onPanResponderTerminationRequest: () => false,
      onPanResponderGrant: (e) => {
        geo.current.left = e.nativeEvent.pageX - e.nativeEvent.locationX;
        cb.current(frac(e.nativeEvent.pageX));
      },
      onPanResponderMove: (e) => cb.current(frac(e.nativeEvent.pageX)),
    }),
  ).current;
  return (
    <View style={[styles.zoomTouch, DRAG_AREA]} onLayout={(e) => setWidth(Math.max(1, e.nativeEvent.layout.width))} accessibilityRole="adjustable" accessibilityLabel="時間軸放大鏡，往右拉放大、往左拉縮小" accessibilityValue={{ min: 0, max: 100, now: Math.round(value * 100) }} {...responder.panHandlers}>
      <View pointerEvents="none" style={[styles.zoomTrack, { backgroundColor: c.border }]}>
        <View style={{ height: 6, borderRadius: 3, width: `${value * 100}%`, backgroundColor: c.accent }} />
      </View>
      <View pointerEvents="none" style={[styles.zoomThumb, { left: `${value * 100}%`, backgroundColor: c.accent, borderColor: c.surface }]} />
    </View>
  );
}

function Flag({ left, color, label }: { left: number; color: string; label: string }) {
  return (
    <View pointerEvents="none" style={{ position: "absolute", left: left - 1, top: 0, bottom: 0, width: 2, backgroundColor: color }}>
      <View style={{ position: "absolute", top: 0, left: 0, backgroundColor: color, paddingHorizontal: 4, borderBottomRightRadius: 6 }}>
        <AppText variant="caption" style={{ color: "#fff", fontWeight: "800", fontSize: 11 }}>
          {label}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  box: { borderWidth: 1, borderRadius: radius.md, padding: space.sm, gap: space.sm },
  readout: { flexDirection: "row", alignItems: "center", justifyContent: "center", gap: space.sm },
  play: { width: minTouch, height: minTouch, borderRadius: minTouch / 2, alignItems: "center", justifyContent: "center" },
  strip: { height: STRIP_H, borderWidth: 1, borderRadius: radius.sm, overflow: "hidden" },
  holes: { position: "absolute", left: 0, right: 0, height: 6, borderStyle: "dashed", borderWidth: 1.5, borderColor: "#00000033", borderRadius: 3 },
  center: { position: "absolute", top: 0, bottom: 0, width: 3, zIndex: 5 },
  row: { flexDirection: "row", gap: space.xs },
  zoomRow: { flexDirection: "row", alignItems: "center", gap: space.xs },
  lens: { width: 56, height: minTouch, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 1 },
  zoomTouch: { flex: 1, height: minTouch, justifyContent: "center", marginHorizontal: 13 },
  zoomTrack: { height: 6, borderRadius: 3, overflow: "hidden" },
  zoomThumb: { position: "absolute", width: 26, height: 26, borderRadius: 13, marginLeft: -13, borderWidth: 3 },
  btn: { flex: 1, minHeight: minTouch, borderWidth: 1, borderRadius: radius.sm, alignItems: "center", justifyContent: "center", paddingHorizontal: 2 },
});
