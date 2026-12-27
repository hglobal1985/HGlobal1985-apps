/** 每秒加一的數字：傳統職業有好幾個時輪流出現。全站同一個時鐘，一起換；切到背景、開了「減少動態效果」就停。 */
import { useSyncExternalStore } from "react";
import { useReducedMotion } from "../theme/index.ts";

const EVERY = 1000;
const seeing = new Set<() => void>();
let turn = 0;
let timer: ReturnType<typeof setTimeout> | undefined;
const tick = () => {
  timer = undefined;
  if (!seeing.size) return;
  turn++;
  for (const f of seeing) f();
  timer = setTimeout(tick, EVERY);
};
const watch = (f: () => void) => {
  seeing.add(f);
  timer ??= setTimeout(tick, EVERY);
  return () => void seeing.delete(f);
};
const never = () => () => undefined;
/** on＝真的有東西要輪才開。 */
export function useTurn(on: boolean): number {
  const still = useReducedMotion();
  return useSyncExternalStore(on && !still ? watch : never, () => (on && !still ? turn : 0), () => 0);
}
