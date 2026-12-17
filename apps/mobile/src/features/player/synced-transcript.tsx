import { useEffect, useRef, useState, type ElementRef } from "react";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTheme } from "@/theme/theme";
import { space } from "@/theme/tokens";
import { AppText, Icon } from "@/ui";
import { engine } from "./engine";
import { useCaptions } from "./captions";
import { usePlayer } from "./use-player";

/**
 * 跟著播放時間走的逐字稿（杜杜龍 2026-12-17：聲音檔按播放後，預覽區變成同步逐字稿）。
 * 讀全站播放器目前這一軌的字幕（captions.ts，和 CC 字幕同一份資料）：正在唸的那一句變亮並自動捲到中間；點任何一句＝跳到那裡並開始播放（暫停中也會直接播）。文字置中。
 * 右下角「A−／A＋」放大、縮小字體（記在瀏覽器，下次沿用）。放在有固定高度的框裡使用。
 */
// 杜杜龍 2026-12-17：預設大小＝31（他截圖的大小），文字置中；往下可以縮三級、往上可以再放大兩級。
const SIZES = [18, 22, 26, 31, 36, 42];
const DEFAULT_SIZE = 3;
const KEY = "hglobal:learn:synced-font-px"; // 存的是字體大小本身（舊的鍵存第幾級，級距改過就不沿用）
const savedSize = (): number => {
  try {
    const i = SIZES.indexOf(Number(globalThis.localStorage?.getItem(KEY)));
    return i >= 0 ? i : DEFAULT_SIZE;
  } catch {
    return DEFAULT_SIZE;
  }
};

export function SyncedTranscript({ trackKey, empty }: { trackKey: string; /** 沒有逐字稿時顯示的說明。 */ empty: string }) {
  const { c } = useTheme();
  const s = usePlayer();
  const here = s.track?.key === trackKey;
  const cap = useCaptions(here ? s.track : null);
  const [size, setSize] = useState(savedSize);
  const scroller = useRef<ElementRef<typeof ScrollView>>(null);
  const ys = useRef<Record<number, number>>({});
  const boxH = useRef(0);
  const cues = cap.cues;
  // 目前唸到哪一句：最後一句「開始時間 ≤ 現在」的（兩句中間的空檔仍停在上一句）。
  let now = -1;
  if (here) {
    let lo = 0;
    let hi = cues.length - 1;
    while (lo <= hi) {
      const mid = (lo + hi) >> 1;
      if (cues[mid]!.s <= s.position) (now = mid), (lo = mid + 1);
      else hi = mid - 1;
    }
  }
  useEffect(() => {
    const y = ys.current[now];
    if (now >= 0 && y != null) scroller.current?.scrollTo({ y: Math.max(0, y - boxH.current / 2 + 20), animated: true });
  }, [now]);
  const step = (d: -1 | 1) =>
    setSize((v) => {
      const n = Math.min(SIZES.length - 1, Math.max(0, v + d));
      try {
        globalThis.localStorage?.setItem(KEY, String(SIZES[n]));
      } catch {
        /* 存不了就只在這次有效 */
      }
      return n;
    });
  const font = SIZES[size]!;
  return (
    <View style={{ flex: 1 }} onLayout={(e) => (boxH.current = e.nativeEvent.layout.height)}>
      {cues.length ? (
        <ScrollView ref={scroller} contentContainerStyle={{ padding: space.md, paddingBottom: 64, gap: 6 }}>
          {cues.map((q, i) => (
            <Pressable key={i} accessibilityRole="button" accessibilityLabel={`跳到這一句：${q.t}`} onLayout={(e) => (ys.current[i] = e.nativeEvent.layout.y)} onPress={() => (engine.seek(q.s), s.playing || engine.play())}>
              <AppText style={{ fontSize: font, lineHeight: font * 1.5, textAlign: "center", fontWeight: i === now ? "800" : "500", color: i === now ? c.accentText : c.textMuted }}>{q.t}</AppText>
            </Pressable>
          ))}
        </ScrollView>
      ) : (
        <View style={{ flex: 1, alignItems: "center", justifyContent: "center", padding: space.lg, gap: space.sm }}>
          <Icon name="document-text-outline" size={40} color={c.textMuted} />
          <AppText tone="muted" style={{ textAlign: "center" }}>{empty}</AppText>
        </View>
      )}
      {/* 右下角：放大、縮小字體 */}
      <View style={styles.font}>
        {([-1, 1] as const).map((d) => {
          const off = d < 0 ? size === 0 : size === SIZES.length - 1;
          return (
            <Pressable key={d} accessibilityRole="button" accessibilityLabel={d < 0 ? "縮小字體" : "放大字體"} accessibilityState={{ disabled: off }} disabled={off} onPress={() => step(d)} style={[styles.fontBtn, { backgroundColor: c.surface, borderColor: c.border, opacity: off ? 0.35 : 1 }]}>
              <AppText style={{ fontSize: d < 0 ? 14 : 19, fontWeight: "800", color: c.accentText }}>A</AppText>
              <Icon name={d < 0 ? "remove" : "add"} size={14} color={c.accentText} />
            </Pressable>
          );
        })}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  font: { position: "absolute", right: 8, bottom: 8, flexDirection: "row", gap: 8 },
  fontBtn: { width: 48, height: 44, borderRadius: 22, borderWidth: 1, flexDirection: "row", alignItems: "center", justifyContent: "center" },
});
