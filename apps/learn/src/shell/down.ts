/** 網站暫時不能用、手機沒有網路時的整頁。全部寫在網頁裡，不靠任何檔案；文字只有一份，在 packages/shared/src/errors.ts。 */
import { COMPACT, CSS as GROW } from "../../../../packages/kit/src/ui/sapling-scenes.ts";
import { OFFLINE_MSG, UPGRADING_HINT, UPGRADING_TITLE } from "../../../../packages/shared/src/errors.ts";
import { esc } from "../../../app/stage/view/text.ts";
import { SITE_NAME } from "./head.ts";

/** 自己再試：隔 30 秒、和回到這一頁的時候，問一次好了沒；還在停機就繼續等，不可以一直重新載入（畫面會一直閃）。沒網路時等網路回來。 */
const RETRY = `(function(){var b=document.querySelector("button"),t=0;b.onclick=function(){location.reload()};addEventListener("online",function(){location.reload()});function look(){if(document.hidden||!navigator.onLine)return;fetch("/api/v3/version",{cache:"no-store"}).then(function(r){return r.ok?r.json():null}).then(function(v){if(v&&!v.closed)location.reload()}).catch(function(){})}document.addEventListener("visibilitychange",look);setInterval(function(){if(t++<720)look()},30000)})()`;

function page(title: string, hint: string): string {
  return `<!DOCTYPE html><html lang="zh-Hant"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover"><meta name="color-scheme" content="light dark"><meta name="robots" content="noindex"><title>${SITE_NAME}</title><style>html,body{margin:0;height:100%;background:#F8F6EF;color:#1D2A22}body{display:flex;flex-direction:column;align-items:center;justify-content:center;gap:10px;padding:0 28px;box-sizing:border-box;text-align:center;font:400 17px/1.6 -apple-system,BlinkMacSystemFont,"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif}h1{margin:0;font-size:24px;line-height:1.4}p{margin:0;color:#5D6B62}button{margin-top:16px;height:52px;padding:0 30px;border:0;border-radius:12px;background:#0C603C;color:#fff;font-weight:700;font-size:17px;line-height:1;font-family:inherit;cursor:pointer}@media(prefers-color-scheme:dark){html,body{background:#121515;color:#EEEFEB}p{color:#A6ADAB}button{background:#2F8A5B}}${GROW}</style></head><body><svg class="hgls" viewBox="40 58 120 90" width="190" height="142" aria-hidden="true">${COMPACT}</svg><h1>${esc(title)}</h1><p>${esc(hint)}</p><button type="button">再試一次</button><script>${RETRY}</script></body></html>`;
}
/** 停機更新、伺服器出錯、會員中心連不上：一律這一頁。不寫技術錯誤。 */
export const upgradingPage = (): string => page(UPGRADING_TITLE, UPGRADING_HINT);
/** 沒有網路、這一頁又沒有存過。 */
export const offlinePage = (): string => page("沒有網路", OFFLINE_MSG);
export const DOWN_SCRIPT = RETRY;
