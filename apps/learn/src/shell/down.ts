/** 網站暫時不能用、手機沒有網路時的整頁。全部寫在網頁裡，不靠任何檔案；文字只有一份，在 packages/shared/src/errors.ts。 */
import { COMPACT, CSS as GROW } from "../../../../packages/kit/src/ui/sapling-scenes.ts";
import { OFFLINE_MSG, UPGRADING_HINT, UPGRADING_TITLE } from "../../../../packages/shared/src/errors.ts";
import { dark, light } from "../../../../packages/kit/src/theme/tokens.ts";
import { DOWN_CSS as DRESS } from "../../../../packages/skins/down.ts";
import { esc } from "../../../app/stage/view/text.ts";
import { SITE_NAME } from "./head.ts";

/** 把現在的 --strip 寫進網頁的標籤。 */
const STRIP_SET = `var M=document.querySelector("meta[name=theme-color]"),V=getComputedStyle(document.documentElement).getPropertyValue("--strip").trim();if(M&&V)M.content=V`;

/** 自己再試：隔 30 秒、和回到這一頁的時候，問一次好了沒；還在停機就繼續等，不可以一直重新載入（畫面會一直閃）。沒網路時等網路回來。 */
const RETRY = `(function(){var b=document.querySelector("button"),t=0;b.onclick=function(){location.reload()};addEventListener("online",function(){location.reload()});function look(){if(document.hidden||!navigator.onLine)return;fetch("/api/v3/version",{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(v){if(v&&!v.closed)location.reload()}).catch(function(){})}document.addEventListener("visibilitychange",look);setInterval(function(){if(t++<720)look()},30000)})()`;

/** 過節時換成那一款的（DRESS，佈景第㉒樣），由 WEAR 看日期決定。日期：伺服器寫在網頁上的，沒有就用這支手機上次看到的（apps/app/stage/run/head.ts 存的）；自己切回平常樣子的不換。最後把手機最上面那一條換成同一款的顏色。 */
const WEAR = `try{var L=localStorage,R=document.documentElement,A=(JSON.parse(L.getItem("hg:prefs:v1"))||{}).away||[],F=JSON.parse(R.dataset.fest||L.getItem("hg:fest")||"[]"),N=Date.now(),B=null;F.forEach(function(r){if(r.from<=N&&N<r.to&&(!B||r.from>=B.from))B=r});if(B&&A.indexOf(B.key)<0)R.dataset.skin=B.skin}catch(e){}${STRIP_SET}`;


function page(title: string, hint: string, fest = ""): string {
  return `<!DOCTYPE html><html lang="zh-Hant"${fest}><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><meta name="theme-color" content="${light.navBar}"><title>${SITE_NAME}</title><style>:root{--strip:${light.navBar}}@media(prefers-color-scheme:dark){:root{--strip:${dark.navBar}}}html,body{margin:0;height:100%;background:${light.background};color:${light.text}}body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:0 28px;box-sizing:border-box;text-align:center;font:400 17px/1.6 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}h1{margin:0;font-size:24px;line-height:1.4}p{margin:0;color:${light.textMuted}}button{margin-top:16px;height:52px;padding:0 30px;border:0;border-radius:12px;background:${light.accent};color:#fff;font-weight:700;font-size:17px;line-height:1;font-family:inherit;cursor:pointer}@media(prefers-color-scheme:dark){html,body{background:${dark.background};color:${dark.text}}p{color:${dark.textMuted}}button{background:${dark.accent}}}.hat{display:none}${GROW}${DRESS}</style><script>${WEAR}</script></head><body><svg class="hgls" viewBox="40 58 120 90" width="190" height="142" aria-hidden="true">${COMPACT}</svg><h1>${esc(title)}</h1><p>${esc(hint)}</p><button type="button">再試一次</button><script>${RETRY}</script></body></html>`;
}
/** 停機更新、伺服器出錯、會員中心連不上：一律這一頁。不寫技術錯誤。 */
export const upgradingPage = (fest = ""): string => page(UPGRADING_TITLE, UPGRADING_HINT, fest);
/** 沒有網路、這一頁又沒有存過。 */
export const offlinePage = (): string => page("沒有網路", OFFLINE_MSG);
export const DOWN_SCRIPTS = [WEAR, RETRY];
