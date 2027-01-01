/**
 * 逐頁看畫面：用真的瀏覽器把每一頁打開，自動找出跑版的地方，並拼成一張張總圖給人看。
 * 先開著本機網站（npm run dev:learn -- --port 8802 --no-live）和最新的前台（npm run build -w @hg/app）。
 *   node --no-warnings tools/look/run.mjs --out <資料夾>                 示範資料的每一頁，手機寬度
 *   … --size pad|wide|desk|app|390x844   平板直放、平板橫放、電腦、電腦上裝成 App 的窄視窗（用滑鼠）、自己寫寬高（預設 phone）
 *   … --as partner                   用哪個身分（預設前台用 partner、後台用 super；guest＝沒登入）
 *   … --set front|admin|all          看哪一批（預設 all）　--full 整頁長圖　--simple 簡單畫面　--font 1.5 字放大　--dark 深色
 *   … /home /course/c-night          只看這幾頁
 *   … "/studio/c-night?lesson=l-n1>>人"  打開以後再照順序按幾下（按鈕上的字或名稱，沒有完全一樣的就找包含它的；「長按」＝長按正在放大看的圖、或最後一則訊息），看面板、分頁裡面
 *   … outsider@/course/c-hg          這一頁換一個身分看
 *   … --base https://… --who 檔.json  看雲端的站（演練站、上線後）；檔案＝{ 身分: { token } }，放在程式庫外面
 * 找得到的毛病：打不開、程式出錯、一直轉圈、東西超出畫面、字被切掉、按鈕太小或沒有名字、被底部分頁擋住、出現奇怪的字。
 */
import { createRequire } from "node:module";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { PAGES } from "../../packages/shared/src/pages/index.ts";
import { check } from "./check.mjs";

const { chromium } = createRequire(import.meta.url)("playwright");
const SIZES = { phone: "390x844", small: "360x640", pad: "820x1180", wide: "1180x820", desk: "1440x900", app: "500x900" };
/** 示範資料裡有內容的前台頁。 */
const FRONT = ["/", "/home", "/find", "/find?q=成功", "/find?tab=people", "/chat", "/chat/comment", "/chat/task", "/chat/line", "/chat/add", "/me", "/me/achievements", "/me/lists", "/me/orders", "/me/settings", "/me/history", "/me/likes", "/me/stage", "/me/space", "/me/apps", "/me/invite", "/me/pass", "/me/join", "/me/settings/profile", "/me/settings/account", "/me/settings/captions", "/me/settings/badges", "/me/settings/reels", "/me/settings/notices", "/rank", "/listen", "/album", "/recipes", "/files", "/channel", "/night/2026", "/course/c-night/join", "/course/c-night/comments", "/course/c-night/roster", "/course/c-rank", "/course/c-class", "/course/c-invite", "/901/9", "/night", "/901", "/speaker001", "/studio/c-night", "/studio/new", "/gate", "/line/bind", "/no-such-page"];

const args = process.argv.slice(2);
const flag = (n) => args.includes(n) && !!args.splice(args.indexOf(n), 1);
const opt = (n, d) => (args.includes(n) ? args.splice(args.indexOf(n), 2)[1] : d);
const o = { base: opt("--base", ""), who: opt("--who", ""), port: opt("--port", "8802"), out: opt("--out", ""), size: opt("--size", "phone"), as: opt("--as", ""), set: opt("--set", "all"), font: Number(opt("--font", "0")), full: flag("--full"), simple: flag("--simple"), dark: flag("--dark") };
if (!o.out) throw new Error("要寫 --out 資料夾（放截圖，不要放在程式庫裡）");
mkdirSync(o.out, { recursive: true });
const [width, height] = (SIZES[o.size] ?? o.size).split("x").map(Number);
const mouse = o.size === "app" || width >= 1200;
const phone = width < 700;
const list = args.length ? args : [...(o.set === "admin" ? [] : FRONT), ...(o.set === "front" ? [] : PAGES.map((p) => p.path))];
const base = o.base || `http://localhost:${o.port}`;
const tokens = o.who ? JSON.parse(readFileSync(o.who, "utf8")) : {};

const proxy = o.base && process.env.HTTPS_PROXY;
const browser = await chromium.launch(proxy ? { proxy: { server: proxy } } : {});
const ctx = {};
/** 每個身分一個瀏覽器環境：登入一次，後面都用它。 */
async function roomOf(as) {
  return (ctx[as] ??= (async () => {
    const c = await browser.newContext({ viewport: { width, height }, deviceScaleFactor: 1, isMobile: !mouse && width < 1000, hasTouch: !mouse, locale: "zh-TW", serviceWorkers: "block", ignoreHTTPSErrors: !!proxy, colorScheme: o.dark ? "dark" : "light" });
    const prefs = { ...(o.simple ? { simple: true } : {}), ...(o.font ? { size: o.font, follow: false } : {}), ...(o.dark ? { mode: "dark" } : {}) };
    if (Object.keys(prefs).length) await c.addInitScript((p) => localStorage.setItem("hg:prefs:v1", p), JSON.stringify(prefs));
    if (o.base && tokens[as]) {
      const at = { url: base, secure: true };
      await c.addCookies([{ name: "__Host-hg", value: tokens[as].token, httpOnly: true, ...at }, { name: "hg_in", value: "1", ...at }]);
    } else if (as !== "guest") {
      const p = await c.newPage();
      await p.goto(`${base}/dev/login?as=${as}&back=/dev`);
      await p.close();
    }
    return c;
  })());
}
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
async function look(full, i) {
  const [at0, ...taps] = full.split(">>");
  const [who, path] = at0.includes("@/") ? [at0.slice(0, at0.indexOf("@/")), at0.slice(at0.indexOf("@/") + 1)] : ["", at0];
  const as = who || o.as || (path.startsWith("/admin") || path.startsWith("/studio") || path.endsWith("/roster") ? "super" : "partner");
  const page = await (await roomOf(as)).newPage();
  const bad = [];
  page.on("pageerror", (e) => bad.push(`程式出錯：${e.message.slice(0, 160)}`));
  page.on("console", (m) => m.type() === "error" && !/Failed to load resource|net::ERR/.test(m.text()) && bad.push(`紅字：${m.text().slice(0, 160)}`));
  page.on("response", (r) => r.url().startsWith(base) && r.status() >= 500 && bad.push(`伺服器 ${r.status()}：${decodeURI(new URL(r.url()).pathname)}`));
  const res = await page.goto(base + path, { waitUntil: "commit" }).catch((e) => ({ status: () => 0, why: e.message }));
  if (res?.why) bad.push(`打不開：${res.why.slice(0, 120)}`);
  // 等到不再轉圈（最多 9 秒），再多等一下讓圖片和字出來。
  const busy = () => page.evaluate(() => !document.querySelector("#root > *") || !!document.querySelector("#hg-frame") || [...document.querySelectorAll('[role="status"]')].some((e) => e.offsetParent && !e.closest("[inert]"))).catch(() => true);
  let spins = 0;
  for (; spins < 60 && (await busy()); spins++) await wait(150);
  if (spins >= 60) bad.push("等了 9 秒還在轉圈");
  await wait(700);
  if (path !== "/no-such-page" && (await page.evaluate(() => document.body.innerText.includes("找不到這一頁")).catch(() => false))) bad.push("找不到這一頁");
  for (const t of taps) {
    // 「長按」＝在正在放大看的圖、或最後一則訊息上長按（電腦是右鍵），看功能表和截圖
    if (t === "長按") {
      const zoomed = page.locator('[aria-label="放大看圖"] div[style*="zoom-in"]');
      const on = (await zoomed.count()) ? zoomed.last() : page.locator("[data-shot]").locator("visible=true").last();
      await on.click({ button: "right", timeout: 4000 }).catch(() => bad.push("沒有東西可以長按"));
      await wait(800);
      continue;
    }
    // 「點@0.5,0.6」＝手指點畫面的那個位置（寬、高的幾成；canvas 裡的東西只能這樣點），馬上拍，看得到點下去的動畫；「等@3000」＝多等幾毫秒。
    const spot = /^點@([\d.]+),([\d.]+)$/.exec(t);
    if (spot) {
      const [x, y] = [Number(spot[1]) * width, Number(spot[2]) * height];
      await (mouse ? page.mouse.click(x, y) : page.touchscreen.tap(x, y));
      await wait(160);
      continue;
    }
    if (t.startsWith("等@")) {
      await wait(Number(t.slice(2)));
      continue;
    }
    const all = [page.getByRole("tab", { name: t, exact: true }), page.getByRole("button", { name: t, exact: true, disabled: false }), page.getByText(t, { exact: true }), page.getByLabel(t), page.getByText(t)];
    let hit = null;
    for (const l of all) if ((hit = l.locator("visible=true").first()) && (await hit.count())) break;
    await hit.click({ timeout: 4000 }).catch((e) => {
      // 說出是被什麼擋住，不用再猜。
      const by = /<([^\n]{1,160})> (?:from [^\n]* )?intercepts pointer events/.exec(e.message)?.[1];
      bad.push(`按不到「${t}」${by ? `，被 <${by}> 擋住` : `：${e.message.split("\n").slice(0, 6).join(" ").slice(0, 300)}`}`);
    });
    await wait(1200);
  }
  const file = join(o.out, `${String(i + 1).padStart(3, "0")}.png`);
  if (o.full) {
    const more = await page.evaluate(() => Math.max(0, ...[...document.querySelectorAll("[data-scroll]")].filter((e) => !e.closest("[inert]") && e.clientHeight > 200).map((e) => e.scrollHeight - e.clientHeight)));
    if (more > 0) await page.setViewportSize({ width, height: Math.min(12_000, height + more) }), await wait(700);
  }
  await page.screenshot({ path: file });
  if (o.full) await page.setViewportSize({ width, height }), await wait(200);
  bad.push(...(await page.evaluate(check, { phone }).catch((e) => [`檢查不了：${e.message.slice(0, 120)}`])));
  const at = decodeURI(page.url().replace(base, ""));
  const title = await page.title();
  await page.close();
  return { path: full, at, title, status: res?.status?.() ?? 0, bad, file };
}

const rows = [];
let next = 0;
await Promise.all(Array.from({ length: 3 }, async () => {
  for (let i = next++; i < list.length; i = next++) rows[i] = await look(list[i], i);
}));
for (const r of rows) {
  console.log(`${r.bad.length ? "✗" : "✓"} ${r.path}${r.at === r.path || r.at === encodeURI(r.path) ? "" : ` → ${r.at}`}　${r.status}　${r.title}`);
  for (const b of new Set(r.bad)) console.log(`    ${b}`);
}
/** 拼成總圖：一張放好幾頁，左上角寫網址。 */
const per = phone ? (o.full ? 6 : 10) : 6;
const cols = phone ? (o.full ? 6 : 5) : o.size === "pad" ? 3 : 2;
const sheet = await (await browser.newContext({ viewport: { width: phone ? 1500 : 1640, height: 900 }, deviceScaleFactor: 1 })).newPage();
for (let s = 0; s * per < rows.length; s++) {
  const part = rows.slice(s * per, s * per + per);
  const cells = part.map((r) => `<figure><figcaption>${r.path}${r.bad.length ? ` ✗${new Set(r.bad).size}` : ""}</figcaption><img src="data:image/png;base64,${readFileSync(r.file).toString("base64")}"></figure>`).join("");
  await sheet.setContent(`<style>body{margin:8px;background:#777;display:grid;grid-template-columns:repeat(${cols},1fr);gap:8px;font:600 14px sans-serif;align-items:start}figure{margin:0;background:#222;color:#fff}figcaption{padding:3px 6px;word-break:break-all}img{width:100%;display:block}</style>${cells}`);
  await sheet.waitForTimeout(150);
  await sheet.screenshot({ path: join(o.out, `總圖-${s + 1}.png`), fullPage: true });
}
writeFileSync(join(o.out, "結果.json"), JSON.stringify(rows.map((r) => ({ ...r, file: undefined })), null, 1));
const wrong = rows.filter((r) => r.bad.length).length;
console.log(`\n${rows.length} 頁（${o.size}），${wrong ? `${wrong} 頁有要看的地方` : "都沒有毛病"}；總圖在 ${o.out}`);
await browser.close();
process.exit(wrong ? 1 : 0);
