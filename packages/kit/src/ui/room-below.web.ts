/**
 * 沒有捲動時，這一塊的最上面到畫面最下面有多高：要把東西剛好排進第一個畫面時用（中心的課表）。
 *   const at = useRef(null); const room = useRoomBelow(at); … <View ref={at}>
 * 和捲到哪裡沒有關係；上面的字換行、轉螢幕會重新算。還沒量到、不在捲動區裡是 null。
 */
import { type RefObject, useLayoutEffect, useState } from "react";
import type { HostInstance } from "react-native";

export function useRoomBelow(at: RefObject<HostInstance | null>): number | null {
  const [room, setRoom] = useState<number | null>(null);
  useLayoutEffect(() => {
    const el = at.current as unknown as HTMLElement | null;
    const box = el?.closest<HTMLElement>("[data-scroll]");
    if (!el || !box) return;
    const read = () => {
      // 用 offsetTop 一層一層加上去：正在跑進場動畫（往上浮）的時候量也不會差幾格。
      let top = 0;
      for (let n: HTMLElement | null = el; n && n !== box && box.contains(n); n = n.offsetParent as HTMLElement | null) top += n.offsetTop;
      if (box.clientHeight) setRoom(Math.round(box.clientHeight - top));
    };
    read();
    const watch = new ResizeObserver(read);
    watch.observe(box);
    if (box.firstElementChild) watch.observe(box.firstElementChild);
    return () => watch.disconnect();
  }, [at]);
  return room;
}
