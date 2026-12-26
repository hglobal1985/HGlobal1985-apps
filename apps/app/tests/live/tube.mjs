/**
 * YouTube 自己的介面看不到、我們的時間軸和按鈕照舊：課程頁每一種畫面、小視窗、廣告、頻道卡片、食譜。
 *   node apps/app/tests/live/tube.mjs 8802            全部（要先開著本機網站）；用假的 YouTube（fake-yt.mjs）
 *   SHOTS=/某個資料夾 node …                            順便把每一種畫面存成圖，自己看過
 */
import { fakeYoutube } from "./fake-yt.mjs";
import { base, check, done, ready, until, wait } from "./lib.mjs";

/** 第一堂 16:9；第二堂資料上寫 16:9、其實是 4:3；第三堂是直的。 */
const SHAPES = { demoVideo02: 4 / 3, demoVideo03: 9 / 16 };
const LESSONS = { 橫的: "從一個決定開始", "4 比 3": "團隊的力量", 直的: "堅持的理由" };
const DEVICES = {
  "手機 390×844": {},
  "iPad 直 820×1180": { viewport: { width: 820, height: 1180 } },
  "iPad 橫 1180×820": { viewport: { width: 1180, height: 820 } },
  "電腦 1440×900": { viewport: { width: 1440, height: 900 }, isMobile: false, hasTouch: false },
};
const shot = async (p, name) => process.env.SHOTS && p.screenshot({ path: `${process.env.SHOTS}/${name.replace(/[ ：×/]/g, "")}.png` });
const btn = (p, name) => p.getByRole("button", { name, exact: true }).last();

/** 現在畫面上：看得到的範圍（film）、影片真的畫在哪（v）、YouTube 自己的東西各在哪、外框的樣子、正中間最上面那一塊是什麼。at＝第幾個外框的那一格。 */
async function look(p, root = '[data-player] iframe') {
  const f = p.locator(root).first();
  const film = await f.evaluate((e) => {
    const r = e.parentElement.getBoundingClientRect();
    // 裁掉的範圍：往上每一層 overflow: hidden 都算。
    let [x, y, x2, y2] = [r.x, r.y, r.right, r.bottom];
    for (let b = e.parentElement; b; b = b.parentElement) {
      if (getComputedStyle(b).overflow !== "hidden") continue;
      const q = b.getBoundingClientRect();
      [x, y, x2, y2] = [Math.max(x, q.x), Math.max(y, q.y), Math.min(x2, q.right), Math.min(y2, q.bottom)];
    }
    const i = e.getBoundingClientRect();
    return { x, y, x2, y2, opacity: Number(getComputedStyle(e).opacity), touch: getComputedStyle(e).pointerEvents, frame: { x: i.x, y: i.y } };
  });
  const inner = await (await (await f.elementHandle()).contentFrame()).evaluate(() => {
    const of = (id) => {
      const e = document.getElementById(id);
      if (getComputedStyle(e).display === "none") return null;
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, x2: r.right, y2: r.bottom };
    };
    return Object.fromEntries(["v", "t", "l", "y", "m", "w", "e"].map((k) => [k, of(k)]));
  });
  const put = (r) => r && { x: r.x + film.frame.x, y: r.y + film.frame.y, x2: r.x2 + film.frame.x, y2: r.y2 + film.frame.y };
  return { film, ...Object.fromEntries(Object.entries(inner).map(([k, r]) => [k, put(r)])) };
}
const seen = (r, film) => !!r && Math.min(r.x2, film.x2) - Math.max(r.x, film.x) > 0.5 && Math.min(r.y2, film.y2) - Math.max(r.y, film.y) > 0.5;
/** 正中間（YouTube 的暫停鈕、白圈圈）有沒有整個被不透明的黑圓或封面蓋住：拍下來看顏色不準，改問那一圈的每一點最上面是不是我們的實心圓。 */
const covered = (p, r) => p.evaluate(([x, y, x2, y2]) => {
  const [cx, cy, d] = [(x + x2) / 2, (y + y2) / 2, (x2 - x) / 2];
  const solid = (el, px, py) => {
    const s = getComputedStyle(el);
    if (s.backgroundColor === "rgb(0, 0, 0)" && parseFloat(s.borderTopLeftRadius) >= 20) {
      const q = el.getBoundingClientRect();
      const [w, h] = [q.width / 2, q.height / 2];
      const round = Math.min(w, h); // 圓、藥丸：兩頭是半圓
      const dx = Math.max(0, Math.abs(px - q.x - w) - (w - round));
      return Math.hypot(dx, py - q.y - h) <= round + 0.5;
    }
    return false;
  };
  return Array.from({ length: 16 }, (_, i) => [cx + Math.cos(i * Math.PI / 8) * d, cy + Math.sin(i * Math.PI / 8) * d]).every(([px, py]) => [...document.querySelectorAll("div, button")].some((el) => solid(el, px, py) && el.getBoundingClientRect().width < 400));
}, [r.x, r.y, r.x2, r.y2]);

/** 影片正在播、已經露出來：大小位置對、YouTube 的東西一樣都看不到。 */
async function clean(ok, p, where, root) {
  const s = await look(p, root);
  const { film, v } = s;
  ok(film.opacity === 1, `${where}：影片沒有露出來`);
  for (const [k, name] of [["x", "左"], ["y", "上"], ["x2", "右"], ["y2", "下"]]) ok(Math.abs(v[k] - film[k]) <= 1.5, `${where}：影片的${name}邊差了 ${(v[k] - film[k]).toFixed(1)} 點（要和看得到的範圍一樣）`);
  for (const [k, name] of [["t", "標題和頭像"], ["l", "複製連結"], ["y", "標誌"]]) ok(!seen(s[k], film), `${where}：看得到 YouTube 的${name}`);
  if (s.m) ok(await covered(p, s.m), `${where}：YouTube 的暫停鈕露出來了`);
  ok(film.touch === "none", `${where}：手指點得到 YouTube`);
  return s;
}
/** 叫出控制列：手機點一下，電腦動一下滑鼠。 */
const wake = async (p, x, y) => {
  if (await p.evaluate(() => matchMedia("(pointer: coarse)").matches)) await p.touchscreen.tap(x, y);
  else await p.mouse.move(x, y).then(() => p.mouse.move(x + 5, y));
  await wait(200);
};
const mid = (f) => [(f.x + f.x2) / 2, f.y + 70];
const playing = (p) => until(async () => (await look(p)).film.opacity === 1, 10_000);
const course = async (open, o, extra) => {
  const { p, ctx } = await open({ sw: false, ...o });
  await fakeYoutube(ctx, { shapes: SHAPES, ...extra });
  await p.goto(`${base}/night/2026`, { waitUntil: "commit" });
  await ready(p);
  await until(() => p.locator("[data-player] iframe").count().then((n) => n > 0));
  return p;
};
const pick = (p, title) => p.getByText(title, { exact: true }).last().click();

for (const [device, o] of Object.entries(DEVICES))
  await check(`課程：${device}`, async (ok, open) => {
    const p = await course(open, o);
    ok((await look(p)).film.opacity < 0.05, "還沒按播放，YouTube 就露出來了");
    await shot(p, `${device}-0還沒播`);
    for (const [name, title] of Object.entries(LESSONS)) {
      await pick(p, title);
      ok(await until(() => playing(p).then(async (yes) => yes && !!(await look(p)).m), 10_000), `${name}：沒有播起來`);
      await wait(700); // 比例讀到了，格子擺好
      const s = await clean(ok, p, `${name}剛開始播`);
      ok(!!s.m, `${name}：假的暫停鈕沒有出來，這一項等於沒測`);
      const big = { 橫的: 16 / 9, "4 比 3": 4 / 3, 直的: 9 / 16 }[name];
      const r = (s.film.x2 - s.film.x) / (s.film.y2 - s.film.y);
      ok(Math.abs(r / big - 1) < 0.02, `${name}：畫面比例是 ${r.toFixed(3)}，應該是 ${big.toFixed(3)}`);
      await shot(p, `${device}-1${name}剛開始播`);
      await wait(4000);
      const later = await clean(ok, p, `${name}播了一下`);
      ok(!later.m && !(await p.locator('[data-player] [aria-label="暫停"]:visible').count()), `${name}：過了 4 秒，按鈕應該都收起來`);
      await shot(p, `${device}-2${name}播了一下`);
    }
    // 直的那一支繼續：暫停、再播、拉時間軸、播完。
    await wake(p, ...mid((await look(p)).film));
    await btn(p, "暫停").click();
    await wait(500);
    await clean(ok, p, "暫停");
    await shot(p, `${device}-3暫停`);
    await btn(p, "播放").click();
    await wait(500);
    ok(!!(await clean(ok, p, "接著播")).m, "接著播：假的暫停鈕沒有出來");
    await btn(p, "快轉 10 秒").click().catch(() => ok(false, "快轉鈕按不到"));
    await wait(80);
    const w = await look(p);
    if (w.w) ok(await covered(p, w.w), "快轉、等資料：YouTube 的白圈圈露出來了");
    await wait(500);
    await clean(ok, p, "快轉以後");
  });

await check("手機橫放全螢幕 844×390", async (ok, open) => {
  const p = await course(open, { viewport: { width: 844, height: 390 } });
  for (const [name, title] of Object.entries(LESSONS)) {
    await pick(p, title);
    ok(await playing(p), `${name}：沒有播起來`);
    await wait(500);
    await btn(p, "全螢幕").click();
    await until(() => p.locator('[data-player="full"]').count());
    await wait(500);
    const s = await clean(ok, p, `${name}全螢幕`);
    ok(Math.abs(s.film.y2 - s.film.y - 390) < 1, `${name}：全螢幕要上下頂滿，現在高 ${s.film.y2 - s.film.y}`);
    await shot(p, `橫放全螢幕-1${name}`);
    await wait(4200);
    await clean(ok, p, `${name}全螢幕，播了一下`);
    await shot(p, `橫放全螢幕-2${name}播了一下`);
    await wake(p, 200, 70);
    await btn(p, "離開全螢幕").click();
    await until(() => p.locator('[data-player="page"]').count());
  }
});

await check("小視窗、小圓球", async (ok, open) => {
  const p = await course(open, {});
  for (const [name, title] of Object.entries(LESSONS)) {
    await pick(p, title);
    ok(await playing(p), `${name}：沒有播起來`);
    await p.locator('a:visible, [role="tab"]:visible').filter({ hasText: "我的" }).last().click();
    ok(await until(() => p.locator('[data-player="small"]').count()), `${name}：沒有縮小`);
    await wait(700);
    await shot(p, `小圓球-${name}`);
    const ball = p.getByRole("button", { name: /展開成小視窗/ });
    if (await ball.count()) await ball.click();
    await wait(1200);
    await clean(ok, p, `${name}小視窗`);
    await shot(p, `小視窗-1${name}`);
    const film = p.getByRole("button", { name: /按住可以拖/ }).last();
    await film.click();
    await wait(300);
    await clean(ok, p, `${name}小視窗暫停`);
    await film.click();
    await wait(500);
    ok(!!(await clean(ok, p, `${name}小視窗再播`)).m, "小視窗再播：假的暫停鈕沒有出來");
    await wait(4200);
    await clean(ok, p, `${name}小視窗，播了一下`);
    await shot(p, `小視窗-2${name}播了一下`);
    await p.goBack();
    await until(() => p.locator('[data-player="page"]').count());
    await wait(600);
  }
});

await check("廣告：等 8 秒說一聲，打開原本的畫面按略過，影片一動就自己收回來", async (ok, open) => {
  const p = await course(open, {}, { ads: ["demoVideo01"] });
  await pick(p, LESSONS.橫的);
  await wait(6500);
  const pill = p.getByRole("button", { name: /看 YouTube 原本的畫面/ });
  ok(!(await pill.count()), "才 6.5 秒就說在播廣告，太早了");
  ok(await until(() => pill.count(), 4000), "等了很久還是沒有說");
  await shot(p, "廣告-1說一聲");
  await pill.click();
  await wait(300);
  const s = await look(p);
  ok(s.film.opacity === 1 && s.film.touch === "auto", "原本的畫面沒有露出來，或按不到");
  await shot(p, "廣告-2原本的畫面");
  await btn(p, "回到原來的播放器").click();
  await wait(200);
  ok((await look(p)).film.touch === "none", "按了收回，還按得到 YouTube");
  await pill.click();
  await p.frameLocator("[data-player] iframe").getByText("略過").click();
  ok(await until(async () => (await look(p)).film.touch === "none", 3000), "影片動了，沒有自己收回來");
  await wait(300);
  await clean(ok, p, "廣告以後");
  ok(!(await pill.count()), "影片在播了，那一顆還在");
  await shot(p, "廣告-3自己收回來");
});
await check("平常播 12 秒：不會跳出「可能在播廣告」", async (ok, open) => {
  const p = await course(open, {});
  await pick(p, LESSONS.橫的);
  let bad = false;
  for (let i = 0; i < 24; i++) (await wait(500), (bad ||= (await p.getByRole("button", { name: /看 YouTube 原本的畫面/ }).count()) > 0));
  ok(!bad, "沒有廣告也跳出來了");
});

await check("播完：封面蓋著，看不到「更多影片」；再看一次也不會閃出來", async (ok, open) => {
  const p = await course(open, {});
  await pick(p, LESSONS.直的);
  ok(await playing(p), "沒有播起來");
  await wait(600);
  // 拉到最後
  const bar = p.getByRole("slider").first();
  const b = await bar.boundingBox();
  await p.mouse.click(b.x + b.width - 2, b.y + b.height / 2);
  ok(await until(async () => (await look(p)).film.opacity < 0.05, 15_000), "播完了，YouTube 的畫面還露著");
  await wait(300);
  await shot(p, "播完-1");
  const again = p.getByRole("button", { name: /再看一次|先不要/ }).last();
  ok(await again.count(), "沒有「再看一次」");
});

await check("Line 雲端頻道的卡片：自動預覽也一樣乾淨", async (ok, open) => {
  const { p, ctx } = await open({ sw: false });
  await fakeYoutube(ctx, { shapes: SHAPES });
  await ctx.route(/\/api\/v3\/channel(\?|$)/, async (r) => {
    const res = await r.fetch();
    const d = await res.json();
    d.items = d.items.slice(0, 2).map((x, i) => ({ ...x, kind: "youtube", play: undefined, ref: ["demoVideo01", "demoVideo03"][i], image: "/icon-512.png" }));
    await r.fulfill({ response: res, json: { ...d, next: null } });
  });
  await p.goto(`${base}/channel`, { waitUntil: "commit" });
  await ready(p);
  const first = '#root iframe[src*="youtube"]';
  ok(await until(async () => (await look(p, first)).film.opacity === 1, 10_000), "沒有自己播");
  await wait(400);
  ok(!!(await clean(ok, p, "頻道第一張", first)).m, "假的暫停鈕沒有出來");
  await shot(p, "頻道-1");
  await wait(4500);
  ok(!(await clean(ok, p, "頻道第一張，播了一下", first)).m, "4 秒以後還有");
  await shot(p, "頻道-2播了一下");
});

await check("食譜文章裡的影片：原地播、可以暫停、快轉、全螢幕", async (ok, open) => {
  const { p, ctx } = await open({ sw: false });
  await fakeYoutube(ctx, { shapes: SHAPES });
  const card = { id: "r1", no: 1, path: "/icook/001", title: "番茄燉飯", kind: { id: "k", name: "主食" }, state: "on", pic: null, photos: 0, videos: 2, by: "林示範", center: "示範一中心", at: "2026-12-20T00:00:00Z", mine: false };
  const parts = [{ text: "材料：\n番茄 3 顆\n米 2 杯" }, { video: "youtube", ref: "demoVideo01" }, { text: "做法：\n番茄切塊，和米一起煮 20 分鐘。" }, { video: "youtube", ref: "demoVideo03" }];
  await ctx.route(/\/api\/v3\/recipes\/r1(\?|$)/, (r) => r.fulfill({ json: { ...card, body: "", parts, pics: [], author: null, views: 3, edit: false, manage: false } }));
  await p.goto(`${base}/recipes/r1`, { waitUntil: "commit" });
  await ready(p);
  const covers = p.getByRole("button", { name: /播放影片/ });
  ok(await until(() => covers.count().then((n) => n === 2)), "兩支影片的封面沒有出來");
  const mine = '#root iframe[title="影片"]';
  for (const i of [1, 0]) {
    const name = ["橫的", "直的"][i];
    await covers.nth(i).click();
    const at = `:nth-match(${mine}, 1)`;
    const live = async () => (await look(p, at)).film.opacity === 1;
    ok(await until(live, 10_000), `${name}：沒有播起來`);
    await wait(400);
    ok(!!(await clean(ok, p, `食譜${name}`, at)).m, "假的暫停鈕沒有出來");
    await shot(p, `食譜-1${name}`);
    await wait(4200);
    await clean(ok, p, `食譜${name}，播了一下`, at);
    await p.locator(at).evaluate((e) => e.parentElement.parentElement.scrollIntoView({ block: "center" }));
    const f = (await look(p, at)).film;
    await wake(p, (f.x + f.x2) / 2, f.y + 30);
    await btn(p, "暫停").click();
    await wait(300);
    await clean(ok, p, `食譜${name}暫停`, at);
    await shot(p, `食譜-2${name}暫停`);
  }
  await btn(p, "全螢幕").click();
  ok(await until(() => p.locator('[data-player="full"]').count()), "沒有全螢幕");
  ok(await playing(p), "全螢幕沒有接著播");
  await wait(500);
  await clean(ok, p, "食譜全螢幕");
  await shot(p, "食譜-3全螢幕");
});
await done();
