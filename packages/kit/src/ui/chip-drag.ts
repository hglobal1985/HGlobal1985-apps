/** 膠囊標籤長按拖曳：只有網頁版有；手機 App 版用左右鍵的按鈕（chip-sort.tsx）。 */
import type { RefObject } from "react";
import type { DragBox } from "./drag-types.ts";

export const canDragChips = false;
export function useChipDrag(_box: RefObject<DragBox>, _drop: (from: number, to: number) => void, _off: boolean): void {}
