import { useState, type ReactNode } from "react";
import { View } from "react-native";
import { flashText } from "@/ui/flash-notice";
import { CaptionText } from "./caption-text";
import { useCaptionStyle } from "./caption-style";

/**
 * 全螢幕檢視視窗（VideoViewer、儲存櫃的 YouTubeViewer）用的 CC 字幕（杜杜龍 2026-12-17：儲存櫃的影音也要有字幕）。
 * 規則和課程教材播放器同一套：後台「逐字稿批次設定」決定開不開放、預設開不開、字體大小；
 * 使用者自己按過 CC 鈕後記在瀏覽器（同一個鍵，課程與儲存櫃共用一個選擇）。
 */
export type ViewerCue = { s: number; e: number; t: string };
export type ViewerCaptions = { enabled: boolean; defaultOn: boolean; size: number; cues: ViewerCue[] };
const KEY = "hglobal:learn:cc";
const userChoice = (): boolean | null => {
  try {
    const v = globalThis.localStorage?.getItem(KEY);
    return v === "1" ? true : v === "0" ? false : null;
  } catch {
    return null;
  }
};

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
  const [picked, setPicked] = useState<boolean | null>(userChoice);
  if (!cap?.enabled) return { overlay: null };
  const has = cap.cues.length > 0;
  const on = picked ?? cap.defaultOn;
  const text = on && has ? cueAt(cap.cues, position) : "";
  const toggle = () => {
    const next = !on;
    try {
      globalThis.localStorage?.setItem(KEY, next ? "1" : "0");
    } catch {
      /* 存不了就只在這次有效 */
    }
    setPicked(next);
  };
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
