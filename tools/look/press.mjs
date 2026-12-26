/**
 * 從幾個入口開始，把畫面上的每一個連結真的按下去（不是貼網址），看有沒有找不到、程式出錯、空白、按不到。
 * 單元測試和「直接打開網址」抓不到「從清單點進去會跑錯頁」，這支抓得到。先開著本機網站，和 run.mjs 一樣。
 *   node --no-warnings tools/look/press.mjs --out <資料夾> [--port 8802] [--as partner|guest|super] [--max 80] [/home /chat …]
 * 同一種網址（只差編號）按兩個就好。只用在本機的示範資料，不要對正式站跑（會真的按進去、留下觀看紀錄）。
 */
import { createRequire } from "node:module";
import { mkdirSync } from "node:fs";
import { join } from "node:path";

const { chromium } = createRequire(import.meta.url)("playwright");
const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args.splice(args.indexOf(n), 2)[1] : d);
const [out, port, as, max] = [opt("--out", ""), opt("--port", "8802"), opt("--as", "partner"), Number(opt("--max", "80"))];
if (!out) throw new Error("要寫 --out 資料夾（放截圖，不要放在程式庫裡）");
mkdirSync(out, { recursive: true });
const base = `http://localhost:${port}`;
const kind = (u) => u.split("#")[0].replace(/(%[0-9A-F]{2})+/gi, "字").replace(/[0-9a-f-]{12,}|\d+|TW[\d-]+/gi, "*").replace(/\/(c|s|p|b)-[\w-]+/g, "/$1-*");
const READY = { waitUntil: "domcontentloaded" };
const here = (p) => new URL(p.url()).pathname + new URL(p.url()).search;

const browser = await chromium.launch();
const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, locale: "zh-TW", serviceWorkers: "block" })).newPage();
let err = [];
page.on("pageerror", (e) => err.push(`程式出錯 ${e.message.slice(0, 140)}`));
page.on("response", (r) => r.status() >= 500 && err.push(`${r.status()} ${r.url().slice(base.length, 120)}`));
page.on("dialog", (d) => d.accept());
await page.goto(`${base}/dev/login?as=${as}&back=/home`);
await page.waitForTimeout(1500);

const queue = (args.length ? args : as === "super" ? ["/admin", "/admin/all"] : ["/home", "/chat", "/me", "/find", "/me/settings"]).map((to) => ({ to, by: "" }));
const seen = new Map();
let [n, bad, gone] = [0, 0, 0];
while (queue.length && n < max) {
  const { to, by } = queue.shift();
  if ((seen.get(kind(to)) ?? 0) >= 2) continue;
  seen.set(kind(to), (seen.get(kind(to)) ?? 0) + 1);
  [err, n] = [[], n + 1];
  const why = [];
  let at = "";
  try {
    if (by && here(page) !== by) await page.goto(base + by, READY);
    const link = page.locator(`a[href="${to}"]`).locator("visible=true").first();
    // 有些頁每次打開排的都不一樣（頻道、推薦），重新打開後這一個沒出現就跳過，不算有問題。
    if (by && !(await link.waitFor({ timeout: 6000 }).then(() => true, () => false))) {
      gone++;
      continue;
    }
    if (by) await link.click({ timeout: 10_000 });
    else await page.goto(base + to, READY);
    await page.waitForTimeout(1300);
    at = here(page);
    const x = await page.evaluate(() => {
      const shown = (e) => e.getBoundingClientRect().width > 0 && e.getBoundingClientRect().height > 0;
      return { text: document.body.innerText, links: [...new Set([...document.querySelectorAll("a[href^='/']")].filter(shown).map((e) => e.getAttribute("href")))] };
    });
    if (/找不到這一頁/.test(x.text)) why.push("找不到這一頁");
    if (/網站正在升級中/.test(x.text)) why.push("網站正在升級中");
    if (x.text.replace(/\s/g, "").length < 12) why.push("幾乎空白");
    for (const u of x.links) if (!/^\/(dev|api|privacy|support|office)/.test(u) && (as === "super" || !u.startsWith("/admin"))) queue.push({ to: u, by: at });
  } catch (e) {
    why.push(`按不到：${e.message.split("\n")[0].slice(0, 100)}`);
  }
  why.push(...new Set(err));
  if (!why.length) continue;
  await page.screenshot({ path: join(out, `press-${as}-${++bad}.png`) }).catch(() => {});
  console.log(`✗ 從 ${decodeURIComponent(by || "入口")} 按 ${decodeURIComponent(to)} → ${decodeURIComponent(at)}：${why.join("；")}`);
}
await browser.close();
console.log(`${as}：按了 ${n - gone} 個連結（另外 ${gone} 個重新打開後沒出現），${bad ? `${bad} 個有問題（圖在 ${out}）` : "全部沒問題"}`);
process.exitCode = bad ? 1 : 0;
