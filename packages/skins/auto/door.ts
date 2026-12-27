/** 自動套色：登入頁。只有天空、太陽和兩層山坡。那一頁不准在標籤裡直接寫樣式，全部寫在 css。 */
import type { SkinColors } from "../colors.ts";
import type { Door } from "../door.ts";

export const autoDoor = (x: SkinColors): Door => ({
  html: '<div class="ad" aria-hidden="true"><u></u><svg viewBox="0 0 400 120" preserveAspectRatio="none"><path d="M0 60Q100 10 210 50T400 40V120H0Z"/><path d="M0 90Q120 50 230 84T400 78V120H0Z"/></svg></div>',
  css: `:root{color-scheme:dark;--bg:${x.sky[0]};--card:#ffffff1c;--soft:#ffffff26;--line:#ffffff55;--text:#FFFFFF;--dim:#FFFFFFD9;--main:${x.plain.main};--link:#FFE08A;--red:#FFB4AE}
html{background:${x.sky[0]}}body{background:linear-gradient(${x.sky[0]},${x.sky[1]} 60%,${x.sky[2]}) fixed;min-height:100vh}
main{position:relative;z-index:1;padding-bottom:150px}main.wide{padding-bottom:28px}
.btn:not(.plain):not(.line):not(.apple):not(.google){box-shadow:0 0 0 3px #ffffff2e}
.ad{position:fixed;inset:0;overflow:hidden;pointer-events:none;z-index:0}.ad u{position:absolute;right:26px;top:30px;width:54px;height:54px;border-radius:50%;background:${x.spark};box-shadow:0 0 0 14px ${x.spark}33}
.ad svg{position:absolute;left:0;bottom:0;width:100%;height:120px}.ad path{fill:${x.hills[0]}}.ad path+path{fill:${x.hills[1]}}`,
});
