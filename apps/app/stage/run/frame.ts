/**
 * 其他頁外框的小程式（伺服器寫在網頁裡）：
 *  ① 把資料交給 App（window.__BOOT__、window.__HG）。
 *  ② 載入 App：樣式先到、程式再跑，畫面不會先亂一下。
 *  ③ App 畫好第一頁就把 #hg-frame 拿掉（src/shell/hand-over.web.ts）。
 *  ④ 程式下載不到：說清楚原因、自己再試，不可以一直是灰色骨架。
 */
import type { Boot } from "../../../../packages/shared/src/boot.ts";
import { OFFLINE_MSG, UPGRADING_MSG } from "../../../../packages/shared/src/errors.ts";
import type { StageBoot } from "./boot.ts";
import { readySw } from "./offline.ts";

const $ = <T extends HTMLElement>(s: string) => document.querySelector<T>(s);
const shell = $("#hg-frame");
const { hg, boot } = JSON.parse($("#hg-data")!.textContent!) as { hg: StageBoot; boot: Boot };
window.__HG = hg;
window.__BOOT__ = boot;
/** 外框先送出來的時候還不知道的：聊天、通知有幾則沒看，後台有沒有開背景音樂。 */
const say9 = (e: HTMLElement | null, n: number | undefined) => e && n && (e.textContent = n > 99 ? "99+" : String(n));
say9($(".nv u"), hg.unread);
say9($(".sb0 u"), (boot?.data["/notices/pulse"] as { n?: number } | undefined)?.n);
const music = boot?.front.music as { on?: boolean; list?: { on?: boolean }[] } | undefined;
const speaker = $(".mz");
if (speaker && music?.on && music.list?.some((x) => x.on)) speaker.hidden = false;

/** 只有這支手機知道的：從哪個分頁走過來的（那一顆亮著）、課程頁上次選的是不是「縮圖」、背景音樂是不是關著。和 App 一樣，換手時才不會跳。 */
try {
  const from = shell?.querySelector("[data-up]") ? sessionStorage.getItem("hg_tab") : null;
  const lit = from ? shell?.querySelector(`.nv [data-t="${from.replace(/\W/g, "")}"]`) : null;
  if (lit) shell!.querySelectorAll(".nv a").forEach((x) => x.classList.toggle("on", x === lit));
  // 簡單畫面的課程頁沒有「縮圖」。
  if (localStorage.getItem("hg:course-look") === "grid" && !document.documentElement.classList.contains("e")) shell?.classList.add("gr");
  if ((JSON.parse(localStorage.getItem("hg:prefs:v1") ?? "{}") as { music?: boolean }).music === false) speaker?.classList.add("no");
} catch {
  /* 讀不到就照伺服器畫的 */
}

/** 骨架中間的說明；空字串＝收起來。 */
const say = (words: string) => {
  const p = shell?.querySelector(".sw");
  if (!p) return;
  p.textContent = words;
  if (!words) return;
  const b = document.createElement("button");
  b.textContent = "再試一次";
  b.onclick = () => location.reload();
  p.append(b);
};
const TRIES = "hg:shell-tries";
const failed = () => {
  say(navigator.onLine ? UPGRADING_MSG : OFFLINE_MSG);
  addEventListener("online", () => location.reload());
  let n = 9;
  try {
    n = Number(sessionStorage.getItem(TRIES) ?? 0);
    sessionStorage.setItem(TRIES, String(n + 1));
  } catch {
    /* 記不住就不自動重來，按鈕還在 */
  }
  if (n < 5) setTimeout(() => navigator.onLine && location.reload(), 5000 * 2 ** n);
};
const add = (name: "link" | "script", o: Record<string, string>) =>
  new Promise<void>((ok, no) => {
    const e = document.createElement(name);
    e.onload = () => ok();
    e.onerror = () => no(new Error(o.src ?? o.href));
    for (const [k, v] of Object.entries(o)) e.setAttribute(k, v);
    if (name === "script") (e as HTMLScriptElement).async = false;
    document.head.append(e);
  });
const { js, css } = hg.app;
// 樣式最多等 3 秒：晚一點到也只是先沒有樣式，不可以讓整頁卡住。
void Promise.race([Promise.allSettled(css.map((href) => add("link", { rel: "stylesheet", href }))), new Promise((r) => setTimeout(r, 3000))])
  .then(() => Promise.all(js.map((src) => add("script", { src }))))
  .then(() => {
    setTimeout(readySw, 5000);
    try {
      // 剛才載不到、自己重來就好了：後台「網站健康」數一次「自動救回來」。
      if (sessionStorage.getItem(TRIES)) navigator.sendBeacon?.("/api/v3/speed", new Blob(['{"list":[{"k":"saved","ms":1}]}'], { type: "application/json" }));
      sessionStorage.removeItem(TRIES);
    } catch {
      /* 封鎖 Cookie 的手機：沒有記，也不用數 */
    }
  }, failed);
setTimeout(() => navigator.onLine || say(OFFLINE_MSG), 12_000);

// 按了分頁馬上變色，不用等下一頁。
shell?.addEventListener("click", (e) => {
  const a = (e.target as Element).closest<HTMLAnchorElement>(".nv a");
  if (a && !e.ctrlKey && !e.metaKey) shell.querySelectorAll(".nv a").forEach((x) => x.classList.toggle("on", x === a));
  const up = (e.target as Element).closest("[data-up]");
  // 從我們自己的頁面來的：就是真的上一頁。
  if (up && document.referrer.startsWith(`${location.origin}/`) && history.length > 1) (e.preventDefault(), history.back());
});
