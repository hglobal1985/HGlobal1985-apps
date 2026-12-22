import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Svg, { G, Path, Text as SvgText } from "react-native-svg";
import { minTouch } from "@/theme/tokens";
import { LoadingLadybug } from "@/ui/loading-ladybug";
import { SeekBar } from "./seek-bar";
import { formatClock, rateText } from "./time-format";

/**
 * 播放控制列的外觀（共用元件；杜杜龍 2026-11-27 從行動大學 PlayerControls 拆出來）。
 * **2026-12-15 改成和 YouTube 一樣的樣式（杜杜龍指定）**：黑色半透明底、白色圖示；最上面一條貫穿整列的細時間軸（紅色已播放、紅色小圓點），
 * 下面一列：左邊播放／暫停（讀取中＝小瓢蟲）＋「目前時間 / 總長」，右邊保留原本四顆功能——倒退 10 秒、快轉 10 秒、播放速度、全螢幕
 * （有字幕功能時 CC 鈕夾在速度與全螢幕之間），圖示改用和 YouTube 同款的造型（實心播放三角形、圓形箭頭內寫 10、測速表、四角括號）。
 * **沒有「浮動小視窗」按鈕（杜杜龍 2026-12-18 指定移除，不需要它；不可加回）。**
 * 只負責畫面，不管播放引擎：行動大學課程頁的 PlayerControls 接上自己的播放引擎；繳作業系統的影片檢視接上瀏覽器的 video。
 * 以後要改播放控制列的外觀，只改這個檔案（與 seek-bar.tsx），所有地方一起變。
 */
export function ControlsBar({
  playing,
  loading = false,
  position,
  total,
  rate,
  onToggle,
  onSeek,
  onRate,
  onSkip,
  cc,
  onFullscreen,
  maxWidth,
  live = false,
}: {
  playing: boolean;
  loading?: boolean;
  /** 目前位置（秒，從 0 起算）。 */
  position: number;
  /** 總長（秒）。 */
  total: number;
  rate: number;
  onToggle: () => void;
  onSeek: (sec: number) => void;
  onRate: () => void;
  /** 倒退／快轉幾秒（負數＝倒退）；有給才顯示 ⟲10、10⟳ 兩顆鈕。 */
  onSkip?: (deltaSec: number) => void;
  /** CC 字幕鈕（有給才顯示）：on＝字幕開著（紅色底線）；available＝這支影片有字幕（沒有＝灰色，按了由呼叫端說明）。 */
  cc?: { on: boolean; available: boolean; onPress: () => void };
  onFullscreen?: () => void;
  maxWidth?: number;
  /** 正在進行中的直播：時間位置改顯示紅點「直播中」，不顯示長度（杜杜龍 2026-12-22：長度一直在變，會誤導）。 */
  live?: boolean;
}) {
  const at = Math.min(total, Math.max(0, position));
  // 窄螢幕（直式手機、手機字體放大時畫面變窄；杜杜龍 2026-12-17 回報總長被截掉、全螢幕鈕被擠出去）：
  // 按鈕之間靠緊、整排往左收，時間「目前 / 總長」永遠完整顯示、不可以變成「…」。
  const [w, setW] = useState(0);
  const tight = w > 0 && w < 380;
  const btn = tight ? styles.btnTight : styles.btn;
  return (
    <View style={styles.outer}>
      <View style={[styles.box, tight ? { paddingHorizontal: 4 } : null, maxWidth ? { maxWidth } : null]} onLayout={(e) => setW(e.nativeEvent.layout.width)}>
        <SeekBar youtube value={at} max={total || 1} onSeek={onSeek} />
        <View style={styles.row}>
          <Pressable accessibilityRole="button" accessibilityLabel={playing ? "暫停" : "播放"} onPress={onToggle} style={btn}>
            {loading ? <LoadingLadybug size={30} /> : <YtIcon d={playing ? PAUSE : PLAY} size={30} />}
          </Pressable>
          {/* 目前時間 / 總長（和 YouTube 一樣放在播放鈕右邊）。寬度依「整段長度」固定，播放中數字變動時右邊按鈕不會跟著抖動。 */}
          {live ? (
            <View style={{ flexDirection: "row", alignItems: "center", gap: 6, paddingLeft: tight ? 0 : 6 }} accessibilityLabel="直播中">
              <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: "#ff0033" }} />
              <Text style={[styles.time, { paddingLeft: 0 }, tight ? { fontSize: 12 } : null]} {...NO_SCALE}>
                直播中
              </Text>
            </View>
          ) : (
            <Text style={[styles.time, tight ? { fontSize: 12, paddingLeft: 0 } : { minWidth: total >= 3600 ? 112 : 84 }]} {...NO_SCALE}>
              {`${formatClock(at)} / ${formatClock(total)}`}
            </Text>
          )}
          <View style={{ flex: 1 }} />
          {/* 倒退 10 秒／快轉 10 秒（杜杜龍 2026-12-10）。 */}
          {onSkip ? (
            <>
              <Pressable accessibilityRole="button" accessibilityLabel={`倒退 ${SKIP_SEC} 秒`} onPress={() => onSkip(-SKIP_SEC)} style={btn}>
                <SkipIcon back />
              </Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel={`快轉 ${SKIP_SEC} 秒`} onPress={() => onSkip(SKIP_SEC)} style={btn}>
                <SkipIcon />
              </Pressable>
            </>
          ) : null}
          {/* 倍數播放：每按一次跳一檔（1 → 1.2 → 1.5 → 1.8 → 2 → 1）；正常速度顯示測速表圖示（YouTube「播放速度」同款），加速中改顯示目前倍數。 */}
          <Pressable accessibilityRole="button" accessibilityLabel={`播放速度，目前 ${rate} 倍，點一下切換`} onPress={onRate} style={btn}>
            {rate === 1 ? (
              <YtIcon d={SPEED} size={24} />
            ) : (
              <Text style={styles.rate} numberOfLines={1} {...NO_SCALE}>
                {rateText(rate)}
              </Text>
            )}
          </Pressable>
          {cc ? (
            <Pressable accessibilityRole="button" accessibilityLabel={cc.available ? (cc.on ? "關閉字幕" : "開啟字幕") : "這支影片還沒有字幕"} onPress={cc.onPress} style={[btn, { opacity: cc.available ? 1 : 0.4 }]}>
              <CcIcon on={cc.on && cc.available} />
            </Pressable>
          ) : null}
          {onFullscreen ? (
            <Pressable accessibilityRole="button" accessibilityLabel="全螢幕" onPress={onFullscreen} style={btn}>
              <YtIcon d={FULLSCREEN} size={28} />
            </Pressable>
          ) : null}
        </View>
      </View>
    </View>
  );
}

/** 倒退／快轉一次幾秒。 */
const SKIP_SEC = 10;
/** YouTube 時間軸的紅色。 */
export const YT_RED = "#ff0033";
/** 字不跟著全站字體放大（控制列尺寸和 YouTube 一樣固定）。 */
const NO_SCALE = { dataSet: { noScale: "" } } as object;

// 圖示造型（24×24）：和 YouTube 播放器同款的實心圖示。
const PLAY = "M8 5.14v13.72a1 1 0 0 0 1.52.85l10.6-6.86a1 1 0 0 0 0-1.7L9.52 4.29A1 1 0 0 0 8 5.14z";
const PAUSE = "M7 5h3.5v14H7zM13.5 5H17v14h-3.5z";
const SPEED = "M20.38 8.57l-1.23 1.85a8 8 0 0 1-.22 7.58H5.07A8 8 0 0 1 15.58 6.85l1.85-1.23A10 10 0 0 0 3.35 19a2 2 0 0 0 1.72 1h13.85a2 2 0 0 0 1.74-1 10 10 0 0 0-.27-10.44zm-9.79 6.84a2 2 0 0 0 2.83 0l5.66-8.49-8.49 5.66a2 2 0 0 0 0 2.83z";
const FULLSCREEN = "M7 14H5v5h5v-2H7v-3zm-2-4h2V7h3V5H5v5zm12 7h-3v2h5v-5h-2v3zM14 5v2h3v3h2V5h-5z";
const CC = "M19 4H5c-1.11 0-2 .9-2 2v12c0 1.1.89 2 2 2h14c1.1 0 2-.9 2-2V6c0-1.1-.9-2-2-2zm-8 7H9.5v-.5h-2v3h2V13H11v1c0 .55-.45 1-1 1H7c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1zm7 0h-1.5v-.5h-2v3h2V13H18v1c0 .55-.45 1-1 1h-3c-.55 0-1-.45-1-1v-4c0-.55.45-1 1-1h3c.55 0 1 .45 1 1v1z";
// 圓形箭頭（倒退＝箭頭朝左上；快轉＝左右翻過來），中間寫秒數。
const RING = "M12 5V2L7.5 5.5 12 9V7a6 6 0 1 1-6 6H4a8 8 0 1 0 8-8z";

/**
 * 字幕（CC）開關圖示：全站唯一一份（網站影片播放器、首頁短影音右側工具列共用，杜杜龍 2026-12-22）。
 * 打開時下面一條紅線（YouTube 樣式）；size 是圖示大小。
 */
export function CcIcon({ on, size = 26 }: { on: boolean; size?: number }) {
  return (
    <View style={{ alignItems: "center" }}>
      <YtIcon d={CC} size={size} />
      <View style={{ height: 3, width: Math.round(size * 0.77), borderRadius: 2, marginTop: -3, backgroundColor: on ? YT_RED : "transparent" }} />
    </View>
  );
}

function YtIcon({ d, size, color = "#fff" }: { d: string; size: number; color?: string }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" pointerEvents="none">
      <Path d={d} fill={color} />
    </Svg>
  );
}

function SkipIcon({ back = false }: { back?: boolean }) {
  return (
    <Svg width={28} height={28} viewBox="0 0 24 24" pointerEvents="none">
      <G transform={back ? undefined : "translate(24 0) scale(-1 1)"}>
        <Path d={RING} fill="#fff" />
      </G>
      <SvgText x={12} y={15.6} fontSize={6.6} fontWeight="700" fill="#fff" textAnchor="middle">
        {String(SKIP_SEC)}
      </SvgText>
    </Svg>
  );
}

const styles = StyleSheet.create({
  // 只有一款：黑色半透明、疊在影片／封面下緣（杜杜龍 2026-12-16 永久：播放前後同一個外觀，舊的不透明款已移除）。
  outer: { alignItems: "center", backgroundColor: "rgba(0,0,0,0.55)" },
  box: { width: "100%", paddingHorizontal: 12, paddingBottom: 2 },
  row: { flexDirection: "row", alignItems: "center", minHeight: minTouch },
  btn: { minWidth: 40, height: minTouch, alignItems: "center", justifyContent: "center" },
  btnTight: { minWidth: 26, flexShrink: 1, flexBasis: 36, height: minTouch, alignItems: "center", justifyContent: "center" },
  time: { color: "#fff", fontSize: 13, lineHeight: 18, fontVariant: ["tabular-nums"], paddingLeft: 4, flexShrink: 0, whiteSpace: "nowrap" } as object,
  rate: { color: "#fff", fontSize: 15, fontWeight: "700" },
});
