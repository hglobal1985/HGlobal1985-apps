/**
 * 「名稱那一塊」唯一的設定（杜杜龍 2026-12-29，每一頁都一樣）：
 *   第一排 一整排數字 → 第二排 系列＋日期時間→ 第三排 名稱 → 第四排 主辦＋地點；訂閱的鈴鐺在最上面兩排的右邊（杜杜龍 2026-12-30：往上移），名稱和主辦用滿整個寬度。
 * 每一排固定只有一行，放不下就寫「…」（名稱先縮小一點再「…」）；沒有資料的那一排不出現。指導單位不寫。
 * 第一排的數字例外：一定同一列、一定寫完整（杜杜龍 2026-12-30）：數字用手機內建的窄體字，放不下就整排縮小，不換行、不可以「…」。
 * 要改字的大小、鈴鐺、訂閱的寫法、數字的順序，只改這一個檔，下面三個地方一起變：
 *   App 的畫面（packages/kit/src/content/title-block.tsx）
 *   打開第一眼先畫的畫面（apps/app/stage/view/real/title.ts）
 *   短影音的訂閱鈕（apps/app/stage/view/reel.ts）
 */
import { count } from "./text.ts";

/** 名稱的字（大小、行高、粗細）和那一塊的間距。 */
export const TITLE = { size: 23, line: 31, weight: 800, gap: 4, inner: 3, fact: 7 } as const;
/** 名稱太長時最多縮到原本的幾成；再放不下才「…」。 */
export const TITLE_SHRINK = 0.8;
/** 第一排的數字最多縮到幾成：訂閱、點閱都破萬還是一列。 */
export const FACT_SHRINK = 0.55;
/** 統計數字的字體：各家手機、電腦內建的窄體，不用下載（杜杜龍 2026-12-30）。 */
export const NUMBER_FONT = '"Avenir Next Condensed", "HelveticaNeue-CondensedBold", "Roboto Condensed", "sans-serif-condensed", "Arial Narrow", "Bahnschrift Condensed", sans-serif';
/** 這一排統計大約幾個字寬：中文一個字算 1，窄體數字算 0.5，空白和小數點算 0.28。 */
export const factWidth = (list: readonly string[]): number => [...list.join("")].reduce((n, ch) => n + (ch.charCodeAt(0) > 0xff ? 1 : /[\s.,]/.test(ch) ? 0.28 : 0.5), 0);
/** 訂閱鈕：鈴鐺多大、整顆最小多大、訂閱了（實心）和還沒（空心）各用哪一個圖。 */
export const BELL = { icon: 28, box: 52, on: "notifications", off: "notifications-outline" } as const;
/** 鈴鐺比左邊那兩排字高：上下各往外推多少，名稱才不會被它往下頂開（杜杜龍 2026-12-30：行高間距太大）。 */
export const BELL_TUCK = { up: 5, down: 7 } as const;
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
/** 最上面那一排數字：固定這個順序、這個寫法，一項一格；沒有的、0 的不寫。 */
export function headFacts({ courses, lessons, materials, posters, minutes, views, viewWord = "觀看", fans }: HeadFacts): string[] {
  const n = (v: number | undefined, unit: string): string => (v ? `${count(v)} ${unit}` : "");
  return [n(courses, "門課"), n(lessons, "堂"), n(materials, "個教材"), n(posters, "張海報"), totalText(minutes ?? 0), n(views, `次${viewWord}`), n(fans, "人訂閱")].filter(Boolean);
}
/** 第四排「主辦＋地點」：主辦兩個以上寫「新竹中心等 3 個中心」（不都是中心的寫「等 3 個單位」）。hosts 是已經去掉數字代碼的名字。 */
export function hostLine(hosts: readonly string[], place = ""): string {
  const names = [...new Set(hosts.filter(Boolean))];
  const who = names.length > 1 ? `${names[0]}等 ${names.length} 個${names.every((n) => n.endsWith("中心")) ? "中心" : "單位"}` : (names[0] ?? "");
  return [who, place].filter(Boolean).join("・");
}
