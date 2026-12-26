/** 量速度的手法：開一台「中階手機」、記下畫面什麼時候出來、下載了多少。給 run.mjs 用。 */
import { createRequire } from "node:module";

const { chromium } = createRequire(import.meta.url)("playwright");
export const PHONES = {
  安卓: { width: 390, height: 844, userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" },
  iPhone: { width: 390, height: 844, userAgent: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1" },
};
/** 4G 中等訊號：下載 1.6 Mbps、上傳 750 Kbps、來回 150 毫秒；手機比這台電腦慢 4 倍。 */
export const SLOW = { cpu: 4, latency: 150, down: (1.6 * 1024 * 1024) / 8, up: (750 * 1024) / 8 };

export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
export const middle = (list) => {
  const a = list.filter((x) => Number.isFinite(x)).sort((x, y) => x - y);
  return a.length ? a[Math.floor(a.length / 2)] : null;
};

/** 跟別的網站的框（YouTube）放在同一個程序裡，限速才套得到它。 */
const SOUND = { 安卓: "document-user-activation-required", iPhone: "user-gesture-required" };
/** 能不能有聲音照真的手機：安卓碰過這個網站就可以（YouTube 的框也算）；iPhone 每一支都要自己碰過。 */
export const launch = (who) => chromium.launch({ args: ["--disable-features=IsolateOrigins,site-per-process", "--disable-site-isolation-trials", `--autoplay-policy=${SOUND[who]}`] });

/** 一支新手機（什麼都沒存過）。 */
export async function phone(browser, name) {
  const p = PHONES[name];
  return browser.newContext({ viewport: { width: p.width, height: p.height }, deviceScaleFactor: 2, isMobile: true, hasTouch: true, userAgent: p.userAgent });
}
/** 開一個分頁：限速、記下載量。seen＝每個檔案收到多少、什麼時候。 */
export async function tab(ctx, { slow = SLOW } = {}) {
  const page = await ctx.newPage();
  const cdp = await ctx.newCDPSession(page);
  await cdp.send("Network.enable");
  await cdp.send("Network.emulateNetworkConditions", { offline: false, latency: slow.latency, downloadThroughput: slow.down, uploadThroughput: slow.up });
  await cdp.send("Emulation.setCPUThrottlingRate", { rate: slow.cpu });
  const seen = [];
  const names = new Map();
  let zero = 0;
  cdp.on("Network.requestWillBeSent", (e) => {
    names.set(e.requestId, e.request.url);
    if (!zero && e.type === "Document") zero = e.timestamp;
  });
  const got = new Map();
  const add = (id, time, bytes) => (seen.push({ url: names.get(id) ?? "", at: (time - zero) * 1000, bytes }), got.set(id, (got.get(id) ?? 0) + bytes));
  cdp.on("Network.dataReceived", (e) => add(e.requestId, e.timestamp, e.encodedDataLength));
  // 網頁本身的大小，瀏覽器要到最後才說。
  cdp.on("Network.loadingFinished", (e) => add(e.requestId, e.timestamp, Math.max(0, e.encodedDataLength - (got.get(e.requestId) ?? 0))));
  await page.addInitScript(() => {
    const t = (window.__t = { poster: 0, first: 0, busy: 0, moved: 0 });
    const see = (type, f) => {
      try {
        new PerformanceObserver((l) => l.getEntries().forEach(f)).observe({ type, buffered: true });
      } catch {
        /* 這個瀏覽器沒有這一種 */
      }
    };
    see("element", (e) => e.identifier === "poster" && !t.poster && (t.poster = e.renderTime || e.loadTime || e.startTime));
    see("paint", (e) => e.name === "first-contentful-paint" && (t.first = e.startTime));
    see("longtask", (e) => (t.busy += Math.max(0, e.duration - 50)));
  });
  return Object.assign(page, {
    cdp,
    seen,
    /** 到這個時間為止下載了幾 KB。 */
    kbUntil: (ms) => seen.filter((x) => x.at <= ms).reduce((n, x) => n + x.bytes, 0) / 1024,
    kbOf: (match) => seen.filter((x) => match(x.url)).reduce((n, x) => n + x.bytes, 0) / 1024,
    times: () => page.evaluate(() => ({ ...window.__t, play: performance.getEntriesByName("hg:play")[0]?.startTime ?? null })),
    until: (f, arg, ms = 20_000) => page.waitForFunction(f, arg, { timeout: ms, polling: "raf" }).then(() => true, () => false),
  });
}
/** 手指點一下（真的觸控事件）；回傳放開的那一刻（網頁的時間）。 */
export async function press(page, selector) {
  // 舞台和 App 各有一排分頁，同時只看得到一排：要按的是真的看得到的那一個。
  const b = await page.evaluate((s) => {
    for (const e of document.querySelectorAll(s)) {
      const r = e.getBoundingClientRect();
      const [x, y] = [r.left + r.width / 2, r.top + r.height / 2];
      if (r.width && e.contains(document.elementFromPoint(x, y))) return { x, y };
    }
    return null;
  }, selector);
  if (!b) throw new Error(`畫面上找不到要按的東西：${selector}`);
  await page.cdp.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: [b] });
  await wait(40);
  await page.evaluate(() => addEventListener("pointerup", () => (window.__up = performance.now()), { once: true, capture: true }));
  await page.cdp.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
/** 往上滑一支；記下每一格花多久（看有沒有卡）。 */
export async function flick(page) {
  const s = (type, y) => page.cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x: 190, y }] });
  await page.evaluate(() => {
    window.__frames = [];
    let last = performance.now();
    const end = last + 600;
    const f = (t) => (window.__frames.push(t - last), (last = t), t < end && requestAnimationFrame(f));
    requestAnimationFrame(f);
    addEventListener("pointerup", () => (window.__up = performance.now()), { once: true, capture: true });
    addEventListener("touchend", () => (window.__up = performance.now()), { once: true, capture: true });
  });
  await s("touchStart", 600);
  for (let i = 1; i <= 8; i++) await wait(14), await s("touchMove", 600 - i * 50);
  await s("touchEnd");
}
/** 等它在背後把下一次要用的整頁準備好。 */
export async function nextReady(page, ms = 40_000) {
  for (const end = Date.now() + ms; Date.now() < end; await wait(300))
    if (await page.evaluate(async () => (await caches.has("hg-next-1")) && !!(await (await caches.open("hg-next-1")).match("/__next")))) return true;
  return false;
}
/** 換到首頁：從手指放開，到首頁的內容（不是灰色骨架）真的畫在畫面上。在頁面裡自己記，不算工具來回的時間。
 *  用 textContent：innerText 會逼手機多排一次版，量的動作自己就吃掉三十幾毫秒。 */
export async function toHome(page) {
  await page.evaluate(() => {
    const root = document.querySelector("#root");
    const look = () => {
      if (!window.__up || window.__full || !document.getElementById("stage").hidden || !/今天|排行榜|新上架/.test(root.textContent)) return;
      window.__full = 1;
      requestAnimationFrame(() => {
        const c = new MessageChannel();
        c.port1.onmessage = () => (window.__full = performance.now());
        c.port2.postMessage(0);
      });
    };
    new MutationObserver(look).observe(document.body, { childList: true, subtree: true, characterData: true, attributes: true, attributeFilter: ["hidden"] });
  });
  await press(page, '#stage .nv a[data-t="home"], #root [role="tab"][aria-label="首頁"]');
  if (!(await page.until(() => window.__full > 1, null, 8000))) throw new Error("首頁內容沒有出來");
  return page.evaluate(() => window.__full - window.__up);
}
/** 把離線程式關掉：下一次打開要重新叫醒它，和手機隔一陣子再打開一樣。 */
export async function sleepSw(ctx) {
  const p = await ctx.newPage();
  const s = await ctx.newCDPSession(p);
  await s.send("ServiceWorker.enable");
  await s.send("ServiceWorker.stopAllWorkers").catch(() => undefined);
  await p.close();
}
