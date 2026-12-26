/**
 * YouTube 的外框怎麼擺，它自己的東西才看不到：課程、食譜、頻道的預覽都用這一份（純計算，測試看 tests/tube.test.ts）。
 *
 * 它的頭像、標題、複製連結、標誌、更多影片都貼著外框的上下邊，影片永遠在正中間。所以外框和影片一樣寬、上下各多留一段，
 * 多出來的由外面那一層裁掉：影片的大小和位置跟沒有加高時一樣。外框比影片寬的話，加高以後影片會跟著變大、被切掉，
 * 所以外面那一層一定要剛好是影片的大小（fitBox），比例要用它自己回報的（trueRatio）。
 * 裁不掉的只有正中間那顆暫停鈕，用我們自己的黑色按鈕蓋住（MARK_MS）。
 */
import { fitBox } from "./place.ts";

/** 上下各多留多少：它的東西最遠離邊 60 點，外框多大都一樣（2026-12-27 在真的 YouTube 上量 214～1440 寬）；大畫面再多留一點，舊版的「更多影片」比較高。和短影音（stage/view/css.ts）同一個數字。 */
const EDGE = { px: 72, part: 0.35 };
const PAD = `max(${EDGE.px}px, ${EDGE.part * 100}%)`;
/** 外框的樣式：放進剛好是影片大小、overflow: hidden 的那一層。用百分比，換大小、縮放動畫時不用重算。 */
export const TUBE = { position: "absolute", left: "0", width: "100%", top: `calc(-1 * ${PAD})`, height: `calc(100% + 2 * ${PAD})`, border: "0", pointerEvents: "none" } as const;
/** 露出原本的畫面：看得到、按得到它自己的按鈕（廣告的「略過」）。 */
export const BARE = { ...TUBE, top: "0", height: "100%", pointerEvents: "auto" } as const;

type Size = { w: number; h: number };
/** 在 area 這麼大的地方：影片多大（film）、外框多大（frame）。樣式照 TUBE 算出來的就是這兩個數字。 */
export function tubeSize(area: Size, ratio: number): { film: Size; frame: Size } {
  const film = fitBox(area.w, area.h, ratio);
  return { film, frame: { w: film.w, h: film.h + 2 * Math.max(EDGE.px, film.h * EDGE.part) } };
}

/** 同一件事用百分比說：影片在一格 room 比例的地方有多大、離左上角多遠（不知道那一格幾點寬的地方用；舊手機沒有 aspect-ratio）。 */
export function filmBox(ratio: number, room = 16 / 9): { width: string; height: string; left: string; top: string } {
  const [w, h] = [Math.min(1, ratio / room), Math.min(1, room / ratio)];
  const pct = (x: number) => `${Math.round(x * 1e4) / 100}%`;
  return { width: pct(w), height: pct(h), left: pct((1 - w) / 2), top: pct((1 - h) / 2) };
}

/** YouTube 回報的「影片在外框裡的位置」。 */
export type Rect = { width: number; height: number };
/** 影片真正的比例。它在影片動了以前一律先說 16:9，所以只有正在播的時候可以信；怪數字不採用。 */
export function trueRatio(r: Rect | undefined, playing: boolean): number | null {
  if (!playing || !r || !(r.width > 0) || !(r.height > 0)) return null;
  const x = r.width / r.height;
  return x > 0.3 && x < 4 ? x : null;
}

/** 開始播、接著播、跳到別的地方以後，它正中間那顆暫停鈕會出來多久（量到 3.9～4 秒，叫不掉）。 */
export const MARK_MS = 4300;
/** 叫它播，過這麼久一秒都沒走：多半在播廣告。不可以太短：真的 iPad 上從中間接著看，一半要 4.5 秒才動（docs/new/notes/watch.md），沒廣告也會跳出來。 */
export const SLOW_MS = 8000;
