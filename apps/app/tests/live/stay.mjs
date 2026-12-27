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
  () => check("進課程、重新整理、按上一頁：回到找課，全部收起", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/find`, { waitUntil: "commit" });
    ok(await ready(p, 600), "找課沒有畫出來");
    await scrollTo(p, 500);
    const y = await topOf(p);
    await p.evaluate(`(${main})().querySelector('a[href^="/course/"], a[href^="/901/"], a[href^="/night/"]')?.scrollIntoView({ block: "center" })`);
    await wait(400);
    await p.evaluate(`(() => { const e = (${main})(); const r = e.getBoundingClientRect(); [...e.querySelectorAll('a[href]')].find((a) => { const b = a.getBoundingClientRect(); return b.top > r.top && b.bottom < r.bottom && /^\\/(course|901|902|903|night)\\//.test(a.getAttribute("href")); })?.click(); })()`);
    ok(await until(async () => pathOf(p) !== "/find"), `沒有進到課程（原本捲到 ${y}）`);
    const course = pathOf(p);
    await ready(p);
    await p.reload();
    ok(await ready(p), "課程重新整理以後沒有畫出來");
    ok(pathOf(p) === course, "重新整理以後不是同一門課");
    await p.goBack();
    ok(await until(async () => pathOf(p) === "/find"), "上一頁沒有回到找課");
    ok(await ready(p), "找課沒有畫出來");
    ok(await until(() => p.evaluate(`!(${main})().querySelector("[aria-expanded=true]")`)), "回來沒有全部收起");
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
  () => check("有新版：按分頁列也會換成新的；短影音除外，它要一按就有畫面", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    const sha = (x) => x.repeat(40);
    await ctx.route((u) => ["/find", "/me", "/home"].includes(u.pathname), async (r) => {
      if (r.request().resourceType() !== "document") return r.fallback();
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace(/"sha":"[^"]*"/, `"sha":"${sha(loads ? "b" : "a")}"`).replace("<html", loads ? "<html" : "<html data-kept") });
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
    const tab = (name) => p.getByRole("tab", { name }).or(p.getByRole("link", { name })).or(p.getByRole("button", { name })).first().tap();
    await tab(/^短影音/);
    ok(await until(async () => pathOf(p) === "/"), "沒有換到短影音");
    ok(loads === 1, "按短影音時整頁重新載入，會看到黑畫面");
    await wait(600);
    await tab(/^我的/);
    ok(await until(async () => loads === 2 && pathOf(p) === "/me"), `按分頁列沒有換成新的（載入 ${loads} 次，在 ${pathOf(p)}）`);
    ok(await ready(p), "新的一頁沒有畫出來");
    await tab(/^首頁/);
    ok(await until(async () => pathOf(p) === "/home"), "沒有換到首頁");
    await wait(400);
    ok(loads === 2, "已經是新的了，還一直重新載入");
  }),
  () => check("佈景換新了：切回來馬上換成新的，停在同一個位置；正在看的短影音等按分頁才換", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    // 伺服器說的佈景檔案編號：new 以後就是新的一份，網頁和開機資料一起變。
    let files = "";
    const swap = (t) => (files ? t.replace(/data-look="[^/"]*\//, `data-look="${files}/`).replace(/"look":"[^/"]*\//g, `"look":"${files}/`) : t);
    await ctx.route((u) => ["/find", "/", "/home"].includes(u.pathname) || /^\/api\/v3\/(boot|version)$/.test(u.pathname), async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, body: swap(await res.text()) });
    });
    let loads = 0;
    p.on("load", () => loads++);
    const mark = () => p.evaluate(() => document.documentElement.dataset.look.split("/")[0]).catch(() => "");
    /** 離開再切回來；離上次問伺服器已經超過一分鐘。 */
    const back = () => p.evaluate(() => {
      const real = Date.now;
      Date.now = () => real() + 70_000 * (window.__n = (window.__n ?? 0) + 1);
      for (const v of ["hidden", "visible"]) {
        Object.defineProperty(document, "visibilityState", { configurable: true, get: () => v });
        document.dispatchEvent(new Event("visibilitychange"));
      }
    });
    await p.goto(`${base}/find`);
    ok(await ready(p, 600), "找課沒有畫出來");
    await wait(3000);
    await scrollTo(p, 500);
    const was = await topOf(p);
    ok(loads === 1 && was > 300, `佈景沒有變就重新整理了（${loads} 次）`);
    await back();
    await wait(1200);
    ok(loads === 1, "切回來時佈景一樣，不可以重新整理");
    files = "newlook001";
    await back();
    ok(await until(async () => loads === 2 && (await mark()) === files, 20_000), `切回來沒有換成新的（載入 ${loads} 次）`);
    ok(await until(async () => Math.abs((await topOf(p)) - was) < 60, 10_000), `換新以後沒有停在原本的地方：${was} → ${await topOf(p)}`);
    await wait(2500);
    ok(loads === 2, `一直重新整理（${loads} 次）`);
    // 正在看短影音：切回來不打斷，按分頁才換。
    await p.goto(`${base}/`);
    ok(await until(() => p.evaluate(() => !!document.querySelector("#root")?.childElementCount), 15_000), "App 沒有醒來");
    await wait(7000);
    const n = loads;
    files = "newlook002";
    await back();
    await wait(1500);
    ok(loads === n, "正在看的短影音被重新整理了");
    await p.getByRole("tab", { name: /^找課/ }).or(p.getByRole("link", { name: /^找課/ })).or(p.getByRole("button", { name: /^找課/ })).first().tap();
    ok(await until(async () => pathOf(p) === "/find" && (await mark()) === files, 20_000), "按分頁沒有換成新的佈景");
  }),
  () => check("有新版，但檔案還在背後上傳：按分頁列不會打斷；傳完再按才換新", async (ok, open) => {
    const { ctx, p } = await open({ sw: false });
    const sha = (x) => x.repeat(40);
    let loads = 0;
    let go;
    const hold = new Promise((r) => (go = r));
    await ctx.route((u) => ["/me/space", "/find", "/home"].includes(u.pathname), async (r) => {
      if (r.request().resourceType() !== "document") return r.fallback();
      const res = await r.fetch();
      await r.fulfill({ response: res, body: (await res.text()).replace(/"sha":"[^"]*"/, `"sha":"${sha(loads ? "b" : "a")}"`).replace("<html", loads ? "<html" : "<html data-kept") });
    });
    await ctx.route((u) => u.pathname === "/api/v3/boot", async (r) => {
      const res = await r.fetch();
      await r.fulfill({ response: res, json: { ...(await res.json()), sha: sha("b") } });
    });
    await ctx.route((u) => u.pathname === "/api/v3/files/upload", async (r) => (await hold, r.continue()));
    p.on("load", () => loads++);
    const known = p.waitForResponse((r) => r.url().includes("/api/v3/boot"));
    await p.goto(`${base}/me/space`, { waitUntil: "commit" });
    ok(await ready(p), "雲端檔案沒有畫出來");
    await known;
    const add = p.getByRole("button", { name: "放檔案進來" });
    // 第一次進來會先問資料對不對。
    await p.getByRole("button", { name: "正確" }).or(add).first().waitFor();
    if (!(await add.count())) await p.getByRole("button", { name: "正確" }).tap();
    await add.tap();
    await wait(500);
    const picked = p.waitForEvent("filechooser", { timeout: 8000 });
    picked.catch(() => undefined);
    await p.getByText("PDF、簡報、Word", { exact: false }).first().tap({ timeout: 8000 });
    await (await picked).setFiles({ name: "講義.txt", mimeType: "text/plain", buffer: Buffer.from("還在傳") });
    await p.getByText("私密", { exact: true }).first().tap({ timeout: 8000 });
    await wait(1200);
    const tab = (name) => p.getByRole("tab", { name }).or(p.getByRole("link", { name })).or(p.getByRole("button", { name })).first().tap();
    await tab(/^首頁$/);
    ok(await until(async () => pathOf(p) === "/home"), `沒有換到首頁，在 ${pathOf(p)}`);
    await wait(800);
    ok(loads === 1, "還在上傳就整頁重新載入，檔案會傳不上去");
    go();
    await wait(1500);
    await tab(/^找課$/);
    // 電腦忙的時候，整頁重新打開要好幾秒。
    ok(await until(async () => loads === 2 && pathOf(p) === "/find", 25_000), `傳完了還是沒有換成新的（載入 ${loads} 次，在 ${pathOf(p)}）`);
  }),
  () => check("換了新版：手機裡存的別的頁是舊版畫的，全部丟掉；同一版的留著", async (ok, open) => {
    const { p } = await open();
    await p.goto(`${base}/home`);
    ok(await ready(p), "首頁沒有畫出來");
    const names = () => p.evaluate(async () => (await (await caches.open("hg-pages-1")).keys()).map((k) => new URL(k.url).pathname).sort());
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.goto(`${base}/find`);
    ok(await until(async () => (await names()).includes("/find")), `找課沒有存起來：${await names()}`);
    // 假裝另外兩頁是上一版存的：一頁有記是哪一版，一頁是更早的（沒有記）。
    await p.evaluate(async () => {
      const box = await caches.open("hg-pages-1");
      const old = (ver) => new Response("<html>舊版</html>", { headers: { "content-type": "text/html", "x-hg-id": "partner", "x-hg-at": String(Date.now()), ...(ver ? { "x-hg-ver": ver } : {}) } });
      await box.put("/rank", old("older"));
      await box.put("/me", old(""));
      await (await caches.open("hg-next-1")).put("/__next", old("older"));
      await (await navigator.serviceWorker.getRegistration("/")).unregister();
    });
    await p.goto(`${base}/find`);
    await ready(p);
    await p.evaluate(() => navigator.serviceWorker.ready);
    await p.goto(`${base}/me/achievements`);
    ok(await until(async () => !(await names()).some((x) => x === "/rank" || x === "/me")), `舊版的頁還留著：${await names()}`);
    ok((await names()).includes("/find"), "同一版的也丟掉了");
    await p.goto(`${base}/me`);
    ok(!/舊版/.test(await text(p)), "打開還是舊版的那一頁");
  }),
];
// 兩項兩項做：全部一起跑，電腦忙的時候會等過頭，看起來像壞掉。
const next = async () => { for (let f; (f = jobs.shift()); ) await f(); };
await Promise.all([next(), next()]);
await done();
