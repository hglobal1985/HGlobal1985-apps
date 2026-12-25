/**
 * 短影音舞台的瀏覽器實測：真的開瀏覽器、真的用手指滑，一項一項核對。
 *   node --no-warnings apps/app/stage/tests/live.mjs            全部
 *   node --no-warnings apps/app/stage/tests/live.mjs 滑 字幕     只跑名字裡有這些字的
 * 要有 Playwright（NODE_PATH 找得到就好）。YouTube 連不到時，那幾項會寫「略過」。
 */
import { createRequire } from "node:module";
import { startDemo } from "../demo/serve.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const PORT = Number(process.env.PORT ?? 8823);
const PIXEL = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const demo = await startDemo({ port: PORT });
const browser = await chromium.launch();

/** 開一頁：手機尺寸、觸控。 */
async function open(path = "/", { w = 390, h = 844, ua = PIXEL, touch = true, as } = {}) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: 1, isMobile: touch, hasTouch: touch, userAgent: ua });
  if (as) await ctx.addCookies([{ name: "as", value: as, url: demo.url }]);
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
    async tap(x = 150, y = 300, ms = 40) {
      await send("touchStart", x, y);
      await wait(ms);
      await send("touchEnd");
    },
    st: () => p.evaluate(() => { const s = window.__stage.state(); const v = document.querySelector(".pl.cu video"); return { i: s.index, id: s.reel?.id ?? null, tab: s.tab, muted: s.muted, playing: s.playing, sec: v?.currentTime, rate: v?.playbackRate, paused: v?.paused, note: document.querySelector(".ms").textContent }; }),
    until: (f, ms = 6000) => p.waitForFunction(f, null, { timeout: ms, polling: 30 }).then(() => true, () => false),
    playing: (ms) => p.waitForFunction(() => window.__stage?.state().playing, null, { timeout: ms ?? 6000, polling: 30 }).then(() => true, () => false),
  });
}
const only = process.argv.slice(2);
let bad = 0;
let done = 0;
async function check(name, f) {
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

await check("第一支：一打開就在播、是靜音、下一頁也畫好了", async (ok, go) => {
  const p = await go();
  ok(await p.playing(4000), "沒有自己播");
  const s = await p.st();
  ok(s.muted && s.i === 0, `狀態不對 ${JSON.stringify(s)}`);
  ok(await p.until(() => document.querySelectorAll(".pg").length >= 3), "後面兩頁沒畫");
  ok(s.note.includes("點一下開聲音") || (await p.until(() => document.querySelector(".ms").textContent.includes("點一下開聲音"))), "沒提示點一下開聲音");
  return p;
});
await check("點一下：第一次開聲音不暫停，第二次暫停，第三次繼續", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.tap();
  await wait(500);
  let s = await p.st();
  ok(!s.muted && !s.paused, `第一下應該開聲音而且繼續播 ${JSON.stringify(s)}`);
  await wait(400);
  await p.tap();
  await wait(450);
  s = await p.st();
  ok(s.paused && !s.playing, "第二下沒有暫停");
  await p.tap();
  await wait(500);
  ok(!(await p.st()).paused, "第三下沒有繼續");
  return p;
});
await check("連點兩下按讚，不會暫停；再按右邊的讚收回", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.tap();
  await wait(900);
  const n = () => p.evaluate(() => ({ on: document.querySelector(".cu [data-a=like]").classList.contains("on"), liked: window.__stage.state().reel.liked }));
  await p.tap(180, 320, 30);
  await wait(90);
  await p.tap(182, 322, 30);
  await wait(400);
  ok((await n()).on && (await n()).liked, "連點兩下沒有按讚");
  ok(!(await p.st()).paused, "連點兩下被當成暫停");
  await p.evaluate(() => document.querySelector(".cu [data-a=like]").click());
  await wait(100);
  ok(!(await n()).on, "再按一次沒有收回");
  return p;
});
await check("長按 2 倍速，放開恢復", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.tap();
  await wait(900);
  const t = p.tap(150, 320, 900);
  await wait(650);
  ok((await p.st()).rate === 2, "沒有變 2 倍");
  await t;
  await wait(200);
  const s = await p.st();
  ok(s.rate === 1 && !s.paused, `放開沒恢復 ${JSON.stringify(s)}`);
  return p;
});
await check("滑一下：0.2 秒內到下一支，馬上播；滑回來也是", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(900);
  await p.swipe();
  await wait(230);
  ok((await p.st()).i === 1, "沒有換到下一支");
  ok(await p.evaluate(() => Math.abs(document.querySelector(".pg.cu").getBoundingClientRect().top) < 1), "沒有對齊");
  ok(await p.playing(1500), "下一支沒有馬上播");
  await wait(600);
  await p.swipe({ from: 250, to: 650 });
  await wait(230);
  ok((await p.st()).i === 0 && (await p.playing(1200)), "滑回來沒有馬上播");
  return p;
});
await check("用力甩也只換一支；輕輕動一下、拖一半又放回去都不換", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(600);
  await p.swipe({ from: 780, to: 20, ms: 60, steps: 5 });
  await wait(400);
  ok((await p.st()).i === 1, "用力甩跳了不只一支");
  await p.swipe({ from: 500, to: 440, ms: 300, steps: 6, hold: 200 });
  await wait(300);
  ok((await p.st()).i === 1, "輕輕動一下就換了");
  await p.swipe({ from: 100, to: 500, ms: 300, steps: 8, hold: 150 });
  await wait(300);
  ok((await p.st()).i === 0, "慢慢拖超過四分之一應該要換");
  return p;
});
await check("第一支往下拉：拉得動一點、會彈回去", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.swipe({ from: 200, to: 700 });
  await wait(300);
  ok((await p.st()).i === 0, "跑掉了");
  ok(await p.evaluate(() => Math.abs(document.querySelector(".pg.cu").getBoundingClientRect().top) < 1), "沒有彈回去");
  return p;
});
await check("播完自己換下一支；留言開著就原地重播", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(700);
  const end = () => p.evaluate(() => { const v = document.querySelector(".pl.cu video"); v.currentTime = window.__stage.state().reel.end - 0.6; });
  await p.evaluate(() => window.__stage.talk(1));
  await end();
  await wait(1600);
  ok((await p.st()).i === 0 && (await p.st()).sec < 5, "留言開著不可以換，要從頭播");
  await p.evaluate(() => window.__stage.talk(0));
  await end();
  ok(await p.until(() => window.__stage.state().index === 1, 3000), "播完沒有換下一支");
  return p;
});
await check("拖時間軸：放開就從那裡播", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(300);
  const b = await p.evaluate(() => { const r = document.querySelector(".br").getBoundingClientRect(); return { x: r.left, y: r.top + r.height / 2, w: r.width }; });
  const cdp = await p.context().newCDPSession(p);
  const t = (type, x) => cdp.send("Input.dispatchTouchEvent", { type, touchPoints: type === "touchEnd" ? [] : [{ x, y: b.y }] });
  await t("touchStart", b.x + b.w * 0.2);
  await t("touchMove", b.x + b.w * 0.5);
  ok(await p.evaluate(() => /0:12 \/ 0:24/.test(document.querySelector(".br u").textContent)), "沒有顯示時間");
  await t("touchEnd");
  await wait(700);
  const s = await p.st();
  ok(s.sec > 11.5 && s.sec < 14 && !s.paused && s.i === 0, `沒有從那裡播 ${JSON.stringify(s)}`);
  return p;
});
await check("字幕：預設顯示、可以關、下次記得", async (ok, go) => {
  const p = await go("/?first=m2");
  await p.playing();
  ok(await p.until(() => document.querySelector(".cu .cp").textContent.length > 2, 4000), "沒有出現字幕");
  await p.tap();
  await wait(800);
  await p.evaluate(() => document.querySelector("[data-a=cc]").click());
  await wait(400);
  ok(await p.evaluate(() => document.querySelector(".cu .cp").textContent === ""), "關掉後還在");
  ok(await p.evaluate(() => localStorage.getItem("reels_cc_on") === "0"), "沒有記住");
  return p;
});
await check("App 還沒好就按留言：先記著，接手後馬上打開；之後的動作直接交給它", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.tap();
  await wait(800);
  await p.evaluate(() => document.querySelector(".cu [data-a=comments]").click());
  await wait(100);
  const got = await p.evaluate(async () => {
    const list = [];
    window.__stage.attach({ action: (a) => list.push(a.type), events: () => undefined });
    await new Promise((r) => setTimeout(r, 60));
    document.querySelector(".cu [data-a=share]").click();
    return list;
  });
  ok(got.join() === "comments,share", `收到 ${got.join()}`);
  return p;
});
await check("留言小卡：影片縮上去、不能換支、有靜音和讚；收起來恢復", async (ok, go) => {
  const p = await go();
  await p.playing();
  await wait(300);
  await p.evaluate(() => window.__stage.talk(1));
  await p.swipe();
  await wait(300);
  ok((await p.st()).i === 0, "留言開著還能換支");
  const box = await p.evaluate(() => { const r = document.querySelector(".pl.cu").getBoundingClientRect(); return { h: r.height, b: r.bottom, vo: !!document.querySelector(".mi .vo"), like: !!document.querySelector(".mi [data-a=like]") }; });
  ok(box.b < 844 * 0.42 && box.vo && box.like, `小卡不對 ${JSON.stringify(box)}`);
  await p.evaluate(() => window.__stage.talk(0));
  await p.swipe();
  await wait(300);
  ok((await p.st()).i === 1, "收起來後不能滑");
  return p;
});
await check("電腦：滾輪一次一支、方向鍵、空白鍵、M", async (ok, go) => {
  const p = await go("/", { w: 1440, h: 900, touch: false, ua: PIXEL.replace("Linux; Android 14; Pixel 7", "Windows NT 10.0; Win64; x64").replace("Mobile ", "") });
  await p.playing();
  await p.mouse.move(500, 400);
  for (let i = 0; i < 12; i++) await p.mouse.wheel(0, 120), await wait(16);
  await wait(500);
  ok((await p.st()).i === 1, `用力滾一下變成第 ${(await p.st()).i} 支`);
  await p.keyboard.press("ArrowDown");
  await wait(400);
  ok((await p.st()).i === 2, "方向鍵往下沒反應");
  await p.keyboard.press("ArrowUp");
  await wait(600);
  ok((await p.st()).i === 1, "方向鍵往上沒反應");
  const m = (await p.st()).muted;
  await p.keyboard.press("m");
  await wait(100);
  ok((await p.st()).muted !== m, "M 沒有切換聲音");
  await p.keyboard.press("Space");
  await wait(200);
  ok((await p.st()).paused, "空白鍵沒有暫停");
  return p;
});
await check("斷網說清楚，連回來就收掉", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.context().setOffline(true);
  await wait(300);
  ok((await p.st()).note.includes("沒有連上網路"), "斷網沒說");
  await p.context().setOffline(false);
  await wait(300);
  ok(!(await p.st()).note.includes("沒有連上網路"), "連回來還留著");
  return p;
});
await check("離開再回來：停住、從同一秒接著播、回到有聲音", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.tap();
  await wait(1200);
  await p.evaluate(() => document.querySelector(".tp .vo").click());
  await p.evaluate(() => window.__stage.hide());
  const a = (await p.st()).sec;
  await wait(600);
  const b = await p.st();
  ok(b.paused && Math.abs(b.sec - a) < 0.2, "離開後沒有停住");
  await p.evaluate(() => window.__stage.show());
  await wait(600);
  const c = await p.st();
  ok(!c.paused && c.sec > b.sec && c.sec < b.sec + 1.5, `沒有接著播 ${b.sec} → ${c.sec}`);
  ok(!c.muted, "回來沒有回到有聲音");
  return p;
});
await check("離開後繼續播聲音（自己打開的）", async (ok, go) => {
  const p = await go();
  await p.evaluate(() => localStorage.setItem("hg_reels_bg_audio", "1"));
  await p.playing();
  await p.tap();
  await wait(600);
  await p.evaluate(() => window.__stage.hide());
  await wait(500);
  ok(!(await p.st()).paused, "應該繼續播");
  await p.evaluate(() => window.__stage.show());
  await wait(200);
  ok(!(await p.st()).paused && (await p.evaluate(() => !document.getElementById("stage").classList.contains("bk"))), "回來狀態不對");
  return p;
});
await check("換頁再按上一頁：接著看同一支", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.swipe();
  await wait(500);
  const a = await p.st();
  await p.goto(`${demo.url}/find`);
  await wait(200);
  await p.goBack();
  await p.waitForFunction(() => window.__stage);
  await wait(300);
  const b = await p.st();
  ok(b.id === a.id, `回來變成 ${b.id}，原本是 ${a.id}`);
  ok(await p.playing(3000), "回來沒有播");
  return p;
});
await check("上方分頁：訂閱換一批、中心沒有內容時說清楚", async (ok, go) => {
  const p = await go();
  await p.playing();
  await p.evaluate(() => document.querySelector("[data-t=subs]").click());
  ok(await p.until(() => window.__stage.state().tab === "subs" && window.__stage.state().reel?.id === "r-y7"), "訂閱沒換");
  await p.evaluate(() => document.querySelector("[data-t=center]").click());
  ok(await p.until(() => !!document.querySelector(".em")), "中心沒說明");
  ok(await p.evaluate(() => /免費登入/.test(document.querySelector(".em").textContent)), "訪客沒有登入鈕");
  return p;
});
await check("快看完會自己抓下一批，一直滑得下去", async (ok, go) => {
  const p = await go("/?only=m");
  await p.playing();
  for (let i = 0; i < 6; i++) await p.keyboard.press("ArrowDown"), await wait(260);
  ok((await p.st()).i === 6, `滑到第 ${(await p.st()).i} 支就停了`);
  ok(await p.evaluate(() => document.querySelectorAll(".pg").length <= 4), "頁面沒有收掉");
  return p;
});
await check("會員：沒有登入邀請頁；按讚後自己排第一", async (ok, go) => {
  const p = await go("/", { as: "member" });
  await p.playing();
  ok(await p.evaluate(() => !document.querySelector(".pm") && window.__HG.who === "member"), "會員看到邀請頁");
  await p.evaluate(() => document.querySelector(".cu [data-a=like]").click());
  ok(await p.evaluate(() => /^林示範/.test(document.querySelector(".cu .lk span").textContent)), "自己沒有排第一");
  return p;
});
await check("行為紀錄：出現、開始、觀看、離開都有記", async (ok, go) => {
  demo.events.length = 0;
  const p = await go("/", { as: "member" });
  await p.playing();
  await wait(3600);
  await p.swipe();
  await wait(1200);
  await p.goto(`${demo.url}/find`);
  await wait(400);
  const kinds = new Set(demo.events.map((e) => e.kind));
  for (const k of ["start", "view", "show", "leave"]) ok(kinds.has(k), `沒有記到 ${k}`);
  ok(demo.events.find((e) => e.kind === "start")?.ms > 0, "沒有記到等了幾毫秒");
  return p;
});
await check("看完整版：網址帶著現在的秒數", async (ok, go) => {
  const p = await go("/?first=h1");
  await p.playing();
  await wait(1600);
  await p.evaluate(() => window.__stage.attach({ action: (a) => (window.__got = a), events: () => undefined }));
  await p.evaluate(() => document.querySelector(".cu [data-a=full]").click());
  const got = await p.evaluate(() => window.__got);
  ok(got?.type === "open" && /[?&]at=[1-9]\d*$/.test(got.href), `網址是 ${got?.href}`);
  return p;
});
for (const [who, ua] of [["安卓", PIXEL], ["iPhone 的識別字串", IPHONE]])
  await check(`YouTube 連滑五支都會動（${who}）`, async (ok, go) => {
    const p = await go("/?only=y", { ua });
    if (!(await p.playing(12_000))) return ok(false, "第一支沒動（這台連不到 YouTube 的話是正常的）"), p;
    for (let i = 1; i <= 5; i++) {
      await wait(900);
      await p.swipe();
      await wait(230);
      ok(await p.playing(6000), `第 ${i + 1} 支沒動`);
    }
    ok(await p.evaluate(() => document.querySelectorAll("iframe").length <= 2), "播放器超過兩個");
    return p;
  });

await browser.close();
demo.close();
console.log(`\n${done} 項，${bad ? `${bad} 項沒過` : "全部通過"}`);
process.exit(bad ? 1 : 0);
