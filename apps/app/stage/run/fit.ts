/** App 的分頁列畫好了：舞台讓出位置，自己畫的那一條收起來；null＝佔滿整個畫面。 */
import type { ReelStage } from "../../../../packages/shared/src/stage.ts";
import { cls } from "./dom.ts";

export function fitTo(root: HTMLElement, box: Parameters<ReelStage["fit"]>[0]): void {
  cls(root, "up", !!box);
  root.style.inset = box ? [box.top, box.right, box.bottom, box.left].map((n) => `${n}px`).join(" ") : "";
  if (box?.top) root.style.setProperty("--st", "0px");
  else root.style.removeProperty("--st");
}
