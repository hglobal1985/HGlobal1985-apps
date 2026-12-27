import { dark, light } from "../../../../packages/kit/src/theme/tokens.ts";
import { TITLE_FONT } from "./words.ts";

/**
 * 引導頁的動畫時間（秒）。杜杜龍 2026-12-23：「動畫跑得太快，沒有完整顯示」→ 等圖都畫好才開始，開門 3.8 秒、整段約 6 秒，
 * 看完門打開、小樹苗長出來，按鈕才開始招手（按鈕從一開始就可以按）。
 */
export const T = { title: 0.1, flowers: 0.2, door: 1.3, doorFor: 3.8, sprout: 4.1, sproutFor: 1.7, hint: 5.2 } as const;
/** 按下按鈕：走進門裡的時間（毫秒）。 */
export const WALK_MS = 1700;

/** 動畫只用移動、縮放、旋轉、透明度四種（手機的顯示晶片就能做，不必重畫畫面）。--t＝已經播了多久（畫面大小改變時接著播，不重來）。 */
const at = (s: number) => `calc(${s}s - var(--t,0s))`;

export const CSS = `@font-face{font-family:OgThin;src:url(${TITLE_FONT})}
.og{position:absolute;top:0;left:0;right:0;bottom:0;overflow:hidden;font-family:-apple-system,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif;-webkit-user-select:none;user-select:none;-webkit-text-size-adjust:none}
.og *{box-sizing:border-box}.og-stage,.og-stage>*,.og-l,.og-l>*,.og-l canvas,.og-l img{position:absolute;top:0;left:0}.og-stage{width:100%;height:100%;z-index:1}.og-l canvas,.og-l img{width:100%;height:100%;display:block}
.og-grow{width:100%;height:100%;transform:scaleY(0);transform-origin:50% 100%}.og-sw{width:100%;height:100%;transform-origin:50% 100%}.og-hide{width:100%;height:100%;opacity:0}.og-spr{width:100%;height:100%;transform:scale(0);transform-origin:50% 100%}
.og-doors{position:absolute}.og-doors .og-l{height:100%}
.og-bt{position:absolute;z-index:3;display:flex;align-items:center;justify-content:center;width:262px;height:56px;margin:-28px 0 0 -131px}.og-bt>div{display:flex;align-items:center;opacity:0}
.og-lo{width:52px;height:50px;display:block}.og-dk .og-lo{width:58px;height:58px;padding:5px 3px;border-radius:50%;background:#f7f3e8}
.og-tt{position:relative;margin-left:4px;font:normal 32px/42px OgThin;letter-spacing:2px;white-space:nowrap}.og-tt>i{font-style:normal;display:block}.og-tt>i+i{position:absolute;top:0;left:0;opacity:0}.og-tt b{font-weight:normal;display:inline-block}.og-tt .og-g{opacity:1}.og-g b{opacity:0}
.og-go{position:absolute;z-index:3;margin:0;border:0;border-radius:22px;padding:0 20px;font-family:inherit;font-weight:800;line-height:1.2;letter-spacing:2px;color:#fff;background:${light.accent};box-shadow:0 6px 16px ${light.accent}4d;cursor:pointer;-webkit-tap-highlight-color:transparent;touch-action:manipulation}
.og-dk .og-go{background:${light.gold};color:${light.goldText};box-shadow:0 5px 20px rgba(245,200,66,.3)}
.og-go:before{content:"";position:absolute;top:0;left:0;right:0;bottom:0;border-radius:22px;border:3px solid ${dark.accent};opacity:0;pointer-events:none}.og-dk .og-go:before{border-color:${light.gold}}
.og-hd{position:absolute;width:46px;height:48px;right:14px;bottom:-16px;opacity:0;pointer-events:none}
.og-st{position:absolute;z-index:2;left:0;bottom:0;width:100%;pointer-events:none}
.og-wash{position:absolute;top:0;left:0;right:0;bottom:0;background:#FFF6D6;opacity:0;pointer-events:none;z-index:7}
.og-bt>div{animation:og-up .9s ${at(T.title)} ease-out both}.og-run .og-lo{animation:og-lo 4.2s ease-in-out infinite}.og-run .og-f2{animation:og-f2 8.4s ease-in-out infinite}.og-run .og-g b{animation:og-g 4.2s linear infinite}
.og-run .og-grow{animation:og-grow 1.5s cubic-bezier(.25,1.25,.45,1) both}.og-run .og-spr{animation:og-spr ${T.sproutFor}s ${at(T.sprout)} cubic-bezier(.25,1.2,.45,1) both}
.og-run .og-hide{animation:og-in 1.6s ease-out both}.og-run .og-dL{animation:og-dL ${T.doorFor}s ${at(T.door)} both}.og-run .og-dR{animation:og-dR ${T.doorFor}s ${at(T.door)} both}
.og-run .og-sw{animation:og-sw 5s ease-in-out infinite}.og-run .og-cl{animation:og-cl 16s ease-in-out infinite}.og-run .og-tw{animation:og-tw 3.8s ease-in-out infinite}
.og-run .og-pt{animation:og-pt 11s linear infinite}.og-run .og-ff{animation:og-ff 5s ease-in-out infinite}.og-run .og-fl{animation:og-fl .7s ease-in-out infinite}.og-run .og-b0{animation:og-b0 18s ${at(3)} ease-in-out infinite both}.og-run .og-b1{animation:og-b1 15s ${at(3.8)} ease-in-out infinite both}
.og-run .og-go{animation:og-br 2.6s ${at(T.hint)} ease-in-out infinite}.og-run .og-go:before{animation:og-ri 2.6s ${at(T.hint)} ease-out infinite}.og-run .og-hd{animation:og-in .6s ${at(T.hint - 0.4)} ease-out both,og-tp 2.6s ${at(T.hint)} ease-in-out infinite}
.og-pt,.og-ff,.og-bf{position:absolute;opacity:0}.og-pt svg,.og-bf svg{display:block}.og-ff{border-radius:50%;background:#FFE36E;box-shadow:0 0 6px 1px rgba(255,227,110,.5)}
.og-in .og-stage{transition:transform ${WALK_MS}ms cubic-bezier(.55,.02,.8,.55)}.og-in .og-bt,.og-in .og-st,.og-in .og-go{opacity:0;transition:opacity 500ms ease-out}.og-in .og-wash{opacity:1;transition:opacity 620ms ${WALK_MS - 620}ms ease-in}
.og-in .og-sw,.og-lite .og-sw,.og-lite .og-tw{animation:none}.og-lite .og-pt,.og-lite .og-ff,.og-lite .og-bf,.og-in .og-pt,.og-in .og-bf,.og-in .og-ff{display:none}
.og-help{position:absolute;z-index:8;left:16px;right:16px;bottom:calc(16px + env(safe-area-inset-bottom,0px));max-width:460px;margin:0 auto;border-radius:20px;padding:18px;background:#fff;color:${light.text};font-size:18px;line-height:1.55;box-shadow:0 10px 30px rgba(0,0,0,.28)}.og-dk .og-help{background:${dark.surface};color:${dark.text}}
.og-help b{display:block;font-size:20px;margin-bottom:4px}.og-help button{margin-top:12px;width:100%;min-height:56px;border:0;border-radius:16px;font-family:inherit;font-weight:800;font-size:19px;line-height:1.2;color:#fff;background:${light.accent}}
@keyframes og-up{from{opacity:0;transform:translateY(16px)}to{opacity:1;transform:none}}@keyframes og-in{from{opacity:0}to{opacity:1}}@keyframes og-lo{50%{transform:scale(1.08)}}@keyframes og-f2{0%,100%{opacity:0}50%{opacity:1}}@keyframes og-g{0%,28%,100%{opacity:0}14%{opacity:1}}
@keyframes og-grow{from{transform:scaleY(0)}to{transform:none}}@keyframes og-spr{from{transform:scale(0)}to{transform:none}}
@keyframes og-dL{0%{transform:rotateY(0);animation-timing-function:ease-out}22%{transform:rotateY(-14deg);animation-timing-function:linear}32%{transform:rotateY(-16deg);animation-timing-function:cubic-bezier(.45,.05,.4,1)}100%{transform:rotateY(-106deg)}}
@keyframes og-dR{0%{transform:rotateY(0);animation-timing-function:ease-out}22%{transform:rotateY(14deg);animation-timing-function:linear}32%{transform:rotateY(16deg);animation-timing-function:cubic-bezier(.45,.05,.4,1)}100%{transform:rotateY(106deg)}}
@keyframes og-sw{0%,100%{transform:skewX(-2.6deg)}50%{transform:skewX(2.6deg)}}@keyframes og-cl{50%{transform:translateX(24px)}}@keyframes og-tw{50%{opacity:.2}}
@keyframes og-pt{0%{transform:none;opacity:0}8%{opacity:.95}82%{opacity:.9}100%{transform:translate(-60px,420px) rotate(300deg);opacity:0}}@keyframes og-ff{0%,100%{opacity:0;transform:translate(0,8px)}50%{opacity:1;transform:translate(9px,-16px)}}@keyframes og-fl{50%{transform:scaleX(.42)}}
@keyframes og-b0{0%,100%{opacity:1;transform:translate(-130px,30px)}25%{opacity:1;transform:translate(-70px,-60px) rotate(14deg)}50%{opacity:1;transform:translate(-20px,-10px) rotate(-10deg)}75%{opacity:1;transform:translate(-100px,-30px) rotate(-16deg)}}
@keyframes og-b1{0%,100%{opacity:1;transform:translate(130px,-20px)}30%{opacity:1;transform:translate(70px,30px) rotate(-14deg)}55%{opacity:1;transform:translate(110px,80px) rotate(8deg)}80%{opacity:1;transform:translate(150px,30px) rotate(16deg)}}
@keyframes og-br{50%{transform:scale(1.03)}}@keyframes og-ri{0%{opacity:.8}70%,100%{opacity:0;transform:scale(1.07,1.3)}}@keyframes og-tp{0%,100%{transform:translate(8px,12px)}45%{transform:none}55%{transform:scale(.88)}65%{transform:none}}
.og-calm *,.og-calm .og-go:before{animation:none!important;transition:none!important}.og-calm .og-grow,.og-calm .og-spr{transform:none}.og-calm .og-hide,.og-calm .og-bt>div,.og-calm .og-hd{opacity:1}.og-calm .og-dL{transform:rotateY(-106deg)}.og-calm .og-dR{transform:rotateY(106deg)}`;
