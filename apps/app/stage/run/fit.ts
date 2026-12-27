/** App 的分頁列畫好了：舞台讓出位置，自己畫的那一條收起來；null＝佔滿整個畫面。 */
import type { Reel, ReelStage } from "../../../../packages/shared/src/stage.ts";
import { ratioOf } from "../view/reel.ts";
import type { Deck } from "./deck.ts";
import { cls } from "./dom.ts";

export function fitTo(root: HTMLElement, box: Parameters<ReelStage["fit"]>[0]): void {
  cls(root, "up", !!box);
  root.style.inset = box ? [box.top, box.right, box.bottom, box.left].map((n) => `${n}px`).join(" ") : "";
  if (box?.top) root.style.setProperty("--st", "0px");
  else root.style.removeProperty("--st");
}

/** 影片真的比例和原本以為的不一樣：記下來，附近的頁面一起改。回傳 true＝有改。 */
export function shaped(r: Reel, ratio: number, dk: Deck, reelAt: (i: number) => Reel | null): boolean {
  if (Math.abs(ratioOf(r) - ratio) < 0.02) return false;
  r.ratio = ratio;
  for (let i = dk.at() - 1; i <= dk.at() + 2; i++) {
    const pg = reelAt(i)?.id === r.id ? dk.page(i) : null;
    pg?.style.setProperty("--r", String(ratioOf(r)));
    cls(pg, "v", ratio < 1);
  }
  return true;
}
