/**
 * 「名稱那一塊」唯一的設定（杜杜龍 2026-12-29，照「安麗表揚大會」那一頁）：
 * 上面一行（系列、中心、分類）→ 名稱 → 時間地點 → 一整排數字；訂閱的鈴鐺在最右邊，下面寫「訂閱／已訂閱」。
 * 要改字的大小、鈴鐺、訂閱的寫法、數字的順序，只改這一個檔，下面三個地方一起變：
 *   App 的畫面（packages/kit/src/content/title-block.tsx）
 *   打開第一眼先畫的畫面（apps/app/stage/view/real/title.ts）
 *   短影音的訂閱鈕（apps/app/stage/view/reel.ts）
 */
import { count } from "./text.ts";

/** 名稱的字（大小、行高、粗細）和那一塊的間距。 */
export const TITLE = { size: 23, line: 31, weight: 800, gap: 6, inner: 4, fact: 7, noteIcon: 18 } as const;
/** 訂閱鈕：鈴鐺多大、整顆最小多大、訂閱了（實心）和還沒（空心）各用哪一個圖。 */
export const BELL = { icon: 28, box: 52, on: "notifications", off: "notifications-outline" } as const;
/** 鈴鐺下面的小字。 */
export const bellWord = (on: boolean): string => (on ? "已訂閱" : "訂閱");
/** 念給看不到的人聽的：按下去會怎樣。 */
export const bellSay = (on: boolean): string => (on ? "取消訂閱" : "訂閱");

/** 整門課大約幾小時（半小時為單位）。 */
export function totalText(minutes: number): string {
  if (minutes < 60) return minutes > 0 ? `約 ${minutes} 分鐘` : "";
  const h = Math.round(minutes / 30) / 2;
  return `約 ${h} 小時`;
}
/** 「約 32 分鐘」切成字和數字；單數的是數字（畫粗一點）。 */
export const numbersIn = (text: string): string[] => text.split(/([\d.,]+)/);

export type HeadFacts = {
  /** 幾門課（品牌）。 */
  courses?: number;
  /** 幾堂（課程、系列）。 */
  lessons?: number;
  /** 幾個教材（品牌、中心）。 */
  materials?: number;
  posters?: number;
  /** 總共幾分鐘。 */
  minutes?: number;
  views?: number;
  /** 不是看影片的頁（中心）寫「點閱」。 */
  viewWord?: "觀看" | "點閱";
  /** 幾人訂閱。 */
  fans?: number;
};
/** 名稱下面那一排數字：固定這個順序、這個寫法，一項一格；沒有的、0 的不寫。 */
export function headFacts({ courses, lessons, materials, posters, minutes, views, viewWord = "觀看", fans }: HeadFacts): string[] {
  const n = (v: number | undefined, unit: string): string => (v ? `${count(v)} ${unit}` : "");
  return [n(courses, "門課"), n(lessons, "堂"), n(materials, "個教材"), n(posters, "張海報"), totalText(minutes ?? 0), n(views, `次${viewWord}`), n(fans, "人訂閱")].filter(Boolean);
}
