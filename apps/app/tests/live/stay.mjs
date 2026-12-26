/**
 * 停在原本的地方、沒有網路也看得到、換新版：用真的瀏覽器走一次（要先開著本機網站）。
 *   node apps/app/tests/live/stay.mjs 8802            全部
 *   node apps/app/tests/live/stay.mjs 8802 主畫面 離線   只跑名字裡有這些字的
 */
import { done, base, check, hide, lineAt, main, near, pathOf, ready, scrollTo, text, topOf, until, wait } from "./lib.mjs";

const jobs = [
  () => check("重新整理：找課停在原本的地方", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 600), "找課沒有畫出來");
    await scrollTo(p, 600);
    const [y, line] = [await topOf(p), await lineAt(p)];
    await p.reload();
    ok(await ready(p, 600), "重新整理以後沒有畫出來");
    ok(await until(async () => near(await topOf(p), y)), `原本在 ${y}，回來在 ${await topOf(p)}`);
    ok((await lineAt(p)) === line, `最上面原本是「${line}」，回來是「${await lineAt(p)}」`);
    await wait(2600);
    await p.touchscreen.tap(200, 400).catch(() => undefined);
    ok(near(await topOf(p), y), "停一下以後又跑掉了");
  }),
  () => check("進課程、重新整理、按上一頁：找課回到原本的地方", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 600), "找課沒有畫出來");
    await scrollTo(p, 500);
    const y = await topOf(p);
    await p.evaluate(`(${main})().querySelector('a[href^="/course/"], a[href^="/901/"], a[href^="/night/"]')?.scrollIntoView({ block: "center" })`);
    await wait(400);
    const at = await topOf(p);
    await p.evaluate(`(() => { const e = (${main})(); const r = e.getBoundingClientRect(); [...e.querySelectorAll('a[href]')].find((a) => { const b = a.getBoundingClientRect(); return b.top > r.top && b.bottom < r.bottom && /^\\/(course|901|902|903|night)\\//.test(a.getAttribute("href")); })?.click(); })()`);
    ok(await until(async () => pathOf(p) !== "/find"), `沒有進到課程（原本捲到 ${y}）`);
    const course = pathOf(p);
    await ready(p);
    await p.reload();
    ok(await ready(p), "課程重新整理以後沒有畫出來");
    ok(pathOf(p) === course, "重新整理以後不是同一門課");
    await p.goBack();
    ok(await until(async () => pathOf(p) === "/find"), "上一頁沒有回到找課");
    ok(await until(async () => near(await topOf(p), at)), `找課原本在 ${at}，回來在 ${await topOf(p)}`);
  }),
  () => check("主畫面 App 整個重開：回到上次那一頁、同一個位置，再按上一頁回短影音", async (ok, open) => {
    const { ctx, p } = await open({ icon: true });
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 600), "找課沒有畫出來");
    await scrollTo(p, 600);
    const y = await topOf(p);
    await hide(p);
    await p.close();
    const q = await ctx.newPage();
    await q.goto(`${base}/`);
    ok(await until(async () => pathOf(q) === "/find", 6000), `沒有回到上次那一頁：${q.url()}`);
    ok(await ready(q, 600), "沒有畫出來");
    ok(await until(async () => near(await topOf(q), y)), `原本在 ${y}，回來在 ${await topOf(q)}`);
    await q.goBack();
    ok(await until(() => q.evaluate(() => location.pathname === "/" && !!document.querySelector("#stage")?.childElementCount)), "按上一頁沒有回到短影音");
  }),
  () => check("離線：看過的頁打得開、點得進去；沒看過的說清楚；連上了自己換新", async (ok, open) => {
    const { ctx, p } = await open();
    await p.goto(`${base}/home`, { waitUntil: "commit" });
    ok(await ready(p), "首頁沒有畫出來");
    // 等離線程式登記好、把用到的程式檔存起來。
    ok(await until(() => p.evaluate(async () => (await caches.has("hg-files-1")) && (await (await caches.open("hg-files-1")).keys()).length > 5 && (await caches.has("hg-pages-1")) && !!(await (await caches.open("hg-pages-1")).match("/home"))), 25_000), "離線程式沒有準備好");
    for (const path of ["/find", "/course/12"]) {
      await p.goto(base + path);
      ok(await ready(p), `${path} 沒有畫出來`);
      await wait(1200);
    }
    const title = await p.title();
    await wait(1500);
    await ctx.setOffline(true);
    await p.reload();
    ok(await ready(p), "沒有網路時，看過的課程打不開");
    ok((await p.title()) === title, `課程標題不對：${await p.title()}`);
    ok(await until(async () => /沒有網路/.test(await p.evaluate(() => document.body.innerText))), "沒有說現在沒有網路");
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 100), "沒有網路時，找課打不開");
    await p.evaluate(`(${main})().querySelector('a[href="/course/12"]')?.click()`);
    if (pathOf(p) !== "/course/12") await p.evaluate(() => { history.pushState(null, "", "/course/12"); dispatchEvent(new PopStateEvent("popstate")); });
    ok(await until(async () => (await p.title()) === title), "沒有網路時，點不進看過的課程");
    await p.goto(`${base}/series/Award`);
    ok(await until(async () => /網路/.test(await text(p))), `沒看過的沒有說清楚：${(await text(p)).slice(0, 80)}`);
    await ctx.setOffline(false);
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await until(async () => !/沒有網路/.test(await p.evaluate(() => document.body.innerText)), 6000), "連上了，提示還在");
  }),
  () => check("再打開看過的頁：不等網路，先看到上次的，再自己換新", async (ok, open) => {
    const { ctx, p } = await open();
    await p.goto(`${base}/home`, { waitUntil: "commit" });
    await ready(p);
    // 從舊網站來的人，舊登入一直留在手機裡：也要重新確認是誰。
    await p.evaluate(() => localStorage.setItem("hglobal.learn.refresh", "old-login-of-this-phone"));
    ok(await until(() => p.evaluate(async () => !!(await navigator.serviceWorker.getRegistration("/"))?.active), 15_000), "離線程式沒有登記");
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    await ready(p);
    ok(await until(() => p.evaluate(async () => !!(await (await caches.open("hg-pages-1")).match("/find")))), "看過的頁沒有存");
    await p.close();
    const q = await ctx.newPage();
    const asked = [];
    q.on("request", (r) => asked.push(new URL(r.url()).pathname));
    await q.goto(`${base}/find`);
    ok(await q.evaluate(() => document.documentElement.hasAttribute("data-kept")), "還是等伺服器給的");
    ok(await ready(q), "沒有畫出來");
    ok(await until(async () => asked.some((x) => /\/api\/v3\/find$/.test(x))), "沒有在背後換新的");
    ok(await until(async () => asked.some((x) => /\/api\/v3\/boot$/.test(x))), "沒有重新確認是誰");
  }),
  () => check("有新版：這一頁照用、不自己重新整理；下一次換頁才換，返回鈕還退得回原本的地方", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    const sha = (x) => x.repeat(40);
    // 這一頁是舊版畫的（手機裡存的那一份），伺服器已經是新版。
    let old = true;
    await ctx.route((u) => u.pathname === "/find", async (r) => {
      const res = await r.fetch();
      const html = (await res.text()).replace(/"sha":"[^"]*"/, `"sha":"${sha("a")}"`);
      await r.fulfill({ response: res, body: old ? html.replace("<html", "<html data-kept") : html });
    });
    await ctx.route((u) => u.pathname === "/api/v3/boot", async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, json: { ...(await res.json()), sha: sha("b") } });
    });
    let loads = 0;
    p.on("load", () => loads++);
    const known = p.waitForResponse((r) => r.url().includes("/api/v3/boot"));
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 300), "找課沒有畫出來");
    await known;
    await wait(500);
    ok(loads === 1, "還沒換頁就自己重新整理了");
    ok(!/網站有新版/.test(await p.evaluate(() => document.body.innerText)), "剛打開就跳出提示");
    await scrollTo(p, 300);
    const y = await topOf(p);
    await p.evaluate(`(() => { const e = (${main})(); const r = e.getBoundingClientRect(); [...e.querySelectorAll('a[href]')].find((a) => { const b = a.getBoundingClientRect(); return b.top > r.top && b.bottom < r.bottom && !a.getAttribute("href").startsWith("/find"); })?.click(); })()`);
    ok(await until(async () => loads === 2 && pathOf(p) !== "/find"), `換頁時沒有換成新的（載入 ${loads} 次，在 ${pathOf(p)}）`);
    ok(await ready(p), "新的一頁沒有畫出來");
    ok((await p.evaluate(() => history.state?.hgPos)) === 1, "返回鈕不知道前面還有頁");
    old = false;
    await p.goBack();
    ok(await ready(p, 300), "上一頁沒有畫出來");
    ok(await until(async () => near(await topOf(p), y)), `原本在 ${y}，回來在 ${await topOf(p)}`);
  }),
];
// 兩項兩項做：全部一起跑，電腦忙的時候會等過頭，看起來像壞掉。
const next = async () => { for (let f; (f = jobs.shift()); ) await f(); };
await Promise.all([next(), next()]);
await done();
