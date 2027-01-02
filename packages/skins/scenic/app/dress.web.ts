/** 把風景款會動的樣式放進網頁（九款共用，只放一次）。怎麼動寫在 ../moves.ts。 */
import { MOVES } from "../moves.ts";

if (typeof document !== "undefined" && !document.getElementById("hg-scenic")) {
  const tag = document.createElement("style");
  tag.id = "hg-scenic";
  tag.textContent = MOVES;
  document.head.append(tag);
}
