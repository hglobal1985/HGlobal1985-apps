/**
 * 離線程式的瀏覽器實測：
 *   node --no-warnings apps/app/sw/tests/live.mjs            全部
 *   node --no-warnings apps/app/sw/tests/live.mjs 登出 推播    只跑名字裡有這些字的
 */
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { check, demo, device, finish, open, wait } from "../../stage/tests/phone.mjs";

const SW = fileURLToPath(new URL("../../stage/dist/sw.js", import.meta.url));
/** 存了什麼：下一次的整頁是誰的、用過了沒、看過的頁有哪些。 */
const kept = (p) => p.evaluate(async () => {
  const names = async (k) => ((await caches.has(k)) ? (await (await caches.open(k)).keys()).map((r) => new URL(r.url).pathname) : []);
  const next = (await caches.has("hg-next-1")) ? await (await caches.open("hg-next-1")).match("/__next") : null;
  return { who: next?.headers.get("x-hg-id") ?? null, used: next?.headers.get("x-hg-used") ?? null, cookie: next?.headers.get("set-cookie") ?? null, next: await names("hg-next-1"), pages: await names("hg-pages-1"), files: (await names("hg-files-1")).length };
});
const until = async (f, ms = 20_000) => {
  for (const end = Date.now() + ms; Date.now() < end; await wait(150)) if (await f()) return true;
  return false;
};
const ready = (p, who) => until(async () => { const k = await kept(p); return k.who !== null && !k.used && (!who || (who === "guest" ? k.who === "-" : k.who !== "-")); });
/** 打開短影音、看到開始播、等它在背後準備好下一次的。 */
async function first(ctx, who) {
  const p = await open("/", { ctx });
  if (!(await p.playing(8000))) throw new Error("第一次就沒有播");
  if (!(await ready(p, who))) throw new Error("沒有準備好下一次要用的");
  return p;
}
const nav = (p) => p.evaluate(() => { const n = performance.getEntriesByType("navigation")[0]; return { net: n.transferSize, poster: document.querySelector("#stage .ps img")?.getAttribute("src")?.slice(0, 11), who: window.__HG?.who, first: window.__stage?.state().reel?.id ?? null }; });

await check("影片播了以後才登記，不跟第一支搶網路", async (ok) => {
  const ctx = await device();
  let played = false;
  let early = false;
  ctx.on("request", (r) => /\/sw\.js/.test(r.url()) && !played && (early = true));
  const p = await open("/", { ctx });
  played = await p.playing(8000);
  ok(played, "沒有播");
  ok(!early, "影片還沒播就去抓離線程式");
  ok(await ready(p, "guest"), "沒有準備好下一次要用的");
  const k = await kept(p);
  ok(!k.cookie, "把登入憑證的檔頭也存起來了");
  ok(await until(async () => (await kept(p)).next.some((x) => x.endsWith(".mp4"))), `沒有存影片的開頭 ${(await kept(p)).next}`);
  return p;
});
await check("再打開：直接用存好的整頁，封面、影片都不等網路；影片播得到最後", async (ok) => {
  const ctx = await device();
  await (await first(ctx)).close();
  const p = await open("/", { ctx });
  ok(await p.playing(4000), "沒有播");
  const n = await nav(p);
  ok(n.net === 0, `還是跟伺服器要了網頁（${n.net} 位元組）`);
  ok(n.poster === "data:image/", `封面還要另外抓：${n.poster}`);
  await p.evaluate(() => { const v = document.querySelector(".pl.cu video"); v.currentTime = v.duration - 3; });
  await wait(1500);
  const s = await p.st();
  ok(s.playing && s.sec > 10, `跳到後面就播不下去了 ${JSON.stringify(s)}`);
  ok(await ready(p), "用掉以後沒有再準備新的");
  return p;
});
await check("準備好之前又打開一次：同一頁還是可以用", async (ok) => {
  const ctx = await device();
  await (await first(ctx)).close();
  for (let i = 0; i < 2; i++) {
    const p = await open("/", { ctx });
    ok(await p.playing(4000), `第 ${i + 1} 次沒有播`);
    ok((await nav(p)).net === 0, `第 ${i + 1} 次沒有用存好的`);
    await p.close();
  }
  return open("/find", { ctx });
});
await check("沒有網路：短影音用存好的、看過的頁用存好的、沒看過的也把 App 打開", async (ok) => {
  const ctx = await device();
  const p = await first(ctx);
  await p.goto(`${demo.url}/find`);
  await until(async () => (await kept(p)).pages.includes("/find"));
  await ctx.setOffline(true);
  await p.goto(`${demo.url}/`);
  ok(await p.until(() => document.querySelector("#stage .ps img")), "短影音沒有畫面");
  await p.goto(`${demo.url}/find`);
  ok(await p.until(() => document.querySelector("#hg-frame")), "看過的頁打不開");
  await p.goto(`${demo.url}/course/9`);
  // 沒看過的：用存好的首頁把 App 打開，由 App 說「沒有網路」（真的 App 在 tests/live/stay.mjs 測）；連首頁都沒存過才是這裡的整頁說明。
  ok(await p.until(() => document.querySelector("#hg-frame, #root") || /沒有網路/.test(document.body.innerText)), "沒看過的頁打不開");
  await ctx.setOffline(false);
  return p;
});
await check("登入以後：訪客的整個清掉，換成自己的", async (ok) => {
  const ctx = await device();
  const p = await first(ctx, "guest");
  // 不用整頁跳轉的登入（從會員中心接回來、舊登入換新的）也算換人。第一次打開的那一頁還沒有歸離線程式管，先換一頁。
  await p.goto(`${demo.url}/find`);
  for (const way of ["redeem", "upgrade"]) {
    await p.evaluate((x) => fetch(`/api/v3/session/${x}`, { method: "POST" }).catch(() => null), way);
    ok(await until(async () => (await kept(p)).who === null, 3000), `用 ${way} 登入以後還留著訪客的`);
    await p.evaluate(async () => (await navigator.serviceWorker.getRegistration("/")).active.postMessage({ hg: "idle" }));
    await ready(p, "guest");
  }
  await p.goto(`${demo.url}/api/v3/session/start`);
  ok((await kept(p)).who !== "-", "登入以後還留著訪客的");
  await p.goto(`${demo.url}/`);
  ok((await nav(p)).who === "member", "登入以後第一次打開看到的還是訪客");
  ok(await ready(p, "member"), "沒有換成會員的");
  return p;
});
await check("登出以後：會員的內容全部不見，也打不開看過的頁", async (ok) => {
  const ctx = await device({ as: "member" });
  const p = await first(ctx, "member");
  await p.goto(`${demo.url}/me`);
  await until(async () => (await kept(p)).pages.includes("/me"));
  await p.evaluate(() => fetch("/api/v3/session/end", { method: "POST", redirect: "manual" }));
  await until(async () => (await kept(p)).who === null);
  const k = await kept(p);
  ok(k.who === null && !k.pages.length, `還留著 ${JSON.stringify(k)}`);
  await p.goto(`${demo.url}/`);
  ok((await nav(p)).who === "guest", "登出以後還看得到會員的");
  return p;
});
await check("別的地方登出了（小記號不見）：存的會員頁不可以用，沒有網路的時候也一樣", async (ok) => {
  const ctx = await device({ as: "member" });
  const p = await first(ctx, "member");
  await p.goto(`${demo.url}/me`);
  await until(async () => (await kept(p)).pages.includes("/me"));
  await ctx.clearCookies();
  await ctx.setOffline(true);
  await p.goto(`${demo.url}/me`).catch(() => undefined);
  ok(await p.evaluate(() => !document.querySelector("#hg-frame") && /沒有網路/.test(document.body.innerText)), "沒有網路時看得到上一個會員存的頁");
  await ctx.setOffline(false);
  await p.goto(`${demo.url}/`);
  ok((await nav(p)).who === "guest", "沒有登入卻看到會員的頁");
  return p;
});
await check("分享連結不用存好的，也不會存下來", async (ok) => {
  const ctx = await device();
  await (await first(ctx)).close();
  const p = await open("/reel/demo/1?at=3-abc", { ctx });
  await wait(800);
  ok((await p.evaluate(() => performance.getEntriesByType("navigation")[0].transferSize)) > 0, "分享的網址給了存好的頁");
  ok((await kept(p)).pages.every((x) => x === "/home"), "把分享的頁存下來了");
  return p;
});
await check("新版上線：安靜換新，正在看的不重新整理、影片不中斷", async (ok) => {
  const ctx = await device();
  const p = await first(ctx);
  await p.evaluate(() => (window.__same = true));
  const old = readFileSync(SW, "utf8");
  try {
    writeFileSync(SW, `${old}\n/* 新版 */`);
    await p.evaluate(async () => { const r = await navigator.serviceWorker.getRegistration("/"); window.__up = new Promise((done) => r.addEventListener("updatefound", () => r.installing.addEventListener("statechange", (e) => e.target.state === "activated" && done(true)))); await r.update(); await window.__up; });
  } finally {
    writeFileSync(SW, old);
  }
  await wait(500);
  const s = await p.st();
  ok(await p.evaluate(() => window.__same === true), "畫面被重新整理了");
  ok(s.playing, `影片停了 ${JSON.stringify(s)}`);
  ok((await kept(p)).who !== null, "存好的不見了");
  return p;
});
/** 佈景換成哪一款；files＝佈景的檔案換了一份、ver＝網站更新了。 */
const wear = (skin, files = "", ver = "") => fetch(`${demo.url}/demo/look?skin=${skin}&files=${files}&ver=${ver}`);
const worn = (p) => p.evaluate(() => document.documentElement.dataset.skin ?? "classic");
/** 整頁載入了幾次。 */
const loadsOf = (p) => { const l = []; p.on("load", () => l.push(1)); return l; };
await check("換了佈景：第一次打開短影音就自己換成新的，只換一次；下一次打開直接是新的", async (ok) => {
  const ctx = await device();
  try {
    await (await first(ctx)).close();
    await wear("xmas");
    const p = await open("/", { ctx });
    const loads = loadsOf(p);
    ok(await until(async () => (await worn(p).catch(() => "")) === "xmas", 6000), "打開還是舊的佈景");
    ok(await p.playing(8000), "換好以後沒有播");
    await wait(2500);
    ok(loads.length <= 2, `一直重新整理（${loads.length} 次）`);
    ok(await ready(p), "沒有準備好下一次要用的");
    await p.close();
    const q = await open("/", { ctx });
    ok((await worn(q)) === "xmas" && (await nav(q)).net === 0, "下一次打開不是直接用新的那一頁");
    const more = loadsOf(q);
    await wait(2500);
    ok(more.length <= 1, "已經是新的了，還重新整理");
    return q;
  } finally {
    await wear("");
  }
});
await check("換了佈景：看過的頁第一次打開也馬上換新；過完節換回來也一樣", async (ok) => {
  const ctx = await device();
  try {
    const p = await first(ctx);
    const kept_ = () => until(async () => (await kept(p)).pages.includes("/find"));
    for (const [skin, want] of [["xmas", "xmas"], ["", "classic"]]) {
      await p.goto(`${demo.url}/find`);
      ok(await kept_(), "看過的頁沒有存起來");
      await wear(skin);
      // 關掉再打開：新的一次使用。
      await p.evaluate(() => sessionStorage.clear());
      await p.goto(`${demo.url}/find`);
      ok(await until(async () => (await worn(p).catch(() => "")) === want, 6000), `沒有換成「${want}」`);
      await wait(800);
    }
    return p;
  } finally {
    await wear("");
  }
});
await check("網站更新了、佈景沒有變：存好的照用，不會重新整理打斷人；背後換成新版的", async (ok) => {
  const ctx = await device();
  try {
    await (await first(ctx)).close();
    await wear("", "", "nextver");
    const p = await open("/", { ctx });
    const loads = loadsOf(p);
    ok((await nav(p)).net === 0, "沒有用存好的");
    ok(await p.playing(4000), "沒有播");
    const ver = () => p.evaluate(async () => (await (await caches.open("hg-next-1")).match("/__next"))?.headers.get("x-hg-ver") ?? "");
    ok(await until(async () => (await ver()) === "nextver"), "背後沒有換成新版的");
    ok(loads.length <= 1, `重新整理了 ${loads.length} 次`);
    return p;
  } finally {
    await wear("");
  }
});
await check("同一款佈景、檔案改了一版：第一次打開就換新；換不過去也只試一次", async (ok) => {
  const ctx = await device();
  try {
    await (await first(ctx)).close();
    await wear("", "newfiles01");
    const p = await open("/", { ctx });
    const mark = (x) => x.evaluate(() => document.documentElement.dataset.look).catch(() => "");
    ok(await until(async () => (await mark(p)).startsWith("newfiles01/"), 6000), "打開還是舊的檔案");
    ok(await p.playing(8000), "換好以後沒有播");
    // 伺服器一直說不一樣：不可以一直重新整理。
    const loads = loadsOf(p);
    await p.evaluate(async () => { for (let i = 0; i < 3; i++) { navigator.serviceWorker.dispatchEvent(new MessageEvent("message", { data: { hg: "look", live: "newfiles01/other/x" } })); await new Promise((r) => setTimeout(r, 50)); } }).catch(() => undefined);
    await wait(1500);
    ok(loads.length <= 1, `同一款重新整理了 ${loads.length} 次`);
    return p;
  } finally {
    await wear("");
  }
});
await check("別的地方登出了，只剩看過的頁：App 說現在是訪客，那幾頁也要清掉", async (ok) => {
  const ctx = await device({ as: "member" });
  const p = await first(ctx, "member");
  await p.goto(`${demo.url}/me`);
  await until(async () => (await kept(p)).pages.includes("/me"));
  await ctx.clearCookies();
  await p.evaluate(async () => { await caches.delete("hg-next-1"); (await navigator.serviceWorker.getRegistration("/")).active.postMessage({ hg: "who", id: null }); });
  ok(await until(async () => !(await kept(p)).pages.includes("/me"), 5000), "還留著會員看過的頁");
  return p;
});
await check("存好的那一頁壞掉：自己按重新整理馬上好；一直重開也不會一直卡在壞的那一頁", async (ok) => {
  for (const reload of [true, false]) {
    const ctx = await device();
    const p = await first(ctx);
    await p.evaluate(async () => {
      const box = await caches.open("hg-next-1");
      const h = new Headers((await box.match("/__next")).headers);
      await box.put("/__next", new Response("<!doctype html><title>壞掉了</title>", { headers: h }));
    });
    const good = () => p.evaluate(() => !!document.querySelector("#stage"));
    await p.goto(`${demo.url}/`);
    ok(!(await good()), "壞掉的那一頁沒有放進去");
    if (reload) await p.reload();
    else for (let i = 0; i < 3; i++) await wait(300), await p.goto(`${demo.url}/`);
    ok(await good(), reload ? "重新整理還是壞的" : "重開三次還是壞的");
    if (!reload) return p;
    await ctx.close();
  }
});
await check("離線程式有錯，伺服器換成「關掉」的那一支：網頁直接跟伺服器拿，存的清掉，推播還在", async (ok) => {
  const ctx = await device();
  const p = await first(ctx);
  const old = readFileSync(SW, "utf8");
  try {
    writeFileSync(SW, readFileSync(SW.replace(/sw\.js$/, "sw-off.js"), "utf8"));
    await p.goto(`${demo.url}/find`);
    ok(await until(async () => { const k = await kept(p); return !k.next.length && !k.pages.length; }), "存的沒有清掉");
    await p.goto(`${demo.url}/`);
    ok((await nav(p)).net > 0, "還在用存好的");
    ok(await p.evaluate(async () => /push/.test(await (await fetch((await navigator.serviceWorker.getRegistration("/")).active.scriptURL)).text())), "推播不見了");
  } finally {
    writeFileSync(SW, old);
  }
  return p;
});
/** 舊網站的離線程式：不管網頁、不管影片，但是一裝好就把開著的頁都接過去。 */
const OLD = 'self.addEventListener("install", () => self.skipWaiting()); self.addEventListener("activate", (e) => e.waitUntil(self.clients.claim()));';
await check("從舊網站換過來的那一刻：開著的頁影片播得下去", async (ok) => {
  const ctx = await device();
  const now = readFileSync(SW, "utf8");
  const p = await open("/demo/events", { ctx });
  try {
    writeFileSync(SW, OLD);
    await p.evaluate(() => navigator.serviceWorker.register("/sw.js", { updateViaCache: "none" }));
    ok(await p.until(() => navigator.serviceWorker.controller), "舊的沒有接手");
    await p.evaluate(() => new Promise((done) => { const v = Object.assign(document.createElement("video"), { muted: true, preload: "metadata", src: "/api/v2/media/demo/m1.mp4", onloadedmetadata: done }); document.body.append(v); }));
  } finally {
    writeFileSync(SW, now);
  }
  await p.evaluate(() => new Promise((done) => { navigator.serviceWorker.addEventListener("controllerchange", done, { once: true }); void navigator.serviceWorker.getRegistration("/").then((r) => r.update()); }));
  const got = await p.evaluate(() => new Promise((done) => { const v = document.querySelector("video"); Object.assign(v, { onseeked: () => done("好"), onerror: () => done(v.error.message), currentTime: v.duration - 2 }); setTimeout(() => done("沒有反應"), 8000); }));
  ok(got === "好", `影片壞掉了：${got}`);
  return p;
});
await finish();
