/** 滑動列的規則和型別（網頁版、App 版共用；不碰畫面，測試看 tests/slide-row.test.ts）。 */
import type { ReactNode } from "react";
import type { IconName } from "./icon";

export type SlideRowProps = {
  /** 這一列是誰：給讀螢幕的人聽，「⋯」會念成「小明的工具」。 */
  name: string;
  /** 工具列有幾顆：用來算每一顆多寬。 */
  count: number;
  /** 左邊留多寬不蓋住（頭像），看得出是哪一列；放不下時自動蓋滿整列。 */
  keep?: number;
  /** 工具列，打開才畫。通常放 `<SlideTools acts={…} />`；close＝收起來。 */
  tools: (close: () => void) => ReactNode;
  /** 原本那一列。長按要做同一件事，就把 open 交給它。 */
  children: (open: () => void) => ReactNode;
};
export type SlideAct = { key: string; label: string; icon: IconName; /** 已經在裡面、已經開著。 */ on?: boolean; /** 不能按的原因：照樣看得到，按了就說原因。 */ why?: string; onPress: () => void };

/** 左邊緣這麼寬不接：iPhone 從那裡往右滑是「回上一頁」。 */
export const EDGE = 24;
/** 每一顆最少要這麼寬手指才按得到。 */
const CELL = 48;
/** 滑多遠放手就打開（或收起）。 */
const FAR = 56;
/** 滑得夠快（每毫秒幾點）也算。 */
const FAST = 0.4;

/** 手指走了這麼多，是不是在左右滑：直的比較多就讓畫面捲動。null＝還看不出來。 */
export function isSlide(dx: number, dy: number): boolean | null {
  if (Math.hypot(dx, dy) < 10) return null;
  return Math.abs(dx) > Math.abs(dy) * 1.4;
}
/** 放手以後算不算數。 */
export const goesOn = (dx: number, ms: number): boolean => Math.abs(dx) > FAR || (Math.abs(dx) > 20 && Math.abs(dx) / Math.max(1, ms) > FAST);
/** 工具列從哪裡開始、每一顆多寬。 */
export function slideFit(width: number, keep: number, count: number): { left: number; cell: number } {
  const left = (width - keep) / count >= CELL ? keep : 0;
  return { left, cell: (width - left) / count };
}
/** 兩個字的名稱在這麼寬的格子裡最大可以多大。 */
export const labelSize = (want: number, cell: number, letters: number): number => Math.min(want, Math.floor((cell - 6) / Math.max(1, letters)));
