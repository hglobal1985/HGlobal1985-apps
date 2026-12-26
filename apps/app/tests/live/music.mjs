/**
 * 背景音樂：從首頁進聊天、管理中心都要一直播，不可以停一下再重來；試聽時讓開、聽完自己回來；短影音不放（要先開著本機網站）。
 *   node apps/app/tests/live/music.mjs 8802
 */
import { base, check, done, pathOf, ready, until, wait } from "./lib.mjs";

/** 記下每一段長的聲音（背景音樂一首都超過十秒；音效都很短）什麼時候開始、什麼時候被叫停。 */
const watch = () => {
  window.__tunes = [];
  const P = AudioBufferSourceNode.prototype;
  const [start, stop] = [P.start, P.stop];
  P.start = function (...a) {
    if (this.buffer?.duration > 10) window.__tunes.push({ node: this, on: true, loop: this.loop });
    return start.apply(this, a);
  };
  P.stop = function (...a) {
    const t = window.__tunes.find((x) => x.node === this);
    // 開始的時候就先說好「播完兩次停」，那個不算叫停。
    if (t && !(a[0] > this.context.currentTime + 5)) t.on = false;
    return stop.apply(this, a);
  };
};
const now = (p) => p.evaluate(() => ({ on: window.__tunes.filter((x) => x.on).length, all: window.__tunes.length }));
const tap = (p, name) => p.getByRole("tab", { name }).or(p.getByRole("link", { name })).or(p.getByRole("button", { name })).first().tap();
const into = async (p, href) => {
  await until(() => p.locator(`a[href="${href}"]`).first().isVisible());
  await p.locator(`a[href="${href}"]`).first().tap();
  await until(async () => pathOf(p) === href);
};

await Promise.all([
  check("聊天、聊天室裡一直播；到短影音才停，離開又接回來", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    await ctx.addInitScript(watch);
    await p.goto(`${base}/home`);
    ok(await ready(p), "首頁沒有畫出來");
    await p.touchscreen.tap(8, 300);
    ok(await until(async () => (await now(p)).on === 1, 15_000), "首頁沒有音樂");
    const n = (await now(p)).all;
    await tap(p, /^聊天/);
    await until(async () => pathOf(p) === "/chat");
    await p.locator('a[href^="/chat/"]:not([href="/chat/add"])').first().tap();
    ok(await until(async () => /^\/chat\/[^/]+$/.test(pathOf(p))), `沒有進到聊天室（在 ${pathOf(p)}）`);
    await wait(2500);
    const at = await now(p);
    ok(at.on === 1 && at.all === n, `聊天室裡音樂停過：${JSON.stringify(at)}`);
    await p.goBack();
    await until(async () => pathOf(p) === "/chat");
    await tap(p, /^短影音/);
    ok(await until(async () => (await now(p)).on === 0), "短影音還在放背景音樂");
    await tap(p, /^首頁/);
    ok(await until(async () => (await now(p)).on === 1), "離開短影音沒有接回來");
  }),
  check("管理中心一直播；試聽時讓開，停掉試聽自己回來", async (ok, open) => {
    const { ctx, p } = await open({ as: "super", sw: false });
    await ctx.addInitScript(watch);
    await p.goto(`${base}/me`);
    ok(await ready(p), "「我的」沒有畫出來");
    await p.touchscreen.tap(4, 400);
    ok(await until(async () => (await now(p)).on === 1, 15_000), "「我的」沒有音樂");
    const n = (await now(p)).all;
    await into(p, "/admin");
    await wait(2500);
    const at = await now(p);
    ok(at.on === 1 && at.all === n, `管理中心裡音樂停過：${JSON.stringify(at)}`);
    const jump = async (to) => {
      await p.evaluate((x) => { history.pushState(null, "", x); dispatchEvent(new PopStateEvent("popstate", { state: null })); }, to);
      return until(async () => p.getByRole("button", { name: /^試聽/ }).first().isVisible());
    };
    ok(await jump("/admin/music"), "背景音樂那一頁沒有打開");
    await p.getByRole("button", { name: /^試聽/ }).first().tap();
    ok(await until(async () => p.getByRole("button", { name: "停止" }).first().isVisible(), 15_000), "試聽沒有開始");
    await wait(2500);
    ok((await now(p)).on === 1, `試聽時同時有 ${(await now(p)).on} 首在播`);
    await p.getByRole("button", { name: "停止" }).first().tap();
    await wait(300);
    ok(await until(async () => (await now(p)).on === 1, 6000), "試聽停了，背景音樂沒有回來");
  }),
]);
await done();
