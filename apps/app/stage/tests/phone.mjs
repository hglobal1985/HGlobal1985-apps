/**
 * 瀏覽器實測共用的：開一支示範手機、用手指滑和點、一項一項核對。
 * 要有 Playwright（NODE_PATH 找得到就好）。指令後面加幾個字＝只跑名字裡有這些字的。
 */
import { createRequire } from "node:module";
import { startDemo } from "../demo/serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
export const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
export const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
export const wait = (ms) => new Promise((r) => setTimeout(r, ms));
/** APP=real：連打包好的整個 App 一起（要先 npm run build -w @hg/app）。 */
export const demo = await startDemo({ port: Number(process.env.PORT ?? 8823), ...(process.env.APP ? { app: process.env.APP } : {}) });
export const browser = await chromium.launch();

/** 新的一支手機（自己的記憶、自己的離線程式）。 */
export async function device({ w = 390, h = 844, ua = PIXEL, touch = true, as } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch, userAgent: ua });
  if (as) await ctx.addCookies([{ name: "as", value: as, url: demo.url }, { name: "hg_in", value: "1", url: demo.url }]);
  return ctx;
}
/** 開一頁。ctx＝在同一支手機上再開一頁。 */
export async function open(path = "/", o = {}) {
  const ctx = o.ctx ?? (await device(o));
  const p = await ctx.newPage();
  p.errors = [];
  p.on("pageerror", (e) => p.errors.push(e.message));
  p.on("console", (m) => m.type() === "error" && !/ERR_INTERNET_DISCONNECTED|Failed to load resource|No available adapters/.test(m.text()) && p.errors.push(m.text()));
  await p.goto(demo.url + path);
  const cdp = await ctx.newCDPSession(p);
  const send = (type, x, y) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y }] });
  return Object.assign(p, {
    /** 手指從 y=from 滑到 to。 */
    async swipe({ x = 200, from = 600, to = 200, ms = 110, steps = 7, hold = 0 } = {}) {
      await send("touchStart", x, from);
      for (let i = 1; i <= steps; i++) await wait(ms / steps), await send("touchMove", x, from + ((to - from) * i) / steps);
      if (hold) await wait(hold);
      await send("touchEnd");
    },
    /** 手指橫著從 x=from 滑到 to；keep＝先不放開。 */
    async slide({ y = 420, from = 320, to = 80, ms = 110, steps = 7, hold = 0, keep = false } = {}) {
      await send("touchStart", from, y);
      for (let i = 1; i <= steps; i++) await wait(ms / steps), await send("touchMove", from + ((to - from) * i) / steps, y);
      if (hold) await wait(hold);
      if (!keep) await send("touchEnd");
    },
    drop: () => send("touchEnd"),
    async tap(x = 150, y = 300, ms = 40) {
      await send("touchStart", x, y);
      await wait(ms);
      await send("touchEnd");
    },
    /** 按右上角的喇叭打開聲音（每一次進來都先是靜音）。 */
    async loud() {
      const b = await p.locator(".tp .vo").boundingBox();
      await p.tap(b.x + b.width / 2, b.y + b.height / 2);
    },
    st: () => p.evaluate(() => { const s = window.__stage.state(); const v = document.querySelector(".pl.cu video"); return { i: s.index, id: s.reel?.id ?? null, tab: s.tab, muted: s.muted, playing: s.playing, sec: v?.currentTime, rate: v?.playbackRate, paused: v?.paused, note: document.querySelector(".ms").textContent }; }),
    until: (f, ms = 6000, arg = null) => p.waitForFunction(f, arg, { timeout: ms, polling: 30 }).then(() => true, () => false),
    playing: (ms) => p.waitForFunction(() => window.__stage?.state().playing, null, { timeout: ms ?? 6000, polling: 30 }).then(() => true, () => false),
  });
}
const only = process.argv.slice(2);
let bad = 0;
let done = 0;
export async function check(name, f) {
  if (only.length && !only.some((k) => name.includes(k))) return;
  const why = [];
  const ok = (x, words) => x || why.push(words);
  let p;
  try {
    p = await f(ok, (...a) => open(...a).then((x) => (p = x)));
  } catch (e) {
    why.push(e.message.split("\n")[0]);
  }
  if (p?.errors?.length) why.push(`瀏覽器有錯誤：${p.errors.slice(0, 2).join("；").slice(0, 300)}`);
  await p?.context().close();
  done++;
  if (why.length) bad++;
  console.log(`${why.length ? "✗" : "✓"} ${name}${why.length ? `\n    ${why.join("\n    ")}` : ""}`);
}
/** 全部跑完：收掉瀏覽器和示範伺服器，說結果。 */
export async function finish() {
  await browser.close();
  demo.close();
  console.log(`\n${done} 項，${bad ? `${bad} 項沒過` : "全部通過"}`);
  process.exit(bad ? 1 : 0);
}
