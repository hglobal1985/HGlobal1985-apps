/** 整個舞台的樣式接在一起。單獨一個檔：舞台程式引用畫面函式時，才不會把樣式也包進去（樣式已經在網頁的 <style> 裡）。 */
import { varsCss } from "../../../../packages/skins/vars.ts";
import { BUG_CSS, NAV_CSS, STAGE_CSS, WIDE_CSS } from "./css.ts";
import { INSERT_CSS } from "./insert.ts";
import { PROMO_CSS } from "./promo.ts";

/** 經典校園的顏色變數；別款佈景的由 packages/skins/stage.ts 接在後面蓋過去。 */
export const ROOT_CSS = varsCss("classic");
export const CSS = ROOT_CSS + STAGE_CSS + INSERT_CSS + PROMO_CSS + NAV_CSS + BUG_CSS + WIDE_CSS;
