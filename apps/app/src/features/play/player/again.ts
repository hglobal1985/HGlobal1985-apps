/** 重新整理、主畫面的 App 被手機收掉再打開：播放器放回同一支、同一秒，停著等他按，不可以自己播起來。 */
import { useEffect } from "react";
import { keepStay, takeStay } from "@kit/layers";
import { clock, type Left, player, playing } from "./store.ts";

/** reels＝打開的是短影音：那一頁沒有這個播放器，不用放回來。 */
export function useAgain(reels: boolean): void {
  useEffect(() => {
    const left = takeStay<Left>("player");
    if (left && !reels) void player.back(left);
    return keepStay("player", (): Left | null => {
      const { on, phase, track } = playing.get();
      return on && track?.info && phase !== "ended" && phase !== "bad" ? { id: track.info.lesson, on: track.info.course, sec: clock.get().time, listen: track.listen } : null;
    });
    // 只在播放器剛載好時放回一次。
    // eslint-disable-next-line hooks/exhaustive-deps
  }, []);
}
