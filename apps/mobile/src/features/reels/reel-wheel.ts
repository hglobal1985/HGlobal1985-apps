import { useEffect, useRef } from "react";
import { Platform } from "react-native";
import { newWheelGate, wheelStep } from "./reel-wheel-step";

/**
 * 電腦版滾輪接管：瀏覽器自己的捲動加吸附，滾得快時會一次越過好幾頁（scroll-snap-stop 對滾輪不可靠），
 * 所以滾輪事件一律攔下，自己決定換一支。手機觸控不經過這裡（照舊用吸附）。
 */
export function useOneWheel(node: () => HTMLElement | null, ready: boolean, step: (d: 1 | -1) => void) {
  const fn = useRef(step);
  fn.current = step;
  const get = useRef(node);
  get.current = node;
  useEffect(() => {
    if (Platform.OS !== "web" || !ready) return;
    const el = get.current();
    if (!el?.addEventListener) return;
    const gate = newWheelGate();
    const on = (e: WheelEvent) => {
      if (e.ctrlKey) return; // 縮放畫面
      e.preventDefault();
      if (Math.abs(e.deltaX) > Math.abs(e.deltaY)) return;
      const d = wheelStep(gate, e.deltaMode === 1 ? e.deltaY * 16 : e.deltaMode === 2 ? e.deltaY * 400 : e.deltaY, e.timeStamp); // 用事件發生的時間，不用處理到的時間：換支時畫面忙一下，處理會晚到，會誤以為滾輪停過
      if (d) fn.current(d);
    };
    el.addEventListener("wheel", on, { passive: false });
    return () => el.removeEventListener("wheel", on);
  }, [ready]);
}
