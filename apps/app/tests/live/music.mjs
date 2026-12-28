/**
 * 背景音樂：從首頁進聊天、管理中心都要一直播，不可以停一下再重來；試聽時讓開、聽完自己回來；短影音不放；工具列的靜音鈕管得住（要先開著本機網站）。
 *   node apps/app/tests/live/music.mjs 8802
 */
import { base, check, done, pathOf, ready, until, wait } from "./lib.mjs";

/** 記下每一段長的聲音（背景音樂每一段都超過十秒；音效都很短）從什麼時候放到什麼時候。cut＝被叫停的次數（先說好幾秒後接下一段的不算）。 */
const watch = () => {
  // 每次進來先是靜音（最後一項另外考）：這裡裝成已經進來過、聲音開著。
  sessionStorage.setItem("hg:in", "1");
  window.__tunes = [];
  window.__cut = 0;
  const P = AudioBufferSourceNode.prototype;
  const [start, stop] = [P.start, P.stop];
  P.start = function (...a) {
    if (this.buffer?.duration > 10) {
      const from = Math.max(a[0] ?? 0, this.context.currentTime);
      window.__tunes.push({ node: this, from, to: from + this.buffer.duration - (a[1] ?? 0), ms: performance.now(), size: this.buffer.duration, sum: this.buffer.getChannelData(0).slice(20000, 40000).reduce((x, y) => x + Math.abs(y), 0).toFixed(2) });
    }
    return start.apply(this, a);
  };
  P.stop = function (...a) {
    const t = window.__tunes.find((x) => x.node === this);
    if (t) {
      const at = a[0] ?? 0;
      if (at < this.context.currentTime + 2) window.__cut++;
      t.to = Math.min(t.to, at);
    }
    return stop.apply(this, a);
  };
};
const now = (p) => p.evaluate(() => ({ on: window.__tunes.filter((x) => x.node.context.state === "running" && x.from <= x.node.context.currentTime && x.node.context.currentTime < x.to - 0.05).length, all: window.__cut }));
const tap = (p, name) => p.getByRole("tab", { name }).or(p.getByRole("link", { name })).or(p.getByRole("button", { name })).first().tap();
const into = async (p, href) => {
  await until(() => p.locator(`a[href="${href}"]`).first().isVisible());
  await p.locator(`a[href="${href}"]`).first().tap();
  await until(async () => pathOf(p) === href);
};

await Promise.all([
  check("一碰就有聲音；整首接得上；每次進來都換一首，三次三首都不一樣", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    await ctx.addInitScript(watch);
    // 裝成 iPhone、iPad：一定要先碰過螢幕才准出聲（Chrome 有時候一打開就准）。
    await ctx.addInitScript(() => (delete Navigator.prototype.userAgentData, delete Navigator.prototype.userActivation));
    const heard = [];
    for (let i = 0; i < 3; i++) {
      await p.goto(`${base}/home`);
      ok(await ready(p), "首頁沒有畫出來");
      await wait(1500);
      const t = await p.evaluate(() => performance.now());
      await p.touchscreen.tap(8, 300);
      ok(await until(async () => (await now(p)).on === 1, 5000), "碰了以後沒有音樂");
      const [first] = await p.evaluate(() => window.__tunes.map((x) => ({ ms: x.ms, sum: x.sum })));
      ok(first.ms - t < 400, `碰了以後過 ${Math.round(first.ms - t)} 毫秒才有聲音`);
      console.log(`   第 ${i + 1} 次進來：碰了以後 ${Math.round(first.ms - t)} 毫秒出聲`);
      heard.push(first.sum);
    }
    ok(new Set(heard).size === 3, `三次進來放的是 ${heard.join("、")}`);
    ok(await until(() => p.evaluate(() => window.__tunes.length === 2 && window.__tunes[1].size > 40), 15_000), "整首沒有接上");
    const [a, b] = await p.evaluate(() => window.__tunes.map((x) => ({ from: x.from, to: x.to, sum: x.sum })));
    ok(a.sum === b.sum && b.from < a.to && a.to - b.from < 0.2, `接得不對：${JSON.stringify([a, b])}`);
    await wait(Math.max(0, 1000 * (b.from - (await p.evaluate(() => window.__tunes[0].node.context.currentTime)) + 1)));
    ok((await now(p)).on === 1, "接過去以後沒有聲音");
  }),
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
  check("工具列最右邊的靜音鈕：按一下音樂停、設定的兩個開關一起關；換到別頁、重新打開還是靜音；再按一下都回來", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    await ctx.addInitScript(watch);
    await p.goto(`${base}/home`);
    ok(await ready(p), "首頁沒有畫出來");
    // 碰標題旁邊的空白：碰到卡片會打開那一門課。
    await p.touchscreen.tap(195, 26);
    ok(await until(async () => (await now(p)).on === 1, 15_000), "首頁沒有音樂");
    const key = (off) => p.getByRole("button", { name: off ? /^現在是靜音/ : /^現在有聲音/ }).first();
    await key(false).tap();
    ok(await until(async () => (await now(p)).on === 0), "按了靜音，音樂還在放");
    ok(await key(true).isVisible(), "按了以後圖示沒有換成靜音");
    // 重新打開：伺服器先畫的那一顆就要是靜音的樣子（不等 App）。
    await p.goto(`${base}/me/settings`);
    ok(await p.evaluate(() => document.documentElement.classList.contains("q")), "先畫的外框不知道現在是靜音");
    ok(await ready(p), "設定沒有畫出來");
    const on = (name) => p.getByRole("switch", { name }).first().getAttribute("aria-checked");
    ok(await until(async () => (await on(/背景音樂/)) === "false" && (await on(/按鈕.*音/)) === "false"), "設定裡的兩個開關沒有一起關");
    await key(true).tap();
    ok(await until(async () => (await on(/背景音樂/)) === "true" && (await on(/按鈕.*音/)) === "true"), "再按一下，兩個開關沒有都回來");
    ok(await until(async () => (await now(p)).on === 1, 15_000), "再按一下，音樂沒有回來");
  }),
  check("每次進來先靜音，按一下才有音樂；同一次裡重新整理、換頁不會又靜音；關掉再進來又是靜音", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    const key = (x, off) => x.getByRole("button", { name: off ? /^現在是靜音/ : /^現在有聲音/ }).first();
    await p.goto(`${base}/home`);
    ok(await p.evaluate(() => document.documentElement.classList.contains("q")), "先畫的外框不是靜音");
    ok(await ready(p), "首頁沒有畫出來");
    ok(await until(() => key(p, true).isVisible()), "剛進來不是靜音");
    await key(p, true).tap();
    ok(await until(() => key(p, false).isVisible()), "按一下沒有打開");
    await p.reload();
    ok(!(await p.evaluate(() => document.documentElement.classList.contains("q"))), "重新整理又變靜音");
    ok(await ready(p), "首頁沒有畫出來");
    ok(await until(() => key(p, false).isVisible()), "重新整理又變靜音");
    const q = await ctx.newPage();
    await q.goto(`${base}/home`);
    ok(await ready(q), "首頁沒有畫出來");
    ok(await until(() => key(q, true).isVisible()), "關掉再進來沒有靜音");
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
