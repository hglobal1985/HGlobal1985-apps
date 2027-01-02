/**
 * 舞台的樣式。長相照杜杜龍看過的樣品「經典校園」；數字的意思寫在旁邊。
 *
 * 為什麼用「容器單位」算影片框：封面（在每一頁裡）和播放器（只有兩個，跟著換位置）要套同一個公式，
 * 切換時才不會跳；伺服器先畫的時候也不知道手機多大，全部交給樣式算。
 * 舊手機（iOS 15）沒有容器單位，由小程式把 --cw、--ch 換成點數（run/main.ts 的 units）。
 *
 * <html> 上的記號由開頭小程式（run/head.ts）決定，在畫出第一個畫面之前就有：
 *   w 橫著的版面（左影片、右文字）、s 分頁列放左邊、d 深色、e 簡單畫面；--tx 字放大幾倍、--ui 按鈕圖示幾倍、--sp 間距幾倍。
 *
 * 顏色一律用 <html> 上的變數（packages/skins/vars.ts，每一款佈景一組）：--g 主選單、--ac 主色的字、--bt 主色填滿、--m 疊在影片上的主色…。
 * 只有「影片上面」的黑、白、金黃色可以直接寫，每一款佈景都一樣。
 */
export const FONT = '-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif';

/**
 * 疊放順序（.pg 的 z-index 和 will-change 不可以拿掉）：播放器在下面，封面、字、按鈕整頁一層蓋在上面。
 * 2026-12-26 iPhone 模擬器拍到：剛換過去的 YouTube 外框會先跑到最上面半秒，黑黑一塊蓋住封面和半個讚，層次排得再對都一樣。
 * 所以影片真的動了（.pl.on）才看得到播放器；不是 0 也不用 visibility，瀏覽器才不會當成藏起來、不准它自己播。
 */

/** 五個分頁：舞台、伺服器先畫的外框、App（packages/kit/src/skin/classic/nav.tsx）三邊長一樣；改一邊要改另一邊。 */
export const NAV_CSS = `
.nv{position:absolute;z-index:20;left:0;right:0;bottom:0;background:var(--g);padding-bottom:env(safe-area-inset-bottom,0px);box-shadow:0 -3px 12px #23232326}
.nv div{display:flex}
.nv a{position:relative;flex:1;height:calc(66px*var(--nb,1));display:flex;flex-direction:column;align-items:center;justify-content:center;gap:2px;color:#fff;font:700 calc(12px*var(--nt,1))/calc(16px*var(--nt,1)) ${FONT};text-decoration:none;white-space:nowrap;transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.nv a:active{transform:scale(.955)}
.nv svg{display:block;width:calc(26px*var(--nb,1));height:calc(26px*var(--nb,1));position:relative}
.nv span{position:relative}
.nv u{position:absolute;z-index:1;left:56%;top:4px;min-width:calc(18px*var(--np,1));height:calc(18px*var(--np,1));border-radius:99px;background:var(--rd);color:#fff;font-size:calc(11px*var(--np,1));line-height:calc(18px*var(--np,1));text-align:center;text-decoration:none;padding:0 5px;box-sizing:border-box}
.nv u:empty,.nv p,.nv i{display:none}
.nv .on{color:var(--pt)}
.nv .on:before{content:"";position:absolute;inset:5px 8px;border-radius:14px;background:var(--pl);animation:pil .45s cubic-bezier(.3,1.7,.5,1)}
@keyframes pil{from{transform:scale(.6);opacity:.3}}
.nv.in .on:after{content:"";position:absolute;top:3px;right:5px;width:calc(21px*var(--np,1));height:calc(21px*var(--np,1));box-sizing:border-box;border:2px solid var(--g);border-radius:99px;background:#fff var(--bk) center/calc(12px*var(--np,1)) no-repeat}
.s .nv{top:0;right:auto;width:232px;box-sizing:border-box;background:var(--sf);border-right:1px solid var(--ln);box-shadow:none;padding:calc(env(safe-area-inset-top,0px) + 14px*var(--sp,1)) calc(12px*var(--sp,1)) 0}
.s .nv p{display:flex;align-items:center;gap:calc(10px*var(--sp,1));margin:0;padding:0 calc(6px*var(--sp,1)) calc(18px*var(--sp,1));color:var(--ink);font:700 min(calc(17px*var(--tx,1)),calc((231px - 46px*var(--sp,1) - 38px*var(--ui,1))/6))/1.4 ${FONT};white-space:nowrap}
.nv img{flex:none;width:calc(38px*var(--ui,1));height:calc(38px*var(--ui,1));border-radius:24%}
.s .nv div{flex-direction:column;gap:calc(4px*var(--sp,1))}
.s .nv a{flex:none;flex-direction:row;justify-content:flex-start;gap:calc(12px*var(--sp,1));height:calc(50px*var(--nb,1));padding:0 calc(12px*var(--sp,1));border-radius:14px;color:var(--ink);font-size:calc(16px*var(--nt,1))}
.s .nv a svg{width:calc(24px*var(--nb,1));height:calc(24px*var(--nb,1));color:var(--ac)}
.s .nv a:active{transform:scale(.985)}
.s .nv .on,.s .nv .on svg{color:var(--pt)}.s .nv .on:before{inset:0;animation:none}.s .nv.in .on:after{position:relative;inset:auto;order:4;margin-left:auto;width:calc(18px*var(--np,1));height:calc(18px*var(--np,1));border:0;background:var(--bp) center/100% no-repeat}
.s .nv u{position:relative;left:auto;top:auto;order:3;margin-left:auto}
`;

/** 讀取中的小瓢蟲（全站同一隻）。 */
export const BUG_CSS = `
.bug{display:block;overflow:visible}
.bug .f{transform-box:fill-box;transform-origin:50% 50%;animation:bgh 1.6s ease-in-out infinite}
@keyframes bgh{0%,100%{transform:rotate(-8deg)}25%{transform:translate(4px,-5px) rotate(6deg)}50%{transform:translate(0,-2px) rotate(10deg)}75%{transform:translate(-4px,-6px) rotate(-6deg)}}
.bug .e{transform-box:view-box;transform-origin:32px 24px;animation:bgr .5s ease-in-out infinite}.bug .e.l{animation-name:bgl}
@keyframes bgl{50%{transform:rotate(42deg)}}@keyframes bgr{50%{transform:rotate(-42deg)}}
@media(prefers-reduced-motion:reduce){.bug *{animation:none!important}}
`;

export const STAGE_CSS = `
.sg{--hb:calc(56px*var(--ui,1));--rt:8px;--tb:56px;--cw:1cqw;--ch:1cqh;--nav:calc(66px*var(--nb,1) + env(safe-area-inset-bottom,0px));--st:env(safe-area-inset-top,0px);--fs:min(var(--tx,1),1.6);--pw:0px;--sw:0px;position:fixed;z-index:5;inset:0;overflow:hidden;background:#101512;color:#fff;font:400 14px/1.45 ${FONT};touch-action:none;overscroll-behavior:none;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;-webkit-tap-highlight-color:transparent;-webkit-text-size-adjust:100%}
.sg[hidden],.sg.up .nv{display:none}
.sg.bk{z-index:-1}
.sg *{box-sizing:border-box}
.sg button,.sg a{font:inherit;color:inherit;background:none;border:0;padding:0;margin:0;text-align:inherit;text-decoration:none;cursor:pointer;touch-action:none;-webkit-user-drag:none}
.sg svg{display:block;width:100%;height:100%}
.sg img{-webkit-user-drag:none;pointer-events:none}
.am{position:absolute;inset:-60px;opacity:0;transition:opacity .35s;background-position:center;background-size:cover}
.am.on{opacity:1}
i.am{filter:blur(34px) saturate(1.45) brightness(.78)}
canvas.am{width:calc(100% + 120px);height:calc(100% + 120px);filter:brightness(.78)}
.ar{position:absolute;left:var(--sw);right:0;top:0;bottom:var(--nav);container-type:size}
.dk{position:absolute;inset:0;will-change:transform}
.dk.go{transition:transform .19s cubic-bezier(.2,.75,.25,1)}
.fx{--aw:calc(100*var(--cw) - var(--pw));--fw:min(100*var(--cw),52*var(--ch)*var(--r));--fh:calc(var(--fw)/var(--r));--ft:max(calc(var(--st) + var(--hb) + var(--rt) + var(--tb)),36*var(--ch) - var(--fh)/2)}
.fx.v{--fw:min(100*var(--cw),100*var(--ch)*var(--r));--ft:calc((100*var(--ch) + var(--st) + var(--hb) - var(--fh))/2)}
.pg{position:absolute;z-index:3;will-change:transform;left:0;top:calc(var(--i)*100*var(--ch));width:calc(100*var(--cw));height:calc(100*var(--ch))}
.pl,.ps{position:absolute;left:calc((var(--aw) - var(--fw))/2);width:var(--fw);height:var(--fh);overflow:hidden;background:#0000}
.pl{z-index:2;top:calc(var(--i)*100*var(--ch) + var(--ft))}
.pl iframe,.pl video{position:absolute;left:0;top:0;width:100%;height:100%;border:0;pointer-events:none;background:#0000;object-fit:contain;opacity:.01}
.pl.on iframe,.pl.on video{opacity:1}
.pl iframe{--pad:max(72px,35*var(--fh)/100);top:calc(-1*var(--pad));height:calc(100% + 2*var(--pad))}
.ps{z-index:3;top:var(--ft);background:#0004 center/cover;transition:opacity .16s linear}
.ps img{position:absolute;inset:0;width:100%;height:100%;object-fit:cover}
.ps.off{opacity:0}
.vl{position:absolute;inset:0;z-index:4;pointer-events:none;background:linear-gradient(#0008,#0002 18%,#0000 48%,#0008 80%,#000b)}
.sd,.tx,.cp{z-index:5}
.sd{position:absolute;right:8px;bottom:44px;display:flex;flex-direction:column;gap:8px}
.sd button{width:56px;display:flex;flex-direction:column;align-items:center;gap:1px;font-size:calc(12px*var(--fs));font-weight:700;line-height:1.4;text-shadow:0 1px 3px #000;transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.sd span{min-height:1.4em}
.sd button:active,.fu:active,.sb:active,.tr button:active{transform:scale(.93)}
.sd i{width:48px;height:46px;padding:7px;filter:drop-shadow(0 1px 3px #0009)}
.sd .on i{color:#F5C842}
.sd .on i.pop{animation:pop .42s cubic-bezier(.3,1.7,.5,1)}
@keyframes pop{0%{transform:scale(.6)}55%{transform:scale(1.28)}}
.sd .wt i{animation:wt .7s ease-in-out infinite alternate}@keyframes wt{to{opacity:.35}}
.tx{position:absolute;left:16px;right:80px;bottom:34px;display:flex;flex-direction:column;align-items:flex-start;gap:9px;text-shadow:0 1px 4px #000c}
.ow{display:flex;align-items:center;gap:10px;align-self:stretch;max-width:100%}
.av{flex:none;width:38px;height:38px;border-radius:50%;overflow:hidden;background:var(--m);box-shadow:0 0 0 1.5px #fffc;display:grid;place-items:center;font-weight:700}
.av img{width:100%;height:100%;object-fit:cover;display:block}
.nm{min-width:0}
.nm b,.nm small{display:block;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.nm b{font-size:calc(15px*var(--fs));font-weight:700;line-height:1.3}
.nm small{font-size:calc(12px*var(--fs));opacity:.86;line-height:1.35}
.sb{flex:none;display:flex!important;flex-direction:column;align-items:center;justify-content:center;gap:1px;min-width:48px;margin-left:auto!important;color:var(--go)!important;font-size:calc(12px*var(--fs))!important;font-weight:700!important;line-height:1.3;position:relative}
.sb svg{width:28px;height:28px;filter:drop-shadow(0 1px 3px #0009)}.sb svg+svg,.sb.on svg{display:none}.sb.on svg+svg{display:block}
.sb:after,.fu:after{content:"";position:absolute;inset:-7px}
.ti{display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:3;overflow:hidden;max-width:100%}
.ti b{font-size:calc(18px*var(--fs));font-weight:800;line-height:1.35}
.ti span{font-size:calc(14px*var(--fs));opacity:.9}
.ti .nas{display:inline-block;width:calc(17px*var(--fs));height:calc(17px*var(--fs));margin-right:5px;vertical-align:-2px;opacity:.85}.ti .nas svg{width:100%;height:100%}
.lk{display:flex!important;align-items:center;gap:7px;font-size:calc(12.5px*var(--fs))!important;max-width:100%}
.lk span{white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.lk i{flex:none;width:18px;height:18px;border-radius:50%;overflow:hidden;box-shadow:0 0 0 1px #0007;background:var(--vi);font:700 10px/18px ${FONT};text-align:center;text-shadow:none}
.lk i+i{margin-left:-13px}
.lk img{width:100%;height:100%;object-fit:cover;display:block}
.fu{position:relative;display:inline-flex!important;align-items:center;gap:6px;height:38px;padding:0 15px!important;border-radius:19px;font-size:calc(14px*var(--fs))!important;font-weight:700!important;background:#ffffff2e!important;box-shadow:inset 0 0 0 1px #fff6;transition:transform .18s cubic-bezier(.3,1.6,.5,1)}
.fu svg{width:13px;height:13px}
.fu i{font-style:normal;font-weight:500;opacity:.85;border-left:1px solid #fff6;padding-left:8px;margin-left:3px;min-width:3.2em}
.fu i:empty{display:none}
.cp{position:absolute;left:18px;right:78px;top:calc(var(--ft) + var(--fh) + 12px);font-size:calc(21px*var(--fs)*var(--cc,1));font-weight:800;line-height:1.45;text-shadow:0 2px 6px #000,0 0 2px #000;pointer-events:none}
.cp span{display:inline-block;white-space:pre-line}.cp span:empty{display:none}
.v .cp{top:auto;bottom:250px}
.tp{position:absolute;left:var(--sw);right:0;top:calc(8px + var(--st));z-index:6;font-size:17px;font-weight:700;text-shadow:0 1px 4px #000a;pointer-events:none}
.hd{position:relative;z-index:1;display:flex;align-items:center;gap:calc(12px*var(--sp,1));height:calc(var(--hb) - 8px);padding:0 96px 8px calc(16px*var(--sp,1));color:#fff;font-size:min(calc(19px*var(--tx,1)),calc(21px*var(--ui,1)));line-height:1.2;white-space:nowrap;text-shadow:none}
.hd:before{content:"";position:absolute;z-index:-1;inset:calc(-8px - var(--st)) 0 0;background:var(--g);box-shadow:0 3px 12px #23232340}
.hd small{display:block;font-weight:400;font-size:min(calc(13px*var(--tx,1)),calc(15px*var(--ui,1)),calc((100*var(--cw) - 175px)/11.2));line-height:1.35;opacity:.86}
.hd p{position:relative;flex:none;width:calc(38px*var(--ui,1));height:calc(38px*var(--ui,1));margin:0}.hd img{display:block;width:100%;height:100%;border-radius:24%}.hd i{display:none}
.tb{--l:#000;--e:#000;--p:9px;position:relative;display:flex;gap:4px;height:var(--tb);margin-top:var(--rt);overflow-x:auto;overflow-y:hidden;overscroll-behavior:contain;scrollbar-width:none;-webkit-mask-image:linear-gradient(90deg,var(--l),#000 26px calc(100% - 26px),var(--e));mask-image:linear-gradient(90deg,var(--l),#000 26px calc(100% - 26px),var(--e))}
.tb.l{--l:#0000}.tb.r{--e:#0002}.tb::-webkit-scrollbar{display:none}
.tb[data-more]{pointer-events:auto}.tb[data-more],.tb[data-more] button{touch-action:pan-x}
/* 選到的字放大兩倍（杜杜龍 2026-12-27）；換的時候慢慢變大變小在 run/row.ts，所以線的大小、位置都跟著字（em）。 */
.tb button{flex:none;height:100%;line-height:1.2}.tb .on{font-size:2em}.tb button:first-child{margin-left:auto}.tb button:last-child{margin-right:auto}
.tp button{pointer-events:auto;position:relative;height:44px;padding:0 var(--p);white-space:nowrap;opacity:.86;font-weight:700}
.tp .on{opacity:1}.tb .on{z-index:1}
.tb button{text-shadow:0 1px 2px #000c,0 2px 9px #000b}.tb button:after{content:"";position:absolute;left:calc(50% - .4em);width:.8em;top:calc(50% + .64em);height:.09em;border-radius:1em;background:#fff;box-shadow:0 1px 5px #000b;opacity:var(--u,0);transition:opacity .15s}.tb .on:after{opacity:var(--u,1)}
.tr{position:absolute;z-index:2;right:4px;top:-3px;display:flex}
.tr button{width:42px;height:44px;padding:10px 9px;opacity:.95}
.tr .no{opacity:.38}
.tr .cc.on:after{left:10px;right:10px;bottom:6px;height:2.5px;background:#E53935}
.tl{position:absolute;left:12px;top:5px;width:34px;height:34px;border-radius:9px;overflow:hidden}
.br{position:absolute;z-index:21;left:var(--sw);right:var(--pw);bottom:var(--nav);height:30px;pointer-events:auto;cursor:pointer}
.br:before,.br b{content:"";position:absolute;left:0;bottom:0;height:9px;background:#fff6;width:100%;transition:height .12s}
.br b{background:#F5C842;transform:scaleX(0);transform-origin:0 50%}
.br.dg:before,.br.dg b{height:15px}
.br i{position:absolute;bottom:-7px;left:0;width:30px;height:30px;margin-left:-15px;opacity:0;transform:scale(.4);transition:opacity .12s,transform .2s cubic-bezier(.3,1.7,.5,1);filter:drop-shadow(0 2px 4px #000a)}
.br.dg i{opacity:1;transform:none}
.br u{position:absolute;bottom:34px;left:50%;transform:translateX(-50%);padding:5px 14px;border-radius:16px;background:#000a;font:700 17px/1.4 ${FONT};text-decoration:none;opacity:0;white-space:nowrap}
.br.dg u{opacity:1}
.br[hidden]{display:none}
.ms{position:absolute;z-index:7;left:var(--sw);right:var(--pw);top:calc(var(--tb) + 8px + var(--hb) + var(--rt) + var(--st));display:flex;justify-content:center;pointer-events:none}
.ms span{display:flex;align-items:center;gap:7px;padding:9px 16px;border-radius:22px;background:#000a;font-size:calc(15px*var(--fs));font-weight:700;box-shadow:inset 0 0 0 1px #fff3;animation:up .2s}
.ms svg{width:19px;height:19px}
.ms:empty{display:none}
@keyframes up{from{opacity:0;transform:translateY(8px)}}
.bg{position:absolute;z-index:6;width:78px;height:78px;left:calc(var(--aw)/2);top:calc(var(--i)*100*var(--ch) + var(--ft) + var(--fh)/2);margin:-39px;border-radius:50%;background:#20282499;-webkit-backdrop-filter:blur(9px);backdrop-filter:blur(9px);padding:23px;opacity:0;transform:scale(1.35);transition:opacity .14s,transform .2s cubic-bezier(.3,1.5,.5,1);pointer-events:none}
.bg.on{opacity:1;transform:none}
.bg.wt{background:#ffffffe0;padding:13px}
.bg.cv{width:64px;height:64px;margin:-32px;padding:19px;transform:none;transition:opacity .3s}
/* 靜音中：影片中間大大的提示，叫他按右上角的喇叭（杜杜龍 2026-12-28）。只是提示、點它等於點畫面。
   每一支都在同一個高度（杜杜龍 2026-12-28），以橫式 16:9 影片為準：下緣在那種影片中央播放鈕（.bg，高 78）上方 14 點；直式的鈕比較低，不會疊到。穿插頁（.in）、看留言（.tk）時收起來。 */
.um{position:absolute;z-index:6;left:calc(var(--aw)/2);top:calc(var(--i)*100*var(--ch) + var(--ft) + var(--fh)/2 - 53px);transform:translate(-50%,-100%);display:flex;align-items:center;gap:12px;padding:12px 16px;border-radius:22px;background:#F5C842;color:#1F1A00;box-shadow:0 6px 22px #0009;pointer-events:none}
.um i{flex:none;width:52px;height:52px}
.um p{margin:0;font-size:min(calc(26px*var(--fs)),7vw);font-weight:900;line-height:1.3;white-space:nowrap;text-align:center}
.sg .um>svg{flex:none;align-self:flex-start;width:40px;height:40px}
@media(max-height:760px){.um{gap:9px;padding:8px 14px}.um br{display:none}.um i{width:30px;height:30px}.um p{font-size:min(calc(21px*var(--fs)),5.6vw)}.sg .um>svg{align-self:center;width:26px;height:26px}}
.um[hidden],.sg.in .um,.sg.tk .um{display:none}
/* 提示出現時，右上角那一顆喇叭塗黃，一看就知道按哪裡。 */
.sg.qh:not(.in) .tr .vo{border-radius:50%;background:#F5C842;color:#1F1A00;opacity:1;text-shadow:none}
.sg.tk .nv,.sg.tk .tp,.sg.tk .br,.sg.tk .ms,.sg.tk .sd,.sg.tk .tx,.sg.tk .cp,.sg.tk .vl{opacity:0;pointer-events:none}
.sg.tk .tp *{pointer-events:none}
.sd,.tx,.cp,.vl,.nv,.tp{transition:opacity .15s}
.me{display:none;position:relative;width:56px;height:56px;margin-bottom:6px;opacity:0;visibility:hidden;transform:scale(.5);transition:opacity .25s,transform .3s cubic-bezier(.3,1.5,.5,1),visibility .25s}
.sd .me button{position:absolute;display:block;width:44px;height:44px;left:6px;top:0;text-shadow:none}.me .av{width:44px;height:44px;box-shadow:0 0 0 2px #fff,0 1px 5px #0009}
.sd .me .ad{width:22px;height:22px;left:17px;top:33px;border-radius:50%;background:linear-gradient(#1F1A00,#1F1A00) 50%/11px 2.5px no-repeat,linear-gradient(#1F1A00,#1F1A00) 50%/2.5px 11px no-repeat,#F5C842;transition:opacity .25s,transform .25s,visibility .25s}
.ad:after{content:"";position:absolute;inset:-5px -14px -9px}
.sd .me .ad.on{background:#F5C842;opacity:0;visibility:hidden;transform:scale(.3);transition-delay:.9s}.ad.on:before{content:"";position:absolute;left:7.5px;top:3.5px;width:7px;height:12px;border:solid #1F1A00;border-width:0 2.5px 2.5px 0;box-sizing:border-box;transform:rotate(42deg)}
html:not(.w) .v .me{display:block}html:not(.w) .v .vl{background:linear-gradient(#0008,#0002 18%,#0000 48%)}
html:not(.w) .v .vl:after{content:"";position:absolute;inset:48% 0 0;background:linear-gradient(#0000,#0008 62%,#000b);transition:opacity .3s}
html:not(.w) .v .tx{transform-origin:calc(100% + 44px) calc(100% - 326px);transition:opacity .3s,transform .35s cubic-bezier(.4,0,.2,1),visibility .3s}
html:not(.w) .v.mn .tx{opacity:0;visibility:hidden;transform:scale(.12)}html:not(.w) .v.mn .vl:after{opacity:.25}html:not(.w) .v.mn .me{opacity:1;visibility:visible;transform:none}
.mi{position:absolute;z-index:9;width:0;height:0}
.mi button{position:absolute;text-shadow:0 1px 3px #000}
.mi .vo{right:8px;bottom:8px;width:36px;height:36px;padding:9px;border-radius:50%;background:#000a}
.mi .vo:after{content:"";position:absolute;inset:-6px}
.mi [data-a=like]{left:7px;bottom:2px;width:46px;text-align:center;font-size:12px;font-weight:700}
.mi i{display:block;width:44px;height:40px;padding:8px;margin:0 auto}
.mi .on i{color:#F5C842}
.ht{position:absolute;z-index:8;width:92px;height:92px;margin:-46px;color:#F5C842;pointer-events:none;filter:drop-shadow(0 3px 10px #0009)}
.lf{position:absolute;z-index:8;width:13px;height:8px;margin:-4px;border-radius:0 100%;pointer-events:none}
.em{position:absolute;inset:0;z-index:5;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:12px;padding:0 36px 40px;text-align:center}
.em b{font-size:calc(20px*var(--fs));font-weight:800}
.em.ld{justify-content:flex-end;padding-bottom:calc(36*var(--ch));opacity:.8}
.em p{margin:0;font-size:calc(15px*var(--fs));opacity:.86}
.em button,.em a{height:48px;padding:0 26px;border-radius:12px;background:#F5C842;color:#1F1A00;font-size:calc(16px*var(--fs));font-weight:700;display:inline-flex;align-items:center;margin-top:6px}
.sg.thru:not(.tk) .ps,.sg.thru:not(.tk) .pg,.sg.thru:not(.tk) .vl{pointer-events:none}.sg.thru:not(.tk) .pl.cu iframe,.sg.thru:not(.tk) .pg button,.sg.thru:not(.tk) .pg a{pointer-events:auto}
@media(max-height:700px){.sd{gap:1px}.sd i{height:42px;padding:7px}.tx{gap:6px}.ti{-webkit-line-clamp:2}}
@media(min-width:600px){.tx{left:24px;right:120px;max-width:700px}.sd{right:20px;gap:14px}.cp{left:26px}.tp{font-size:19px}}
.e .ti br,.e .ti span,.e .lk,.e .gu [data-a=save]{display:none!important}
.s .sg{--sw:232px;--lf:232px;--nav:0px;--hb:0px;--rt:0px}.s .hd{display:none}.s .tr{top:6px}.sg.up{--sw:0px;--nav:0px}
@media(prefers-reduced-motion:reduce){.dk.go,html:not(.w) .v .tx,.me{transition-duration:.01s}.sg *{animation-duration:.01s!important}}
`;

/** 橫著拿手機、平板橫放、電腦：左邊影片，右邊一整欄放文字和按鈕（html.w 由開頭的小程式決定，不是直接比寬高：鍵盤打開時會騙人）。 */
export const WIDE_CSS = `
.w .sg{--hb:0px;--rt:0px;--fs:max(1.1,min(var(--tx,1),1.35));--pw:clamp(270px,(100vw - var(--lf,0px))*.33,400px)}
.w .sg.in .tp{right:0}
.w:not(.s) .tp{display:flex}.w:not(.s) .hd{height:var(--tb);padding:0 6px 0 max(14px,env(safe-area-inset-left,0px));text-shadow:inherit}.w:not(.s) .hd:before{display:none}.w .tb{--p:7px;gap:0;flex:1;min-width:0}.w .tr{top:6px}
.w .fx,.w .fx.v{--fw:min(var(--aw),100*var(--ch)*var(--r));--ft:calc((100*var(--ch) - var(--fh))/2)}
.w .vl{right:var(--pw);background:linear-gradient(#0007,#0000 22%,#0000 82%,#0006)}
.w .pg:not(.fl):after{content:"";position:absolute;z-index:4;top:0;bottom:0;right:0;width:var(--pw);background:#0b120ecc}
.w .tx{left:auto;right:0;width:var(--pw);max-width:none;padding:0 22px;bottom:104px;top:calc(60px + var(--st));justify-content:center;gap:14px;overflow:hidden}
.w .ti{-webkit-line-clamp:7}
.w .sd{right:0;width:var(--pw);padding:0 14px;bottom:16px;flex-direction:row;justify-content:space-between}
.w .cp{left:0;right:var(--pw);top:auto;bottom:34px;padding:0 24px;text-align:center}
.w .tp{right:var(--pw)}
.w .tr{right:calc(6px - var(--pw))}
@media(max-height:480px){.w .tx{gap:7px;bottom:78px;top:44px}.w .ti{-webkit-line-clamp:3}.w .sd{bottom:4px}.w .sd i{height:38px}.w .ow .sb svg{width:22px;height:22px}}
`;
