/** 這一塊有多寬多高（手機 App 版）。網頁版 box.web.ts 在畫出來以前就量好，不會先閃一下。 */
import { useRef, useState } from "react";
import type { HostInstance, LayoutChangeEvent } from "react-native";

export type Size = { width: number; height: number };
export function useBox(_keep: boolean) {
  const ref = useRef<HostInstance>(null);
  const [size, setSize] = useState<Size | null>(null);
  return { ref, size, onLayout: (e: LayoutChangeEvent) => setSize({ width: e.nativeEvent.layout.width, height: e.nativeEvent.layout.height }) };
}
