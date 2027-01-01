/** 把「賀新年」會動的樣式放進網頁（只放一次）。怎麼動寫在 ../moves.ts。 */
import { CNY_MOVES } from "../moves.ts";

if (typeof document !== "undefined" && !document.getElementById("hg-cny")) {
  const tag = document.createElement("style");
  tag.id = "hg-cny";
  tag.textContent = CNY_MOVES;
  document.head.append(tag);
}
