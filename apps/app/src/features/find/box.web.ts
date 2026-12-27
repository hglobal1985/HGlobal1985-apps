/** 這一塊有多寬多高（網頁版）：畫出來以前先量一次，之後大小真的變了才再量。keep＝先不要變（打字時鍵盤會把畫面擠矮，版面不可以跟著跳）。 */
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { HostInstance } from "react-native";
import type { Size } from "./box.ts";

export function useBox(keep: boolean) {
  const ref = useRef<HostInstance>(null);
  const [size, setSize] = useState<Size | null>(null);
  const still = useRef(keep);
  useEffect(() => {
    still.current = keep;
  }, [keep]);
  useLayoutEffect(() => {
    const el = ref.current as unknown as HTMLElement | null;
    if (!el) return;
    const read = (): void => {
      const [width, height] = [el.clientWidth, el.clientHeight];
      // 藏起來的時候量到 0；鍵盤開著時只看寬度。
      if (!width || !height) return;
      setSize((s) => (s && s.width === width && (s.height === height || still.current) ? s : { width, height }));
    };
    read();
    const eye = new ResizeObserver(read);
    eye.observe(el);
    return () => eye.disconnect();
  }, [keep]);
  return { ref, size, onLayout: undefined };
}
export type { Size } from "./box.ts";
