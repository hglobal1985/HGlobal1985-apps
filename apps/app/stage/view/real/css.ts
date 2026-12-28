/**
 * 先畫的真內容的樣式。數字全部照 packages/kit 的元件；--tx 字、--ui 按鈕圖示、--sp 間距的放大倍數由 run/head.ts 決定，
 * 深色（.d）、橫的（.w）、簡單畫面（.e）也是，所以伺服器不用知道是誰的手機。顏色用 packages/skins/vars.ts 的變數，不寫色碼。
 */
import { CAMPUS_ART, COVER_SHADOW, sceneCss } from "../../../../../packages/kit/src/theme/cover-art.ts";

const T = (n: number, line: number, weight = 400) => `font-size:calc(${n}px*var(--tx,1));line-height:calc(${line}px*var(--tx,1));font-weight:${weight}`;
const S = (n: number) => `calc(${n}px*var(--sp,1))`;
const U = (n: number) => `calc(${n}px*var(--ui,1))`;
/** 內容放得下左右兩欄（packages/kit/src/theme/layout-core.ts 的 expanded：扣掉左邊 232 的分頁列還有 900；很矮的沒有分頁列）。 */
export const WIDE = "(min-width:1132px),(min-width:900px) and (max-height:519px)";

/** 兩頁都會用到的。放在內容前面，有真內容時灰色骨架就收起來。 */
export const REAL_CSS = `
.sk,.sh main:after,.o .gs{display:none!important}
.rl{--gu:${S(16)};position:relative;z-index:1;display:flex;flex-direction:column;gap:${S(14)};width:100%;max-width:calc(720px + 2*var(--gu));margin:0 auto;padding:${S(14)} var(--gu);overflow-wrap:break-word;animation:none}
.rl *,.pi *{margin:0}a{color:inherit;text-decoration:none}
.t0{${T(23, 31, 800)}}.t1{${T(20, 28, 700)}}.t2{${T(17, 24, 700)}}.t3{${T(16, 24, 700)}}.t4{${T(16, 24)}}.t5{${T(14, 20)}}.t6{${T(13, 18)}}.t7{${T(12, 16, 700)}}
.m{color:var(--mu)}.ac{color:var(--ac)}
.b .nb{display:none}.ft{overflow:hidden}.ft>div{display:flex;flex-wrap:wrap;row-gap:${S(4)};margin-left:calc(${S(-10)} - 1px)}.ft span{padding:0 ${S(10)};border-left:1px solid var(--ln);white-space:nowrap}.ft b{color:var(--ink)}.fw{display:flex;flex-wrap:wrap;align-items:center;column-gap:8px}.c1{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.c2,.c3,.c5{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2;overflow:hidden}.c3{-webkit-line-clamp:3}.c5{-webkit-line-clamp:5;white-space:pre-wrap}.b .c2{-webkit-line-clamp:4}.b .c3{-webkit-line-clamp:5}.b .c5{-webkit-line-clamp:7}
.i{flex:none;display:block;width:calc(var(--z)*1px*var(--ui,1));height:calc(var(--z)*1px*var(--ui,1));fill:currentColor}
.f{display:flex;align-items:center}.g{flex:1;min-width:0}
.cd{display:flex;flex-direction:column;gap:${S(8)};padding:${S(14)};border:1px solid var(--ln);border-radius:16px;background:var(--sf)}.cd.pc{gap:0;padding-top:${S(4)};padding-bottom:${S(4)}}
.lr{display:flex;align-items:center;gap:${S(12)};min-height:${U(64)};padding:${S(9)} ${S(4)}}.lr.de{min-height:${U(52)};padding:${S(6)} ${S(4)}}.lr.ln{border-bottom:1px solid var(--ln)}
.sq{flex:none;display:flex;align-items:center;justify-content:center;width:${U(40)};height:${U(40)};border-radius:12px;background:var(--as)}
.pb{align-self:stretch;height:calc(var(--z,8)*1px*var(--ui,1));border-radius:5px;background:var(--tk);overflow:hidden}.pb i{display:block;height:100%;border-radius:5px;background:var(--pc,var(--bt))}
.rg{position:relative;flex:none;display:flex;align-items:center;justify-content:center;width:calc(var(--z)*1px*var(--ui,1));height:calc(var(--z)*1px*var(--ui,1))}.rg>svg:first-child{position:absolute;inset:0;width:100%;height:100%}
.cv{position:relative;container-type:inline-size;aspect-ratio:16/9;overflow:hidden;background:var(--sm)}.cv>img,.pi>img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.rc{position:absolute;left:50%;top:50%;min-width:100%;min-height:100%;aspect-ratio:16/9;transform:translate(-50%,-50%);overflow:hidden}
.tc{position:absolute;inset:0;display:flex;align-items:center;justify-content:center;text-align:center;box-sizing:border-box;--ta:${sceneCss(CAMPUS_ART)};background:var(--ta),var(--g);color:#fff;text-shadow:${COVER_SHADOW};text-wrap:balance;font-weight:700;font-size:calc(var(--z)*1px*var(--ui,1));font-size:calc(var(--z)*1cqw);line-height:1.25}
.wh{position:absolute;top:0;right:0;padding:4px 10px;border-radius:0 0 0 10px;background:var(--rd);color:#fff;font-size:13px;line-height:18px}.wh.sm{padding:2px 7px;font-size:12px;line-height:16px}.wh.ov{background:rgba(0,0,0,.6)}
.dk{position:absolute;right:6px;padding:1px 6px;border-radius:6px;background:rgba(0,0,0,.66);color:#fff;font-size:12px;line-height:16px}
.lk{position:absolute;inset:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4px;padding:8px;background:rgba(0,0,0,.56);color:#fff;text-align:center}
.bn{display:flex;align-items:center;justify-content:center;gap:6px;min-height:${U(44)};padding:0 ${S(18)};border-radius:12px;background:var(--bt);color:#fff}
@media(min-width:600px){.rl{--gu:${S(24)};max-width:calc(760px + 2*var(--gu))}}
@media ${WIDE}{.rl{--gu:${S(32)};max-width:calc(880px + 2*var(--gu))}}
`;
export const HOME_CSS = `
.rl.wd{max-width:calc(720px + 2*var(--gu))}.ch{display:none}
.two,.two>div{display:flex;flex-direction:column;gap:${S(14)}}.two>div{display:contents}.o1{order:1}.o2{order:2}
.tr{flex:none;width:${U(88)};height:calc(107.36px*var(--ui,1))}.tr svg,.tg svg{display:block;width:100%;height:100%}.tg{flex:none;width:${U(66)};height:calc(80.52px*var(--ui,1))}
.wt{flex-shrink:1;padding:0 ${S(13)}}.wt.on{background:var(--as);color:var(--ac)}
.gd{display:flex;flex-direction:column;align-items:center;justify-content:center;min-width:${U(58)};padding:0 ${S(8)};border-radius:12px;background:var(--go);color:var(--gt)}.gd b{${T(20, 23, 700)}}
.hd{display:flex;align-items:center;gap:${S(8)};min-height:${U(56)};border-bottom:3px solid var(--ti);color:var(--ti)}.d .hd{border-color:var(--tn);color:var(--tn)}.hd>a{display:flex;align-items:center;min-height:${U(44)};margin-left:auto;padding-left:${S(8)};color:var(--mu)}
.cr{display:flex;gap:${S(12)};margin:0 calc(-1*var(--gu));padding:${S(12)} var(--gu) 6px;overflow:hidden}.cr>a{flex:none;width:${U(232)};border:1px solid var(--ln);border-radius:16px;background:var(--sf);overflow:hidden}.cr>a>div:last-child{display:flex;flex-direction:column;gap:2px;padding:${S(10)}}
.go{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}.go>div{padding:3px;border-radius:99px;background:var(--sf);box-shadow:0 2px 10px rgba(0,0,0,.35);color:var(--ac)}
.em0{display:flex;flex-direction:column;align-items:center;gap:${S(10)};padding:${S(18)} ${S(20)};text-align:center}.em0>span{display:flex;align-items:center;justify-content:center;width:${U(52)};height:${U(52)};border-radius:99px;background:var(--as);color:var(--ac)}.em0 .bn{min-height:${U(48)};margin-top:${S(6)}}
.ev{display:none}.e .ev{display:flex;align-items:center;gap:${S(10)};padding:${S(20)} ${S(14)};text-align:center}.ev>span{display:flex;align-items:center;justify-content:center;width:${U(96)};height:${U(96)};border-radius:99px;background:var(--bt);color:#fff}
.e .rl .no,.ey{display:none!important}.e .ey{display:flex!important}
@media(min-width:600px){.rl.wd{max-width:calc(960px + 2*var(--gu))}html:not(.b) .kw{flex-direction:row}html:not(.b) .kw>.cv{width:44%}html:not(.b) .kw>.f{flex:1;min-width:0;flex-direction:column;align-items:stretch;justify-content:center;gap:${S(10)}!important}html:not(.b) .kw .g{flex:none}}
@media ${WIDE}{.rl.wd{max-width:calc(1280px + 2*var(--gu))}.w .two{display:grid;grid-template-columns:minmax(0,1.15fr) minmax(0,1fr);gap:${S(16)};align-items:start}.w .two>div{display:flex}html.w:not(.b) .kw{flex-direction:column}html.w:not(.b) .kw>.cv{width:auto}html.w:not(.b) .kw>.f{flex:none;flex-direction:row;align-items:center;gap:${S(12)}!important}html.w:not(.b) .kw .g{flex:1}}
@media(hover:hover) and (pointer:fine){.cr{display:grid;grid-template-columns:repeat(auto-fill,minmax(232px,1fr));margin:0;padding:${S(12)} 0 0}.cr>a{width:auto}}
`;
/** 播放器那一格的大小（前半的黑底和後半的封面共用；和 features/play/player/place.ts 的 stageHeight 一樣）。 */
export const STAGE_CSS = `
.vd main{--pw:100vw;display:grid;grid-template:auto minmax(0,1fr)/minmax(0,1fr)}.s .vd main{--pw:calc(100vw - 232px)}
.pv{grid-area:1/1;position:relative;padding-top:env(safe-area-inset-top,0px);background:#000}.pi{position:relative;height:min(var(--v,calc(var(--pw)*9/16)),max(180px,var(--m,56)*1vh));overflow:hidden}
@supports(height:1dvh){.pi{height:min(var(--v,calc(var(--pw)*9/16)),max(180px,var(--m,56)*1dvh))}}
.pi .pt{position:absolute;top:2px;left:4px;right:4px;display:flex;justify-content:space-between;color:#fff}.sb1{flex:none;display:flex;align-items:center;justify-content:center;width:calc(48px*var(--ui,1));height:calc(48px*var(--ui,1))}
.vd .sk{grid-area:2/1}
@media ${WIDE}{.w .vd main{--pw:calc(100vw - 380px);grid-template-columns:minmax(0,1fr) 380px}.w.s .vd main{--pw:calc(100vw - 612px)}}
@media(min-width:1472px){.w.s .vd main{--pw:calc(100vw - 672px);grid-template-columns:minmax(0,1fr) 440px}}
`;
export const COURSE_CSS = `
.vd .rl{grid-area:2/1}.hz,.lz,.bz,.ls{display:flex;flex-direction:column;gap:${S(14)}}.lz,.ls{gap:${S(12)}}
.lo .pi{height:auto;display:flex;min-height:min(calc(var(--pw)*9/16),max(180px,56vh))}
.pv .in{object-fit:contain}.pv .fb{object-fit:contain;background:#01481A}.bl{position:absolute;inset:0;opacity:.6;filter:blur(24px);transform:scale(1.2)}.bl img{width:100%;height:100%;object-fit:cover}
.pt.rd .sb0{border-radius:99px;background:rgba(0,0,0,.35)}
.sd{position:absolute;inset:0;background:linear-gradient(rgba(0,0,0,.42),rgba(0,0,0,0) 32%,rgba(0,0,0,0) 52%,rgba(0,0,0,.72))}
.pl{position:absolute;inset:0;display:flex;align-items:center;justify-content:center}.pl .rg>div{display:flex;align-items:center;justify-content:center;box-sizing:border-box;width:86%;height:86%;padding-left:5px;border-radius:99px;background:#fff;color:var(--bt)}
.tm{position:absolute;left:14px;right:14px;bottom:2px;color:#fff;font-size:13px;line-height:16px;font-variant-numeric:tabular-nums;text-shadow:0 1px 3px rgba(0,0,0,.6)}.tm>div:first-child{display:flex;justify-content:space-between;margin-bottom:-6px}
.ln{position:relative;height:${U(40)}}.ln i{position:absolute;left:0;top:50%;height:6px;margin-top:-3px;border-radius:6px 0 0 6px;background:#F5C842}.ln:before{content:"";position:absolute;left:0;right:0;top:50%;height:6px;margin-top:-3px;border-radius:6px;background:rgba(255,255,255,.3)}.ln u{position:absolute;top:50%;width:28px;height:28px;margin:-14px 0 0 -14px}.ln svg{display:block;width:100%;height:100%}
.jm{position:relative;flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:${S(8)};padding:6px ${S(14)} ${S(12)};background:rgba(0,0,0,.62);color:#fff}.jt{display:flex;align-items:center;justify-content:center;gap:6px;min-height:44px;padding:0 ${U(48)}}.jt p{min-width:0}
.pr{display:flex;justify-content:center;gap:6px;max-width:100%}.pr b{padding:3px ${S(9)};border-radius:99px;background:var(--sm);color:var(--mu)}.pr .go2{background:var(--go);color:var(--gt)}
.bs{align-self:stretch;display:flex;justify-content:center;gap:10px}.bs>*{flex:1;max-width:260px;min-height:${U(48)};box-sizing:border-box;padding:4px ${S(18)};border:1px solid var(--rd);text-align:center}.vd .re{background:var(--rd);color:#fff}.vd .se{background:var(--sf);color:var(--ink);border-color:var(--ln)}.vd .wa{background:var(--sf);color:var(--dn)}.vd .of{background:var(--sf);color:var(--ink);border-color:var(--ln);opacity:.45}
.as{display:flex;gap:${S(8)}}.ak{flex:1;min-width:0;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;min-height:${U(58)};box-sizing:border-box;border:1px solid var(--ln);border-radius:12px;background:var(--sf);color:var(--ac)}.ak.on{border-color:var(--bt);background:var(--as)}
.sn{display:flex;flex-direction:column;gap:${S(12)}}.sn>.f{gap:${S(8)};min-height:${U(40)}}.cu{display:flex;align-items:center;justify-content:center;min-width:${U(24)};height:${U(24)};box-sizing:border-box;padding:0 8px;border-radius:24px;background:var(--sm);color:var(--mu)}.pe{gap:${S(12)};min-height:64px;padding:${S(6)} 0;box-sizing:border-box}.av{position:relative;flex:none;display:flex;align-items:center;justify-content:center;width:${U(48)};height:${U(48)};overflow:hidden;border-radius:99px;background:var(--as);color:var(--ac);font-weight:700;font-size:${U(20)}}.av img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.fz,.fz div,.fz b{display:flex;align-items:center;gap:${S(8)}}.fz div{flex:1;min-width:0;min-height:${U(50)};padding:0 ${S(14)};border:2px solid var(--ac);border-radius:12px;background:var(--sf)}.fz b{min-height:${U(48)};padding:4px ${S(18)};border:1px solid var(--ln);border-radius:12px;background:var(--sf)}
.sg0{display:flex;gap:3px;padding:3px;border-radius:12px;background:var(--sm)}.sg0 b{flex:1;display:flex;align-items:center;justify-content:center;gap:6px;min-height:${U(44)};border-radius:9px;font-size:calc(16px*var(--tx,1))}.sg0 u{min-width:${U(18)};height:${U(18)};box-sizing:border-box;padding:0 5px;border-radius:18px;background:var(--sm);color:var(--mu);font-size:calc(11px*var(--tx,1));line-height:${U(18)};text-align:center;text-decoration:none}.sg0 .sp0{font-size:min(calc(16px*var(--tx,1)),calc((100vw - 50px)/15 - 4.3px))}.sg0 .fi0:has(u){font-size:min(calc(16px*var(--tx,1)),calc((100vw - 50px)/10 - 19.5px))}.e .sg0 .sp0,.e .sg0 .fi0:has(u){font-size:calc(16px*var(--tx,1))}.e .sg0.w2{flex-wrap:wrap}.e .sg0.w2 b{flex:1 1 calc(50% - 3px)}.sg0 .li,.gr .sg0 .gi{background:var(--bt);color:#fff}.gr .sg0 .li{background:none;color:inherit}.gr .ls{visibility:hidden}.no0{opacity:.45}
.fh{gap:${S(8)};min-height:${U(52)};padding:${S(6)} 0;box-sizing:border-box}.fo{padding-bottom:${S(12)}}
.rw{display:flex;align-items:center;gap:${S(12)};padding:${S(8)} 0 ${S(8)} ${S(8)};border-radius:14px}.rw.on{background:var(--as)}.rw .sb1{margin:0 0 0 calc(-4px*var(--sp,1))}
@media ${WIDE}{.w .vd .rl{display:contents}.w .vd main{grid-template-rows:auto auto minmax(0,1fr)}.w .hz,.w .bz{grid-area:2/1;gap:${S(16)};padding:var(--gu) var(--gu) 0}.w .bz{grid-area:3/1;padding-top:${S(16)}}.w .lz{grid-area:1/2/4/3;padding:${S(12)}}.w .vd .sk{padding:${S(32)}}}
`;
