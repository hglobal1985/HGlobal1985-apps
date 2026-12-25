/**
 * App 接手舞台的瀏覽器實測（要先 npm run build -w @hg/app）：
 *   node --no-warnings apps/app/stage/tests/app.mjs            全部
 *   node --no-warnings apps/app/stage/tests/app.mjs 分頁        只跑名字裡有這些字的
 */
process.env.APP = "real";
const { check, demo, device, finish, open, wait } = await import("./phone.mjs");

const TAB = { home: 0, find: 1, reels: 2, chat: 3, me: 4 };
const press = (p, k) => p.locator("#root [role=tab]").nth(TAB[k]).click();
const st = (p) => p.evaluate(() => { const e = document.getElementById("stage"); const r = e.getBoundingClientRect(); const s = window.__stage.state(); const v = document.querySelector(".pl.cu video"); return { path: location.pathname, seen: !e.hidden, up: e.classList.contains("up"), box: [r.x, r.y, r.width, r.height].map(Math.round), playing: s.playing, i: s.index, id: s.reel?.id, muted: s.muted, sec: v?.currentTime ?? 0, paused: v?.paused }; });
/** 等 App 接手、舞台讓出分頁列。 */
const taken = (p) => p.until(() => document.getElementById("stage")?.classList.contains("up"), 15_000);

for (const [name, o, box] of [
  ["手機", {}, [0, 0, 390, 778]],
  ["平板橫式", { w: 1180, h: 820 }, [232, 0, 948, 820]],
  ["電腦", { w: 1440, h: 900, touch: false }, [232, 0, 1208, 900]],
])
  await check(`App 接手：影片不中斷，畫面一點都沒有動（${name}）`, async (ok, go) => {
    const p = await go("/", o);
    await p.playing(8000);
    const spots = () => p.evaluate(() => [".ps", ".tx .ti", ".sd [data-a=like]", ".tp", ".pl.cu"].map((q) => { const r = document.querySelector(`#stage .cu ${q}, #stage ${q}`)?.getBoundingClientRect(); return r ? [r.x, r.y, r.width, r.height].map((n) => Math.round(n)).join() : q; }).join(" / "));
    const a = await spots();
    const s0 = await st(p);
    ok(await taken(p), "App 一直沒有接手");
    const s = await st(p);
    ok(s.box.join() === box.join(), `舞台的位置 ${s.box}，應該是 ${box}`);
    const b = await spots();
    ok(a === b, `畫面跳動了：\n      ${a}\n      ${b}`);
    ok(s.playing && s.sec > s0.sec, "影片停了");
    return p;
  });
await check("換分頁：按下去就不見、不播；回來從同一秒接著播，而且有聲音", async (ok, go) => {
  const p = await go();
  await p.playing(8000);
  await taken(p);
  const a = await st(p);
  await press(p, "home");
  ok(await p.until(() => document.getElementById("stage").hidden, 400), "按了首頁，短影音還蓋在上面");
  await wait(600);
  const b = await st(p);
  ok(b.path === "/home" && b.paused, `離開後還在播 ${JSON.stringify(b)}`);
  await press(p, "reels");
  ok(await p.playing(2000), "回來沒有播");
  const c = await st(p);
  ok(c.id === a.id && c.sec >= a.sec && !c.muted, `回來不是接著看 ${JSON.stringify(c)}`);
  return p;
});
await check("再按一次短影音：重新推薦", async (ok, go) => {
  const p = await go("/?only=m");
  await p.playing(8000);
  await taken(p);
  await p.swipe();
  await wait(500);
  ok((await st(p)).i === 1, "沒有滑到第二支");
  await press(p, "reels");
  ok(await p.until(() => window.__stage.state().index === 0 && window.__stage.state().playing), "沒有回到第一支");
  return p;
});
await check("看完整版再按上一頁：回到同一支", async (ok, go) => {
  const p = await go("/?first=h1");
  await p.playing(8000);
  await taken(p);
  const a = await st(p);
  await p.evaluate(() => document.querySelector(".cu [data-a=full]").click());
  ok(await p.until(() => document.getElementById("stage").hidden), "沒有換到課程頁");
  ok(await p.evaluate(() => /[?&]at=\d+/.test(location.search)), "網址沒有帶秒數");
  await p.goBack();
  ok(await p.playing(3000), "回來沒有播");
  ok((await st(p)).id === a.id, "回來不是同一支");
  return p;
});
await check("先開在首頁：短影音先準備好、不先載影片；按過去就有畫面、有聲音", async (ok, go) => {
  const p = await go("/home");
  ok(await p.until(() => window.__stage, 15_000), "沒有先準備");
  ok(await p.evaluate(() => document.getElementById("stage").hidden && document.querySelectorAll(".pg").length === 3 && !document.querySelector("#stage video, #stage iframe")), "還沒進去就載了影片");
  const t = await p.evaluate(() => new Promise((done) => {
    const a = performance.now();
    document.querySelectorAll("#root [role=tab]")[2].click();
    const look = () => { const i = document.querySelector("#stage:not([hidden]) .ps img"); if (i?.complete && i.naturalWidth) done(performance.now() - a); else requestAnimationFrame(look); };
    look();
  }));
  ok(t < 200, `按下去 ${Math.round(t)} 毫秒才有畫面`);
  ok(await p.playing(4000), "沒有播");
  ok(!(await st(p)).muted, "按了才進來的，應該直接有聲音");
  return p;
});
await check("最上面多一條提示（沒有網路）：短影音往下讓，不會蓋住它", async (ok, go) => {
  const p = await go();
  await p.playing(8000);
  await taken(p);
  await wait(2500); // 等它把提示條的程式先下載好
  await p.context().setOffline(true);
  ok(await p.until(() => document.getElementById("stage").getBoundingClientRect().top >= 40, 4000), "提示條被蓋住了");
  await p.context().setOffline(false);
  ok(await p.until(() => document.getElementById("stage").getBoundingClientRect().top === 0, 8000), "網路回來了沒有恢復");
  return p;
});
await check("在 App 裡點短影音的分享連結：回短影音、換成那一段", async (ok, go) => {
  const p = await go("/home");
  await p.until(() => window.__stage, 15_000);
  const asked = [];
  p.on("request", (r) => r.url().includes("/reels/feed") && asked.push(r.url()));
  await p.evaluate(() => (history.pushState(null, "", "/reel/demo/2?at=3-abc"), dispatchEvent(new PopStateEvent("popstate", { state: null }))));
  await wait(1500);
  ok(asked.some((u) => decodeURIComponent(u).includes("open=/reel/demo/2?at=3-abc")), `沒有去問那一段 ${asked}`);
  ok((await st(p)).seen && (await p.evaluate(() => location.pathname === "/")), "沒有回到短影音");
  return p;
});
await check("再打開 App：離線程式準備好的那一批直接給短影音用", async (ok) => {
  const ctx = await device();
  const a = await open("/", { ctx });
  await a.playing(8000);
  for (let i = 0; i < 60 && !(await a.evaluate(async () => !!(await caches.match("/__next", { cacheName: "hg-next-1" })))); i++) await wait(300);
  await wait(1500);
  await a.close();
  const p = await open("/home", { ctx });
  const asked = [];
  p.on("request", (r) => r.url().includes("/reels/feed") && asked.push(r.url()));
  ok(await p.until(() => window.__stage, 15_000), "沒有先準備");
  ok(!asked.length, "明明準備好了，還去抓一次");
  await press(p, "reels");
  ok(await p.playing(3000), "沒有播");
  return p;
});
await finish();
