/** 把「台北 101 煙火夜」會動的樣式放進網頁（只放一次）。怎麼動寫在 ../moves.ts。 */
import { NYE_MOVES } from "../moves.ts";

if (typeof document !== "undefined" && !document.getElementById("hg-nye")) {
  const tag = document.createElement("style");
  tag.id = "hg-nye";
  tag.textContent = NYE_MOVES;
  document.head.append(tag);
}
