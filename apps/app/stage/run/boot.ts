/** 伺服器寫在網頁裡、給舞台用的東西（window.__HG），以及背後載入 App 的方法。 */
import type { ReelFeed, ReelMe, ReelStage } from "../../../../packages/shared/src/stage.ts";
import { later } from "./env.ts";

export type StageBoot = {
  /** 一開始就想要聲音：只有順不順的考試（stage/smooth）用，正式站一律先靜音。 */
  loud?: true;
  /** 版本（git 編號）。 */
  v: string;
  /** 第一批短影音；null＝自己去抓。 */
  feed: ReelFeed | null;
  who: "unknown" | "guest" | "member";
  me?: ReelMe | null;
  /** 串流播放程式的網址（用到才下載）。 */
  hls: string;
  /** 單獨的舞台檔：App 先開在別的分頁時，第一次進短影音才下載。 */
  stage?: string;
  /** App 的程式和樣式：第一支出現之後才在背後下載。page＝短影音這一頁自己的程式檔，先下載好放著。 */
  app: { js: string[]; css: string[]; page?: string[] };
  /** 按上一頁回來：接著看這一支（memory.ts）。 */
  spot?: { i: number; sec: number };
  unread?: number;
};
declare global {
  interface Window {
    __HG?: StageBoot;
    /** 單獨的舞台檔載好以後才有：自己把舞台畫出來。hidden＝先畫好藏著，等 App 說 show() 才開始播。 */
    __mountStage?: (boot: StageBoot, hidden?: boolean) => ReelStage;
  }
}

/**
 * 背後載入 App：先用最低的優先順序下載，下載完、手指沒在動的時候才執行，不跟影片搶。
 * 有人按了要用到 App 的按鈕（留言、分享…）就不等了，馬上執行。
 */
export function appLoader(busy: () => boolean): { start(): void; hurry(): void; none: boolean } {
  const { js = [], css = [], page = [] } = window.__HG?.app ?? {};
  let state = 0;
  let rush = false;
  const tag = (name: "link" | "script", o: Record<string, string>) => {
    const e = document.createElement(name);
    for (const [k, v] of Object.entries(o)) e.setAttribute(k, v);
    document.head.append(e);
    return e;
  };
  const run = () => {
    if (state !== 1) return;
    if (busy() && !rush) return void setTimeout(run, 250);
    state = 2;
    // 從分享連結進來的（/reel/…）：看到了就把網址換成短影音的，App 才認得這是短影音分頁。
    if (location.pathname !== "/") history.replaceState(history.state, "", "/");
    for (const src of js) (tag("script", { src }) as HTMLScriptElement).async = false;
  };
  const start = () => {
    if (state || !js.length) return;
    state = 1;
    css.forEach((href) => tag("link", { rel: "stylesheet", href }));
    const all = [...js, ...page];
    let left = all.length;
    const got = () => --left <= 0 && later(run, rush ? 0 : 200);
    for (const href of all) {
      const l = tag("link", { rel: "preload", as: "script", href, fetchpriority: rush ? "high" : "low" });
      l.onload = l.onerror = got;
    }
  };
  return {
    none: !js.length,
    start: () => later(start, 400),
    hurry() {
      rush = true;
      if (state) run();
      else start();
    },
  };
}
