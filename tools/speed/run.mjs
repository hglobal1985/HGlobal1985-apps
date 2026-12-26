/**
 * 量速度，印成表格；有一項超過目標就算失敗（docs/new/09-速度.md）。
 *   node --no-warnings tools/speed/run.mjs                     自己開一個整站（示範資料），全部量；要先打包前台
 *   node --no-warnings tools/speed/run.mjs --only 短影音        只量名字裡有這幾個字的
 *   node --no-warnings tools/speed/run.mjs --url <網址>         量別的網站（本機 dev:learn，或上線後的正式站）
 *   --runs 5  每一項量幾次取中間（預設 3）　--phone 安卓　--json <檔案>
 *
 * 條件：中階手機（比這台電腦慢 4 倍）、4G 1.6 Mbps、來回 150 毫秒、每次都是全新的手機。
 * 自己開的整站是真的伺服器程式，資料庫照雲端的來回時間回答（cloud.mjs），每次打開都當成剛開的機器，再加 300 毫秒的連線時間。
 * YouTube 是真的連到 YouTube 播；其他影片是自己畫的示範片（每秒 600 Kb）。
 */
import { writeFileSync } from "node:fs";
import { flick, launch, middle, nextReady, phone, PHONES, press, sleepSw, tab, wait } from "./measure.mjs";

const args = process.argv.slice(2);
const opt = (n) => (args.includes(n) ? args[args.indexOf(n) + 1] : undefined);
const RUNS = Number(opt("--runs") ?? 3);
const only = opt("--only");
const phones = opt("--phone") ? [opt("--phone")] : Object.keys(PHONES);
const demo = opt("--url") ? null : await (await import("./cloud.mjs")).startSite({ port: Number(opt("--port") ?? 8824), hello: 300, cold: true });
const site = (opt("--url") ?? demo.url).replace(/\/$/, "");
const browsers = Object.fromEntries(await Promise.all(phones.map(async (who) => [who, await launch(who)])));
const rows = [];

/** 每次一支全新的手機跑一遍，取中間那一次。 */
async function item(name, f) {
  for (const who of phones) {
    if (only && !name.includes(only)) continue;
    const got = [];
    for (let i = 0; i < RUNS; i++) {
      const ctx = await phone(browsers[who], who);
      try {
        got.push(await f(ctx, who));
      } catch (e) {
        got.push({ 失敗: 1 });
        console.error(`  ${name}（${who}）第 ${i + 1} 次沒量到：${e.message.split("\n")[0]}`);
      }
      await ctx.close();
    }
    for (const k of Object.keys(LIMITS)) {
      const v = middle(got.map((x) => x[k]));
      if (v !== null) rows.push({ 項目: k, 手機: who, 成績: v, 目標: LIMITS[k][0], 單位: LIMITS[k][1], 過: v <= LIMITS[k][0] });
    }
  }
}
const LIMITS = {
  "短影音：第一支的畫面（第一次）": [1000, "ms"],
  "短影音：開始播（自己主機）": [1500, "ms"],
  "短影音：第一支出現前下載": [200, "KB"],
  "短影音：伺服器先送的小頁面": [60, "KB"],
  "短影音：YouTube 第一支的畫面": [1000, "ms"],
  "短影音：YouTube 開始播（從來沒看過）": [2000, "ms"],
  "短影音：YouTube 開始播（看過 YouTube 影片）": [2000, "ms"],
  "短影音：再打開，有畫面": [500, "ms"],
  "短影音：再打開，開始播": [1500, "ms"],
  "短影音：滑到下一支，開始動": [300, "ms"],
  "短影音：滑動時最慢的一格": [50, "ms"],
  "短影音：滑到先準備好的 YouTube": [2000, "ms"],
  "換頁：短影音到首頁": [200, "ms"],
  "首頁：看得到內容（第一次）": [1500, "ms"],
  "課程頁：看得到內容（第一次）": [1500, "ms"],
};
const isPage = (u) => u.split("?")[0] === `${site}/`;
async function watchFirst(ctx, path) {
  const p = await tab(ctx);
  await p.goto(site + path, { waitUntil: "commit" });
  if (!(await p.until(() => performance.getEntriesByName("hg:play").length > 0))) throw new Error("20 秒內沒有開始播");
  await p.until(() => window.__t.poster > 0, null, 5000);
  return { p, t: await p.times() };
}

await item("短影音：第一次打開", async (ctx) => {
  const { p, t } = await watchFirst(ctx, "/");
  const once = { "短影音：第一支的畫面（第一次）": t.poster, "短影音：開始播（自己主機）": t.play, "短影音：第一支出現前下載": p.kbUntil(t.poster), "短影音：伺服器先送的小頁面": p.kbOf(isPage) };
  await wait(2500);
  // 滑到下一支：從手指放開，到影片真的在動。
  const at = await p.evaluate(() => window.__stage.state().index);
  await flick(p);
  await p.until((i) => window.__stage.state().index > i && window.__stage.state().playing, at, 6000);
  const [moved, frames] = await p.evaluate(() => [performance.now() - window.__up, window.__frames]);
  return { ...once, "短影音：滑到下一支，開始動": moved, "短影音：滑動時最慢的一格": Math.max(...frames.slice(1)) };
});
await item("短影音：再打開一次", async (ctx) => {
  const { p } = await watchFirst(ctx, "/");
  // 看一陣子，讓它在背後把下一次要用的準備好。
  if (!(await nextReady(p))) throw new Error("下一次要用的沒有準備好");
  await wait(4000);
  await p.close();
  await sleepSw(ctx);
  const { t } = await watchFirst(ctx, "/");
  return { "短影音：再打開，有畫面": t.poster, "短影音：再打開，開始播": t.play };
});
await item("短影音：YouTube", async (ctx) => {
  const a = await watchFirst(ctx, "/reel/night/2026/1");
  await a.p.close();
  const b = await watchFirst(ctx, "/reel/night/2026/2");
  return { "短影音：YouTube 第一支的畫面": a.t.poster, "短影音：YouTube 開始播（從來沒看過）": a.t.play, "短影音：YouTube 開始播（看過 YouTube 影片）": b.t.play };
});
await item("短影音：從自己的短片滑到 YouTube", async (ctx) => {
  // 平常的樣子：先看自己的短片（每支看 8 秒），YouTube 在背後準備；滑到它時多久會動。
  const { p } = await watchFirst(ctx, "/");
  const isYt = () => window.__stage.state().reel?.source?.type === "yt";
  for (let n = 0; n < 6; n++) {
    await wait(8000);
    const at = await p.evaluate(() => window.__stage.state().index);
    await flick(p);
    await p.until((i) => window.__stage.state().index > i, at, 3000);
    if (!(await p.evaluate(isYt))) continue;
    if (!(await p.until(() => window.__stage.state().playing, null, 15_000))) throw new Error("滑到 YouTube 沒有播");
    return { "短影音：滑到先準備好的 YouTube": await p.evaluate(() => performance.now() - window.__up) };
  }
  throw new Error("滑了 6 支都沒有 YouTube");
});
await item("換頁", async (ctx) => {
  const { p } = await watchFirst(ctx, "/");
  if (!(await p.until(() => document.querySelector("#root")?.childElementCount > 0, null, 15_000))) throw new Error("App 沒有載入");
  await wait(3000);
  await press(p, '#stage .nv a[data-t="home"], #root [role="tab"][aria-label="首頁"]');
  await p.until(() => document.getElementById("stage").hidden, null, 5000);
  return { "換頁：短影音到首頁": await p.evaluate(() => new Promise((r) => requestAnimationFrame(() => setTimeout(() => r(performance.now() - window.__up))))) };
});
for (const [name, path] of [["首頁", "/home"], ["課程頁", "/night/2026"]])
  await item(`${name}：第一次打開`, async (ctx) => {
    const p = await tab(ctx);
    await p.goto(site + path, { waitUntil: "commit" });
    // 看得到內容：伺服器先畫的真內容，或 App 畫好的第一頁（灰色骨架不算）。
    if (!(await p.until(() => document.querySelector("[data-real]") || (!document.getElementById("hg-frame") && document.querySelector("#root")?.childElementCount > 0)))) throw new Error("20 秒內沒有內容");
    return { [`${name}：看得到內容（第一次）`]: await p.evaluate(() => performance.now()) };
  });

await Promise.all(Object.values(browsers).map((b) => b.close()));
demo?.close();
const show = (r) => `${r.單位 === "KB" ? r.成績.toFixed(1) : Math.round(r.成績)} ${r.單位 === "KB" ? "KB" : "毫秒"}`;
const wide = (s, n) => s + " ".repeat(Math.max(0, n - [...s].reduce((w, c) => w + (c.charCodeAt(0) > 255 ? 2 : 1), 0)));
console.log(`\n${wide("項目", 46)}${wide("手機", 9)}${wide("成績", 13)}${wide("目標", 13)}`);
for (const r of rows) console.log(`${wide(r.項目, 46)}${wide(r.手機, 9)}${wide(show(r), 13)}${wide(`${r.目標} ${r.單位 === "KB" ? "KB" : "毫秒"}`, 13)}${r.過 ? "過" : "沒過"}`);
if (opt("--json")) writeFileSync(opt("--json"), JSON.stringify(rows, null, 1));
const bad = rows.filter((r) => !r.過).length;
console.log(`\n${rows.length} 項，${bad ? `${bad} 項沒達到目標` : "全部達到目標"}（每項量 ${RUNS} 次取中間）`);
process.exit(bad ? 1 : 0);
