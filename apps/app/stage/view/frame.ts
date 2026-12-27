/**
 * 其他頁的外框：上方工具列、灰色骨架、五個分頁。伺服器直接寫進網頁，App 還在下載時就有畫面。
 * App 畫好第一頁後把 #hg-frame 拿掉（apps/app/src/shell/hand-over.web.ts）；兩邊長一樣，所以換手時不會跳
 * （工具列照 packages/kit/src/ui/top-bar.tsx、留白照 packages/kit/src/theme/layout-core.ts）。
 * frameHtml 只到內容那一塊的開頭：查好資料以後接真的內容（real/*.ts，骨架會收起來），最後補上 FRAME_END。
 */
import { TABS, type TabKey } from "../../../../packages/shared/src/routes.ts";
import { FONT } from "./css.ts";
import { icon } from "./icons.ts";
import { STAGE_CSS } from "./real/css.ts";
import { navHtml } from "./stage.ts";
import { esc } from "./text.ts";

/**
 * 骨架的樣子：home 首頁（樹＋小卡）、find 找課（搜尋列、大家常找，下面左邊分區、右邊一排排封面）、cards 圖片卡（系列、中心）、list 一列一列、
 * play 課程頁（沒有工具列，最上面是黑底的影片格）、course 食譜（工具列下面一張大圖）、
 * chat 對話清單、me 個人頁、text 文字頁（設定、條款）、none 只有底色。
 */
export type Skeleton = "home" | "find" | "cards" | "list" | "play" | "course" | "chat" | "me" | "none";
export type Frame = {
  tab: TabKey | null;
  title: string;
  sub?: string;
  /** 不是分頁的第一頁：左邊放返回箭頭。 */
  back?: boolean;
  skeleton: Skeleton;
  unread?: number;
};
/** 分頁第一頁的標題（App 的畫面要一樣）。 */
export const TAB_TITLE: Record<TabKey, string> = { home: "寰宇行動大學", find: "找課", reels: "短影音", chat: "聊天", me: "我的" };
export const TAB_SKELETON: Record<TabKey, Skeleton> = { home: "home", find: "find", reels: "none", chat: "chat", me: "me" };

/** 一塊灰色：寬（% 或點）、高、圓角。 */
const k = (w: string, h: number, r = 8) => `<i style="width:${w};height:${h}px;border-radius:${r}px"></i>`;
const row = (img: string) => `<div class="kr">${img}<div>${k("72%", 16)}${k("44%", 13)}</div></div>`;
const times = (n: number, x: string) => x.repeat(n);
const under = () => `<div class="kp0">${k("86%", 22)}${k("52%", 15)}</div><div class="kh">${times(4, k("23%", 58, 12))}</div><div class="kc kp">${times(5, row(k("52px", 52, 26)))}</div>`;
const SKELETONS: Record<Skeleton, () => string> = {
  home: () => `<div class="kc">${k("100%", 210, 16)}</div><div class="kc kp">${k("38%", 18)}${times(3, k("100%", 44, 12))}</div><div class="kg4">${times(4, k("100%", 74, 14))}</div>`,
  // 高度、左右兩欄都和 App 畫的一樣（features/find/page.tsx、menu-shape.ts），換手時不會跳。
  find: () => `<div class="fb"><div><b>${k("24px", 24, 6)}</b><p></p><b>${k("24px", 24, 6)}</b></div><div class="fh">${["68px", "84px", "60px", "96px", "72px", "88px"].map((w) => k(w, 34, 17)).join("")}</div></div>${times(8, `<div class="fz"><b>${k("30px", 30, 9)}${k("66%", 12, 6)}</b><div>${times(12, k("", 0, 10))}</div></div>`)}`,
  cards: () => `${k("100%", 50, 12)}<div class="kh">${times(4, k("23%", 36, 18))}</div><div class="kg3">${times(3, k("100%", 76, 14))}</div>${times(7, k("100%", 50, 8))}`,
  list: () => `<div class="kc kp">${times(8, row(k("96px", 54, 9)))}</div>`,
  play: under,
  course: () => `<i class="kv"></i>${under()}`,
  chat: () => times(9, row(k("52px", 52, 26))),
  me: () => `<div class="kc kp kr">${k("72px", 72, 36)}<div>${k("56%", 20)}${k("38%", 14)}</div></div><div class="kg4">${times(8, k("100%", 74, 14))}</div><div class="kc kp">${times(5, k("100%", 40, 10))}</div>`,
  none: () => "",
};
export function frameHtml(f: Frame): string {
  const n = [...f.title].length;
  const left = f.back
    ? `<a class="sb0" href="${f.tab ? TABS.find((t) => t.key === f.tab)!.path : "/home"}" data-up aria-label="返回">${icon("back")}</a>`
    : `<img class="lg" src="/mark.webp?v=1" alt="">`;
  // 右邊的按鈕和 App 裡每一個分頁的第一頁一樣（shell/tab-right.tsx），換手時才不會跳。
  // 最右邊一律是靜音鈕：現在有聲還是靜音只有手機知道，網頁最開頭的小程式（run/head.ts）先在 <html> 記好 q，畫出來就是對的。
  const key = (href: string, label: string, name: string) => `<a class="sb0" href="${href}" aria-label="${label}">${icon(name)}</a>`;
  const right = (f.back || f.tab === "find" ? "" : f.tab === "me" ? key("/me/settings", "設定", "gear") : key("/find", "搜尋", "find")) + `<span class="sb0 mz">${icon("sound")}${icon("hush")}</span>`;
  const video = f.skeleton === "play";
  const top = video ? "" : `<header><div class="${f.back ? "bk" : ""}">${left}<h1${n > 16 ? ' class="l"' : n > 11 ? ' class="m"' : ""}>${esc(f.title)}${f.sub ? `<small>${esc(f.sub)}</small>` : ""}</h1><div class="rt">${right}</div></div></header>`;
  const box = video ? `<div class="pv"><div class="pi"><div class="pt">${left}</div></div></div>` : "";
  return `<div id="hg-frame" class="sh${video ? " vd" : ""}">${top}<p class="sw" role="status"></p>${navHtml(f.tab, f.unread, f.back)}<main>${box}<div class="sk${f.skeleton === "find" ? " fd" : ""}" aria-hidden="true">${SKELETONS[f.skeleton]()}</div>`;
}
export const FRAME_END = "</main></div>";

export const FRAME_CSS = `
.sh{position:fixed;inset:0;z-index:30;display:flex;flex-direction:column;background:var(--bg);color:var(--ink);font:400 16px/1.5 ${FONT};user-select:none;-webkit-user-select:none;-webkit-tap-highlight-color:transparent}
.s .sh{padding-left:232px}
.sh *{box-sizing:border-box}
.sb0 svg{display:block;width:100%;height:100%}.mz svg:last-child,.q .mz svg:first-child{display:none}.q .mz svg:last-child{display:block}
.sh header{position:relative;z-index:2;flex:none;background:var(--sf);box-shadow:0 1px 0 #2323231a,0 3px 10px #2323230d;padding-top:env(safe-area-inset-top,0px)}
.sh header>div{min-height:calc(56px*var(--ui,1));display:flex;align-items:center;gap:calc(4px*var(--sp,1));padding:0 calc(6px*var(--sp,1)) 0 calc(16px*var(--sp,1))}
.sh header .bk{padding-left:calc(4px*var(--sp,1))}
.sh header h1{flex:1;min-width:0;margin:0;padding:6px 0;font-weight:700;font-size:calc(19px*var(--tx,1));line-height:calc(25px*var(--tx,1))}
.sh header .m{font-size:calc(18px*var(--tx,1))}.sh header .l{font-size:calc(16px*var(--tx,1));line-height:calc(21px*var(--tx,1))}
.sh header small{display:block;font-weight:400;font-size:calc(13px*var(--tx,1));line-height:calc(18px*var(--tx,1));color:var(--mu);white-space:nowrap;overflow:hidden;text-overflow:ellipsis}
.sh .lg{flex:none;width:calc(38px*var(--ui,1));height:calc(38px*var(--ui,1));margin-right:calc(8px*var(--sp,1));border-radius:24%}
.s .sh .lg{display:none}
.rt{display:flex;margin-left:auto}
.sh header .tw{flex-wrap:wrap;row-gap:0}.tw .rt{height:calc(56px*var(--ui,1));align-items:center}.sh header .tw h1{order:3;flex:1 0 100%;padding:0 calc(10px*var(--sp,1)) calc(10px*var(--sp,1)) 0}.sh header .bk.tw h1{padding-left:calc(12px*var(--sp,1))}
.sb0{position:relative;color:inherit;flex:none;width:calc(48px*var(--ui,1));height:calc(48px*var(--ui,1));padding:calc(12px*var(--ui,1))}.sh header [data-up]{padding:calc(10px*var(--ui,1))}
.sh main{position:relative;flex:1;min-height:0;overflow:hidden;margin-bottom:calc(66px*var(--nb,1) + env(safe-area-inset-bottom,0px))}
.s .sh main{margin-bottom:0}
.sk{display:flex;flex-direction:column;gap:14px;width:100%;max-width:720px;margin:0 auto;padding:14px calc(16px*var(--sp,1))}
.sk i{display:block;flex:none;background:var(--kb)}
.kc{background:var(--sf);border:1px solid var(--ln);border-radius:16px;overflow:hidden}
.kp{padding:16px;display:flex;flex-direction:column;gap:14px}.kp0{display:flex;flex-direction:column;gap:9px}
.kr{display:flex;flex-direction:row;align-items:center;gap:12px}.kr div{flex:1;display:flex;flex-direction:column;gap:8px}
.kg{display:grid;gap:14px}.kg4,.kg3{display:grid;grid-template-columns:repeat(4,1fr);gap:10px}.kg3{grid-template-columns:repeat(3,1fr)}.kh{display:flex;justify-content:space-between}
.sk.fd{max-width:none;height:100%;padding:0;gap:0}
.fb{flex:none;position:relative;z-index:1;background:var(--sf);padding:calc(8px*var(--sp,1)) var(--fg,16px);box-shadow:0 1px 0 #1d2a221a,0 3px 10px #1d2a220d}.fb>div{display:flex;align-items:center;gap:2px;margin:0 -8px;overflow:hidden}.fb b{flex:none;width:calc(48px*var(--ui,1));display:flex;justify-content:center}.fb p{flex:1;height:calc(48px*var(--ui,1) + 4px);margin:0;border:2px solid var(--ac);border-radius:14px}
.fb .fh{gap:calc(7px*var(--sp,1));height:calc(max(48px,46px*var(--ui,1)) - 12px*var(--sp,1));margin:calc(8px*var(--sp,1)) calc(-1*var(--fg,16px)) 0 0}.fb .fh i{height:calc(34px*var(--ui,1))!important}
.fz{flex:0 1 104px;min-height:min(52px,calc(27px + 18.2px*var(--tx,1)));display:flex}.fz b{flex:none;width:clamp(72px,calc(73px*var(--tx,1) + 10px),max(76px,23.5vw));background:var(--kb);display:flex;flex-direction:column;align-items:center;justify-content:center;gap:6px}.fz b i{background:var(--bg)}
.fz>div{flex:1;min-width:0;display:flex;align-items:center;gap:5px;padding:0 6px;overflow:hidden}.fz>div i{flex:0 0 calc((100% - 10px)/3);height:calc(100% - 5px)!important}
.sk .kv{width:auto;aspect-ratio:16/9;margin:-14px calc(-16px*var(--sp,1)) 0}
.sh main:after{content:"";position:absolute;inset:0;background:linear-gradient(100deg,#fff0 30%,#ffffff8c 50%,#fff0 70%);transform:translateX(-100%);animation:shim 1.4s linear infinite}
.d .sh main:after{background:linear-gradient(100deg,#fff0 30%,#ffffff0f 50%,#fff0 70%)}
@keyframes shim{to{transform:translateX(100%)}}
.sw{position:absolute;z-index:3;left:24px;right:24px;top:38%;margin:0;padding:22px 18px;border-radius:16px;background:var(--sf);border:1px solid var(--ln);text-align:center;font-weight:700;font-size:calc(16px*var(--tx,1))}
.sw:empty{display:none}
.s .sw{left:calc(232px + 24px)}
.sw button{display:block;margin:16px auto 0;height:48px;padding:0 26px;border:0;border-radius:12px;background:var(--bt);color:#fff;font:inherit;cursor:pointer}
@media(min-width:600px){.fd{--fg:24px}.fz{flex-basis:118px}.fz b{width:calc(81px*var(--tx,1) + 24px)}.fz>div{gap:8px;padding:0 12px}.fz>div i{flex:0 0 auto;height:calc(100% - 8px)!important;aspect-ratio:1.4}.sk{max-width:760px;padding-left:calc(24px*var(--sp,1));padding-right:calc(24px*var(--sp,1))}.sk .kv{margin:0;border-radius:16px}.kg{grid-template-columns:1fr 1fr}}
@media(min-width:900px){.fd{--fg:32px}.sk{max-width:880px;padding-left:calc(32px*var(--sp,1));padding-right:calc(32px*var(--sp,1))}}
@media(prefers-reduced-motion:reduce){.sh main:after{animation:none}}
${STAGE_CSS}`;
