/**
 * 字幕：疊在影片下方。每次打開影片、放大到全螢幕都是開著的；關掉只管這一次。
 * 大小、顏色、字體照會員自己的設定（我的 → 設定 → 字幕），小的畫面自動縮成四分之三。
 */
import { View } from "react-native";
import type { Cue } from "@shared/watch/course.ts";
import { useApi } from "@kit/data";
import { createStore } from "@kit/store";
import { Text } from "@kit/ui";
import { cueAt } from "./cues.ts";
import { clock, playing } from "./store.ts";

export const cc = createStore({ on: true });
export const setCc = (on: boolean): void => cc.set({ on });

const NONE: readonly Cue[] = [];
export function useCues(): readonly Cue[] {
  const id = playing.use((n) => (n.track?.info?.captions ? n.track.info.lesson : null));
  return useApi<{ cues: Cue[] }>(id ? `/lessons/${encodeURIComponent(id)}/captions` : null, { fresh: 3600 }).data?.cues ?? NONE;
}

/** w、h＝播放器多大；gap＝影片下面留黑多高；lift＝控制列出現時往上讓。 */
export function Captions({ w, h, gap, lift }: { w: number; h: number; gap: number; lift: boolean }) {
  const { on } = cc.use();
  const cues = useCues();
  const moved = playing.use((n) => n.moved && n.phase !== "ended");
  const i = clock.use((x) => (cues.length ? cueAt(cues, x.time) : -1));
  if (!on || !moved || i < 0) return null;
  const size = 36 * (w < 600 && h > 240 ? 0.75 : w < 600 ? 0.62 : 1);
  return (
    <View style={{ position: "absolute", left: 12, right: 12, bottom: Math.max(gap, 0) + (lift ? 58 : 10), alignItems: "center", pointerEvents: "none" }}>
      <Text center fixed style={[{ fontSize: size, lineHeight: size * 1.15, fontWeight: "700", color: "#FFE14D" }, { WebkitTextStroke: `${Math.max(3, size / 8)}px #000`, paintOrder: "stroke fill", textShadow: "0 2px 6px rgba(0,0,0,.8)", textWrap: "balance" } as object]}>
        {cues[i]!.t}
      </Text>
    </View>
  );
}
