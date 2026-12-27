/** 用真的瀏覽器走一次的工具：開一支手機、等畫面好、一項一項報告。給 stay.mjs、feel.mjs 用（要先開著本機網站）。 */
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
const [port = "8802", ...only] = process.argv.slice(2);
export const base = `http://localhost:${port}`;
export const browser = await chromium.launch();
export const wait = (ms) => new Promise((ok) => setTimeout(ok, ms));
let bad = 0;
/** 假裝是舊 iPhone（iOS 15.0）：之後才有的功能、所有 iPhone 都沒有的，全部拿掉。每一頁都還要能用（stage/run/patch.ts）。 */
const older = () => {
  const cut = (o, ...names) => names.forEach((k) => o && delete o[k]);
  const bytes = Object.getPrototypeOf(Uint8Array.prototype);
  for (const o of [Array.prototype, bytes]) cut(o, "at", "findLast", "findLastIndex", "toSorted", "toReversed", "toSpliced", "with");
  cut(String.prototype, "at", "isWellFormed", "toWellFormed");
  cut(Object, "hasOwn", "groupBy");
  cut(Map, "groupBy");
  cut(Array, "fromAsync");
  cut(Promise, "withResolvers", "try");
  cut(URL, "canParse", "parse");
  cut(AbortSignal, "timeout", "any");
  cut(Set.prototype, "union", "intersection", "difference", "isSubsetOf", "isSupersetOf", "isDisjointFrom");
  cut(Crypto.prototype, "randomUUID");
  cut(HTMLElement.prototype, "inert", "showPopover");
  cut(Element.prototype, "requestFullscreen", "checkVisibility");
  cut(Navigator.prototype, "connection", "locks", "vibrate", "wakeLock", "userActivation");
  cut(Screen.prototype, "orientation");
  cut(ReadableStream.prototype, Symbol.asyncIterator);
  cut(window, "structuredClone", "BroadcastChannel", "requestIdleCallback", "scheduler", "navigation", "CloseWatcher", "MediaSource", "CompressionStream", "DecompressionStream", "OffscreenCanvas", "PushManager", "Notification", "Iterator");
};

/** 假裝封鎖了所有 Cookie（瀏覽器的隱私設定）：手機裡什麼都不能記，一碰就出錯。只能當訪客，每一頁還是要看得到。 */
const shut = () => {
  const no = () => {
    throw new DOMException("封鎖了", "SecurityError");
  };
  for (const k of ["localStorage", "sessionStorage"]) Object.defineProperty(window, k, { configurable: true, get: no });
  for (const k of ["open", "match", "has", "delete", "keys"]) CacheStorage.prototype[k] = async () => no();
  IDBFactory.prototype.open = no;
  Object.defineProperty(Document.prototype, "cookie", { configurable: true, get: () => "", set() {} });
};

/** 一支手機：登入好、有自己的儲存空間。icon＝從主畫面圖示打開的；sw＝要不要離線程式；old＝假裝是舊 iPhone（整套都要就在前面加 OLD=1）；shut 見上面。 */
export async function phone({ as = "partner", icon = false, sw = true, old = !!process.env.OLD, shut: no = false, ...more } = {}) {
  const ctx = await browser.newContext({ serviceWorkers: sw ? "allow" : "block", viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true, locale: "zh-TW", ...more });
  if (old) await ctx.addInitScript(older);
  if (no) await ctx.addInitScript(shut);
  // 找課預設全部收起，頁面太短捲不動：先當成他展開著「寰宇課程」。
  else await ctx.addInitScript(() => localStorage.getItem("find:open") ?? localStorage.setItem("find:open", "courses"));
  // 「打開通知」每一台只問一次：當成已經問過，才不會蓋住要按的東西。
  if (!no) await ctx.addInitScript(() => localStorage.setItem("hg:push:again:2026-12", "1"));
  if (icon) await ctx.addInitScript(() => {
    Object.defineProperty(navigator, "standalone", { get: () => true });
    const old = window.matchMedia.bind(window);
    window.matchMedia = (q) => (/display-mode: *standalone/.test(q) ? { ...old("all"), matches: true, media: q, addEventListener() {}, removeEventListener() {} } : old(q));
  });
  const p = await ctx.newPage();
  if (as !== "guest") await p.goto(`${base}/dev/login?as=${as}&back=/dev`);
  return { ctx, p };
}
export const main = () => [...document.querySelectorAll('[data-scroll="main"]')].find((e) => e.clientHeight > 0 && !e.closest("[inert]"));
export const topOf = (p) => p.evaluate(`(${main})()?.scrollTop ?? -1`);
export const pathOf = (p) => new URL(p.url()).pathname;
export const text = (p) => p.evaluate(() => document.getElementById("root")?.innerText ?? "");
export const scrollTo = async (p, y) => {
  // 捲動區的 scrollTo 被元件換掉了（吃的是物件），直接改 scrollTop；捲不動就當場停，不要拿 0 跟 0 比。
  const got = await p.evaluate(`(() => { const e = (${main})(); e.scrollTop = ${y}; return e.scrollTop; })()`);
  if (y > 0 && got < 1) throw new Error(`捲不動：要捲到 ${y}，停在 ${got}`);
  await wait(450);
};
export const until = async (f, ms = 8000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(100)) if (await f().catch(() => false)) return true;
  return false;
};
/** 頁面畫好、內容夠長可以捲。 */
export const ready = (p, tall = 0) => until(() => p.evaluate(`(() => { const e = (${main})(); return !!e && !document.getElementById("hg-frame") && e.scrollHeight - e.clientHeight >= ${tall}; })()`), 15_000);
/** 畫面上最靠上面的那一段字（位置對不對，看字最準）。 */
export const lineAt = (p) => p.evaluate(`(() => { const e = (${main})(); const r = e.getBoundingClientRect(); for (const y of [40, 80, 120, 160]) { const t = document.elementFromPoint(r.left + r.width / 4, r.top + y)?.closest('[role="listitem"],[role="button"],a,div')?.innerText?.trim(); if (t) return t.slice(0, 40); } return ""; })()`);
export const near = (a, b, d = 4) => Math.abs(a - b) <= d;
export const hide = (p) => p.evaluate(() => {
  Object.defineProperty(document, "visibilityState", { configurable: true, get: () => "hidden" });
  document.dispatchEvent(new Event("visibilitychange"));
});

export async function check(name, run) {
  if (only.length && !only.some((x) => name.includes(x))) return;
  const fails = [];
  const errs = [];
  let ctx;
  try {
    const begin = Date.now();
    await run((ok, why) => ok || fails.push(why), (o) => phone(o).then((x) => ((ctx = x.ctx), x.p.on("pageerror", (e) => errs.push(e.message.slice(0, 200))), x)));
    if (errs.length) fails.push(`畫面錯誤：${[...new Set(errs)].join("；")}`);
    console.log(`${fails.length ? "✗" : "✓"} ${name}（${((Date.now() - begin) / 1000).toFixed(1)} 秒）`);
  } catch (e) {
    fails.push(String(e).slice(0, 300));
    console.log(`✗ ${name}`);
  }
  for (const f of fails) console.log(`   ${f}`);
  bad += fails.length ? 1 : 0;
  await ctx?.close();
}

/** 全部跑完：有沒過的就用 1 離開。 */
export async function done() {
  await browser.close();
  console.log(bad ? `有 ${bad} 項沒過` : "全部通過");
  process.exit(bad ? 1 : 0);
}
