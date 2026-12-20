import { useEffect, useState, type ReactNode } from "react";
import { View } from "react-native";
import { flashText } from "@/ui/flash-notice";
import { CaptionText } from "./caption-text";
import { useCaptionStyle } from "./caption-style";

/**
 * 全螢幕檢視視窗（VideoViewer、儲存櫃的 YouTubeViewer）用的 CC 字幕（杜杜龍 2026-12-17：儲存櫃的影音也要有字幕）。
 * 規則和課程教材播放器同一套：後台「逐字稿批次設定」決定開不開放、字體大小。
 * 【永久】字幕強制打開（杜杜龍 2026-12-20）：每次打開都自動開著；看的當下可以按關，但不記住；進入全螢幕時又自動打開。
 */
export type ViewerCue = { s: number; e: number; t: string };
export type ViewerCaptions = { enabled: boolean; defaultOn: boolean; size: number; cues: ViewerCue[] };

/** 這一秒該顯示哪一句（沒有＝空字串）。句子照開始時間排好，用二分法找。 */
export function cueAt(cues: ViewerCue[], sec: number): string {
  let lo = 0;
  let hi = cues.length - 1;
  while (lo <= hi) {
    const mid = (lo + hi) >> 1;
    const c = cues[mid]!;
    if (sec < c.s) hi = mid - 1;
    else if (sec > c.e + 0.4) lo = mid + 1;
    else return c.t;
  }
  return "";
}

/** 回傳控制列的 CC 鈕設定（沒開放＝undefined，不顯示）與疊在影片下緣的字幕。 */
export function useViewerCaptions(cap: ViewerCaptions | null | undefined, position: number): { cc?: { on: boolean; available: boolean; onPress: () => void }; overlay: ReactNode } {
  const [on, setOn] = useState(true);
  useEffect(() => {
    if (typeof document === "undefined") return;
    const onFs = () => document.fullscreenElement && setOn(true); // 進入全螢幕＝字幕重新打開
    document.addEventListener("fullscreenchange", onFs);
    return () => document.removeEventListener("fullscreenchange", onFs);
  }, []);
  if (!cap?.enabled) return { overlay: null };
  const has = cap.cues.length > 0;
  const text = on && has ? cueAt(cap.cues, position) : "";
  const toggle = () => setOn(!on); // 只在這次有效，不記住
  return {
    cc: { on, available: has, onPress: () => (has ? toggle() : flashText("這支影片還沒有字幕")) },
    overlay: text ? <ViewerCaptionLine text={text} size={cap.size} /> : null,
  };
}

/** 疊在影片上的那一句字幕（位置與樣式照每個人的「字幕設定」）。 */
function ViewerCaptionLine({ text, size }: { text: string; size: number }) {
  const st = useCaptionStyle();
  const [w, setW] = useState(0);
  return (
    <View pointerEvents="none" onLayout={(e) => setW(Math.round(e.nativeEvent.layout.width))} style={[{ position: "absolute", left: 0, right: 0, alignItems: "center", paddingHorizontal: 10 }, st.pos === "top" ? { top: 14 } : { bottom: 10 }]}>
      <CaptionText text={text} adminSize={size} boxWidth={w} />
    </View>
  );
}
