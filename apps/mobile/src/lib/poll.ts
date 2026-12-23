import { useCallback, useRef } from "react";
import { useFocusEffect } from "expo-router";

/** 後台頁面自動更新最少隔幾秒（杜杜龍 2026-12-24「至少隔 15 秒，在背景時停止」）。 */
export const POLL_MIN = 15_000;
const hidden = () => typeof document !== "undefined" && document.visibilityState !== "visible";

/**
 * 頁面自動更新的唯一寫法：最少隔 15 秒；切到別的 App／別的分頁、或被別的頁面蓋住時完全停止，不會有任何請求。
 * 回到畫面時，如果已經隔了夠久就馬上更新一次。on＝false 時不更新。
 */
export function usePoll(fn: () => void, on = true, every = POLL_MIN): void {
  const run = useRef(fn);
  run.current = fn;
  const last = useRef(Date.now());
  useFocusEffect(
    useCallback(() => {
      if (!on) return;
      const gap = Math.max(POLL_MIN, every);
      let t: ReturnType<typeof setInterval> | undefined;
      const go = () => {
        last.current = Date.now();
        run.current();
      };
      const start = () => {
        if (t) clearInterval(t);
        t = undefined;
        if (hidden()) return;
        if (Date.now() - last.current >= gap) go();
        t = setInterval(go, gap);
      };
      start();
      if (typeof document === "undefined") return () => t && clearInterval(t);
      document.addEventListener("visibilitychange", start);
      return () => {
        if (t) clearInterval(t);
        document.removeEventListener("visibilitychange", start);
      };
    }, [on, every]),
  );
}
