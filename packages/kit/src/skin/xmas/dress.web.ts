/** 把「雪夜耶誕」會動的樣式放進網頁（只放一次）。怎麼動寫在 packages/shared/src/skins/xmas-moves.ts。 */
import { XMAS_HAT_ON, XMAS_MOVES } from "../../../../shared/src/skins/xmas-moves.ts";

if (typeof document !== "undefined" && !document.getElementById("hg-xmas")) {
  const tag = document.createElement("style");
  tag.id = "hg-xmas";
  tag.textContent = XMAS_MOVES + XMAS_HAT_ON;
  document.head.append(tag);
}
