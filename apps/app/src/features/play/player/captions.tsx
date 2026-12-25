/**
 * 字幕：疊在影片下方（或上方，照自己調的）。每次打開影片、放大到全螢幕都是開著的；關掉只管這一次（杜杜龍 2026-12-20）。
 * 長相看 captions/style.ts。
 */
import { useEffect } from "react";
import { View } from "react-native";
import type { Cue } from "@shared/watch/course.ts";
import { useApi } from "@kit/data";
import { createStore } from "@kit/store";
import { CcLine } from "../captions/line.tsx";
import { ccStyle } from "../captions/look.ts";
import { cueAt } from "./cues.ts";
import { wide } from "./look.ts";
import { clock, playing } from "./store.ts";

export const cc = createStore({ on: true });
export const setCc = (on: boolean): void => cc.set({ on });

const NONE: readonly Cue[] = [];
export function useCues(): readonly Cue[] {
  const id = playing.use((n) => (n.track?.info?.captions ? n.track.info.lesson : null));
  return useApi<{ cues: Cue[] }>(id ? `/lessons/${encodeURIComponent(id)}/captions` : null, { fresh: 3600 }).data?.cues ?? NONE;
}

/** w、h＝播放器多大；gap＝影片上下留黑多高；lift＝控制列出現時讓開。 */
export function Captions({ w, h, gap, lift }: { w: number; h: number; gap: number; lift: boolean }) {
  const { on } = cc.use();
  const { pos } = ccStyle.use();
  const cues = useCues();
  const key = playing.use((n) => n.track?.key ?? "");
  const full = wide.use((x) => x !== "no");
  useEffect(() => setCc(true), [key, full]);
  const moved = playing.use((n) => n.moved && n.phase !== "ended");
  const i = clock.use((x) => (cues.length ? cueAt(cues, x.time) : -1));
  if (!on || !moved || i < 0) return null;
  return (
    <View style={{ position: "absolute", left: 12, right: 12, [pos]: Math.max(gap, 0) + (lift ? 56 : 10), alignItems: "center", pointerEvents: "none" }}>
      <CcLine text={cues[i]!.t} w={w} h={h} />
    </View>
  );
}
