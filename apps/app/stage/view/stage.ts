/** 整個舞台：上方分頁、第一支（連播放器）、時間軸、底部五個分頁。伺服器直接把它寫進網頁。 */
import { ROOT_LINE, TABS, type TabKey } from "../../../../packages/shared/src/routes.ts";
import { type ReelEntry, type ReelFeed, type ReelTab, REEL_TABS, REEL_TAB_NAMES } from "../../../../packages/shared/src/stage.ts";
import { BUG, icon } from "./icons.ts";
import { entryHtml, isReel } from "./insert.ts";
import { playerHtml, reelHtml } from "./reel.ts";
import { cssUrl, esc } from "./text.ts";

/** 底部五個分頁。unread＝聊天的未讀數（99 以上寫 99+）；inside＝在分頁裡面的某一頁，亮著的那一顆多一個返回小箭頭。 */
export function navHtml(on: TabKey | null, unread = 0, inside = false): string {
  const n = unread > 99 ? "99+" : unread > 0 ? String(unread) : "";
  return `<nav class="nv${inside ? " in" : ""}" aria-label="主選單"><p><img src="/mark.webp?v=1" alt="">寰宇行動大學</p><div>${TABS.map((t) => `<a href="${t.path}" data-a="nav" data-t="${t.key}"${t.key === on ? ' class="on" aria-current="page"' : ""}>${t.key === "chat" ? `<u>${n}</u>` : ""}${icon(t.key)}<span>${t.label}</span>${t.key === on ? "<i></i>" : ""}</a>`).join("")}</div></nav>`;
}

/** 分類那一排：順序和要不要顯示看後台（feed.tabs）。 */
export const tabsHtml = (tabs: readonly ReelTab[], on: ReelTab): string => tabs.map((k) => `<button type="button" data-a="tab" data-t="${k}"${k === on ? ' class="on" aria-current="true"' : ""}>${REEL_TAB_NAMES[k]}</button>`).join("");
/** 伺服器先畫的那一頁多帶這一小段：舞台的程式還沒跑，選到的那一類就先擺在中間，不會看到它跳一下（之後由 run/row.ts 接手）。安全設定准它跑的編號在 build.mjs。 */
export const ROW_BOOT = 'for(const b of document.querySelectorAll(".tb")){const o=b.querySelector(".on");if(o)b.scrollLeft=o.offsetLeft-(b.clientWidth-o.offsetWidth)/2}';
/** 最上面：標題卡（佈景第㉙樣，杜杜龍 2026-12-27；分頁在左邊的版面，標題已經在左上角，不重複）、分類、字幕和聲音。 */
const topHtml = ({ tab, tabs = [...REEL_TABS] }: ReelFeed) => `<div class="tp"><div class="hd"><p><img src="/mark.webp?v=1" alt=""><i></i></p><span>短影音<small>${ROOT_LINE}</small></span></div><div class="tb r" data-more>${tabsHtml(tabs, tab)}</div><div class="tr"><button type="button" class="cc no" data-a="cc" aria-label="字幕">${icon("cc")}</button><button type="button" class="vo" data-a="mute" aria-label="打開聲音">${icon("mute")}</button></div></div>`;

/** 一頁（影片或穿插頁）。 */
export const pageHtml = (e: ReelEntry, i: number, first = false): string => (isReel(e) ? reelHtml(e, i, first) : entryHtml(e, i));

/** origin＝本站網址（YouTube 要核對）；ios＝這台是不是蘋果手機平板（串流可以直接寫網址）。 */
export type StageView = { feed: ReelFeed; origin: string; ios: boolean; unread?: number; /** 先不要放播放器（App 在別的分頁先準備好、藏著的）。 */ still?: boolean; /** 沒有登入：簡單畫面就不放「清單」。 */ guest?: boolean };
export function stageHtml(v: StageView): string {
  const { lost } = v.feed;
  const one = lost ? undefined : v.feed.items[0];
  const back = isReel(one) ? one.tiny ?? one.poster : null;
  return `<div id="stage" class="sg${v.guest ? " gu" : ""}" data-t="${v.feed.tab}"><i class="am on" style="background-image:${esc(cssUrl(back))}"></i><div class="ar"><div class="dk">${isReel(one) && !v.still ? playerHtml(one, 0, v.origin, v.ios) : ""}${one ? pageHtml(one, 0, true) : ""}<div class="bg fx"></div><div class="um fx" role="status" hidden><i>${icon("mute")}</i><p>按右上角喇叭<br>開聲音</p><svg viewBox="0 0 48 48" aria-hidden="true"><path d="M7 41L39 9M17 8h23v23" fill="none" stroke="currentColor" stroke-width="7" stroke-linecap="round" stroke-linejoin="round"/></svg></div></div>${lost ? `<div class="em"><b>${esc(lost)}</b></div>` : ""}</div>${topHtml(v.feed)}<div class="ms"></div><div class="br" data-own role="slider" aria-label="時間軸" hidden><b></b><i>${BUG}</i><u></u></div>${navHtml("reels", v.unread)}</div>`;
}
