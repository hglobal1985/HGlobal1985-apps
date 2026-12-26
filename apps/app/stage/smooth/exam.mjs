/**
 * 順不順的考試：照杜杜龍真的滑的節奏（rhythm.json），配上真的 iPad 量到的 YouTube 快慢（fake.js），從頭滑到尾、再滑回來。
 *   三輪一起跑，每輪 27 次往下、27 次往回，大約一分鐘。回傳每一次等了多久才動。
 * 電腦很忙的時候每一次都會多等一點，所以分數沒過會自己再考一次（smooth.mjs）。
 */
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { startDemo } from "../demo/serve.mjs";
import { fake } from "./fake.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const beat = JSON.parse(readFileSync(new URL("./rhythm.json", import.meta.url), "utf8"));
const STEPS = [...beat["往下"].map((s) => [1, s]), ...beat["往回"].map((s) => [-1, s])];
const UA = "Mozilla/5.0 (iPhone; CPU iPhone OS 27_3 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/27.3 Mobile/15E148 Safari/604.1";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/** 在網頁裡看著：每換一支，從手指離開到秒數真的往前走，過了幾毫秒。 */
function watch() {
  if (window !== top) return;
  window.ManagedMediaSource = class {}; // 新的 iPhone 才有：舞台看到它才開四個播放器
  const list = (window.__waits = []);
  let from = 0;
  let up = 0;
  let id;
  let index = -1;
  let sec = 0;
  addEventListener("touchstart", (e) => (from = e.touches[0].clientY), true);
  addEventListener("touchend", (e) => {
    up = performance.now();
    if (Math.abs(e.changedTouches[0].clientY - from) < 8) for (const f of document.querySelectorAll("iframe")) f.contentWindow.postMessage('{"event":"點了"}', "*");
  }, true);
  setInterval(() => {
    const x = window.__stage?.state();
    if (!x?.reel) return;
    if (x.index !== index) list.push({ ms: null, muted: x.muted, since: list.length ? up : 0 });
    else if (x.reel.id === id) {
      const now = list.at(-1);
      if (now.ms === null && x.playing && x.sec > sec + 0.05) Object.assign(now, { ms: Math.round(performance.now() - now.since), muted: x.muted, at: x.reel.start });
      else if (now.ms !== null && x.muted) now.muted = true;
      return;
    }
    [index, id, sec] = [x.index, x.reel.id, x.sec];
  }, 30);
}

async function round(browser, url, seed) {
  const c = await browser.newContext({ viewport: { width: 402, height: 714 }, hasTouch: true, isMobile: true, userAgent: UA });
  await c.route(/youtube(-nocookie)?\.com\/embed\//, (r) => wait(350).then(() => r.fulfill({ contentType: "text/html; charset=utf-8", body: `<script>(${fake})(${seed})</script>` })));
  await c.route(/ytimg\.com/, (r) => r.fulfill({ status: 204, body: "" }));
  await c.addInitScript(watch);
  const p = await c.newPage();
  const errors = [];
  p.on("pageerror", (e) => errors.push(e.message));
  await p.goto(`${url}/?exam`, { waitUntil: "commit" });
  await p.waitForFunction(() => window.__waits?.[0]?.ms != null, null, { timeout: 15_000 });
  await wait(300);
  await p.touchscreen.tap(150, 300);
  const cdp = await c.newCDPSession(p);
  const touch = (type, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: y ? [{ x: 200, y }] : [] });
  let n = 1;
  await wait(300);
  for (const [way, stay] of STEPS) {
    await wait(stay * 1000);
    const y = way > 0 ? 600 : 250;
    await touch("touchStart", y);
    for (let j = 1; j <= 5; j++) await touch("touchMove", y - way * j * 70), await wait(10);
    await touch("touchEnd");
    n++;
    await p.waitForFunction((k) => window.__waits.length >= k && window.__waits.at(-1).ms != null, n, { timeout: 6000, polling: 30 }).catch(() => {});
  }
  const all = await p.evaluate(() => window.__waits);
  await c.close();
  return { first: all[0].ms, swipes: all.slice(1), errors };
}

/** 考一次：三輪加在一起的成績。 */
export async function exam({ port = 8824, seeds = [1, 2, 3] } = {}) {
  const demo = await startDemo({ port });
  const browser = await chromium.launch();
  try {
    const rounds = await Promise.all(seeds.map((s) => round(browser, demo.url, s)));
    const swipes = rounds.flatMap((r) => r.swipes);
    const ms = swipes.map((x) => x.ms ?? 9999);
    const over = (n) => ms.filter((x) => x > n).length;
    return {
      滑幾次: ms.length,
      第一支最久: Math.max(...rounds.map((r) => r.first)),
      超過半秒: over(500),
      "超過1.2秒": over(1200),
      最久: Math.max(...ms),
      變靜音: swipes.filter((x) => x.muted).length,
      從開頭播: swipes.filter((x) => x.at < 60).length,
      出錯: rounds.flatMap((r) => r.errors).length,
    };
  } finally {
    await browser.close();
    demo.close();
  }
}
