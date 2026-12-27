/** 自動套色：伺服器先畫的那一層。一般的顏色由 vars.ts 換，這裡只有整頁換底的那幾個地方；沒有自己畫的小東西。 */
import type { SkinColors } from "../colors.ts";
import type { StageSkin } from "../stage.ts";

export function autoStage(id: string, x: SkinColors): StageSkin {
  const me = `[data-skin=${id}]`;
  const sky = `linear-gradient(${x.sky[0]},${x.sky[1]} 60%,${x.sky[2]})`;
  return {
    files: {},
    css: `
${me} .nv u{background:#fff;color:#B3261E}
.s${me} .nv{--ink:#fff;--ac:#fff;border-right:0;background:var(--g)}
${me} .pg.gd{background:${sky}}${me} .pg.gd a{box-shadow:0 0 0 2px #ffffff2b}
${me} .nt{--pc:${x.spark};background:${sky};color:#fff}${me} .nt .m{color:#fff}
${me} .pm{background:${sky};color:#fff}${me} .pm .cl{opacity:.25}${me} .pm u{background:${x.spark};box-shadow:0 0 0 calc(18*var(--s)) ${x.spark}33}
${me} .pm .hl path{fill:${x.hills[0]}}${me} .pm .hl path+path{fill:${x.hills[1]}}
${me} .go2 button{background:#fff;color:${x.plain.main}}${me} .go2 small{color:#fff}
${me} .sg.lt .tb{color:#fff}${me} .sg.lt .tb .on:after{background:#fff}
`,
  };
}
