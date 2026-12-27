/** 自動套色：伺服器先畫的那一層。只換顏色和漸層，沒有自己畫的小東西。 */
import type { SkinColors } from "../colors.ts";
import type { StageSkin } from "../stage.ts";

export function autoStage(id: string, x: SkinColors): StageSkin {
  const [me, dk] = [`[data-skin=${id}]`, `.d[data-skin=${id}]`];
  const paint = (c: SkinColors["light"]): string => `--bg:${c.background};--ln:${c.border};--tk:${c.track ?? c.border}${c.surface ? `;--sf:${c.surface}` : ""}${c.surfaceMuted ? `;--sm:${c.surfaceMuted};--kb:${c.surfaceMuted}` : ""}`;
  const sky = `linear-gradient(${x.sky[0]},${x.sky[1]} 60%,${x.sky[2]})`;
  return {
    files: {},
    css: `
${me} .nv{--g:${x.light.navBar}}${dk} .nv{--g:${x.dark.navBar}}
${me} .nv u{background:#fff;color:#B3261E}
.s${me} .nv{--ink:#fff;--ac:#fff;border-right:0;background:var(--g)}.s${dk} .nv{--ink:#fff;--ac:#fff;background:var(--g)}
${me} .sh{${paint(x.light)}}${dk} .sh{${paint(x.dark)}}
${me} .pg.gd{background:${sky}}${me} .pg.gd a{box-shadow:0 0 0 2px #ffffff2b}
${me} .nt{--pc:${x.spark};background:${sky};color:#fff}${me} .nt .m{color:#fff}
${me} .pm{background:${sky};color:#fff}${me} .pm .cl{opacity:.25}${me} .pm u{background:${x.spark};box-shadow:0 0 0 calc(18*var(--s)) ${x.spark}33}
${me} .pm .hl path{fill:${x.hills[0]}}${me} .pm .hl path+path{fill:${x.hills[1]}}
${me} .go2 button{background:#fff;color:${x.plain.main}}${me} .go2 small{color:#fff}
${me} .sg.lt .tb{color:#fff}${me} .sg.lt .tb .on:after{background:#fff}
${me} .hd{--g:${x.light.navBar}}${dk} .hd{--g:${x.dark.navBar}}
`,
  };
}
