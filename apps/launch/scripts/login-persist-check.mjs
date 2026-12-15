/* global document */
// 部署前自動測試「舊版登入資料 → 新版仍然已登入」（串接指令 2026-12-15.4，三、28 (4)(c)，檢查清單 83；杜杜龍「更新絕不登出」）。
// 做法：用剛打包好的新版網頁（apps/mobile/dist）開一個本機網站，瀏覽器裡先放好「上一版存下來的登入資料」（鍵名固定），
// 會員中心與本站 API 都用假回應，跑三種情況：
//   ① 會員中心正常換發 → 必須是已登入、登入憑證還在；
//   ② 會員中心忙碌（503）、本站 /me 也暫時失敗 → 仍然是已登入、登入憑證還在（絕不能因為忙碌被登出）；
//   ③ 會員中心明確回 401 invalid_refresh → 才可以清掉（確認判斷沒有反過來）。
// 任何一種不對就結束代碼 1，部署腳本會停下來不部署。
import { createServer } from "node:http";
import { readFileSync, existsSync, statSync } from "node:fs";
import { createRequire } from "node:module";
import { extname, join } from "node:path";

const require = createRequire(import.meta.url);
const dist = new URL("../../mobile/dist/", import.meta.url).pathname;
if (!existsSync(join(dist, "index.html"))) {
  console.error("⛔ 找不到打包好的網頁（apps/mobile/dist），請先打包。");
  process.exit(1);
}
const types = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".png": "image/png", ".svg": "image/svg+xml", ".ttf": "font/ttf", ".webmanifest": "application/manifest+json" };
const server = createServer((req, res) => {
  const path = decodeURIComponent(new URL(req.url, "http://x").pathname);
  let file = join(dist, path);
  if (!file.startsWith(dist) || !existsSync(file) || statSync(file).isDirectory()) {
    const html = join(dist, `${path.replace(/\/$/, "")}.html`);
    file = existsSync(html) ? html : join(dist, "index.html");
  }
  res.writeHead(200, { "content-type": types[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
});
await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
const origin = `http://127.0.0.1:${server.address().port}`;

// 上一版存下來的登入資料（鍵名永遠不可以改；改了這個測試就會失敗）。
const OLD = {
  "hglobal.learn.refresh": "old-refresh-token",
  "hglobal.learn.access": "old-access-token",
  "hglobal.learn.access-expiry": "1", // 已過期：新版一開就得拿長期憑證去換
  "hglobal:learn:last-member": JSON.stringify({ sub: "old-member", name: "舊版會員", role: "student", demo: false, rank: null, titles: [], reviewer: false }),
};
const member = { sub: "old-member", name: "舊版會員", legalName: "舊版會員", role: "student", demo: false, rank: null, rankCode: "none", titles: [], roles: [], reviewer: false, avatarUrl: null };

const { chromium } = require("playwright");
const browser = await chromium.launch();
const run = async (name, refreshStatus, refreshBody, meOk, expectLoggedIn) => {
  const ctx = await browser.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.addInitScript((data) => {
    if (sessionStorage.getItem("__seeded")) return;
    sessionStorage.setItem("__seeded", "1");
    for (const [k, v] of Object.entries(data)) localStorage.setItem(k, v);
  }, OLD);
  await ctx.route("https://id.hglobal1985.com/**", (r) => {
    const u = r.request().url();
    if (u.includes("/v1/auth/refresh")) return r.fulfill({ status: refreshStatus, contentType: "application/json", body: JSON.stringify(refreshBody) });
    if (u.includes("/v1/me/passkeys")) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ has_passkey: true, passkeys: [] }) });
    if (u.includes("/config")) return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ status: "active", min_version: "0.0.0", config: {} }) });
    return r.fulfill({ status: 503, contentType: "application/json", body: "{}" });
  });
  await ctx.route(`${origin}/api/**`, (r) => {
    const u = new URL(r.request().url());
    const auth = r.request().headers()["authorization"] ?? "";
    if (u.pathname === "/api/v2/me") {
      if (!meOk) return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "busy", message: "忙碌" } }) });
      return r.fulfill({ status: 200, contentType: "application/json", body: JSON.stringify({ member: auth.includes("new-access-token") ? member : null }) });
    }
    // 其他網址一律回「暫時忙碌」：只測登入狀態，不必假造每一頁的資料。
    return r.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "busy", message: "忙碌" } }) });
  });
  const page = await ctx.newPage();
  if (process.env.DEBUG_LOGIN_CHECK) { page.on("pageerror", (e) => console.log("頁面錯誤:", e.message)); page.on("console", (m) => m.type() === "error" && console.log("console:", m.text().slice(0, 300))); }
  await page.goto(`${origin}/me`, { waitUntil: "domcontentloaded" });
  await page.waitForTimeout(6000);
  const kept = await page.evaluate(() => localStorage.getItem("hglobal.learn.refresh"));
  const text = await page.evaluate(() => document.body.innerText);
  if (process.env.DEBUG_LOGIN_CHECK) console.log(text.slice(0, 600));
  await ctx.close();
  // 已登入的「設定」頁一定有「登出」鈕；未登入只有「尚未登入／前往登入」。
  const loggedIn = /登出/.test(text) && !/尚未登入/.test(text);
  const guest = /尚未登入|前往登入/.test(text);
  const ok = expectLoggedIn ? !!kept && loggedIn : !kept && guest;
  console.log(`${ok ? "✔" : "✗"} ${name}：登入憑證${kept ? "還在" : "已清除"}、畫面${loggedIn ? "是已登入" : guest ? "顯示未登入" : "沒有顯示登入狀態（可能當機）"}`);
  return ok;
};
const results = [
  await run("① 會員中心正常換發", 200, { access_token: "new-access-token", refresh_token: "old-refresh-token", expires_in: 900 }, true, true),
  await run("② 會員中心忙碌、本站也暫時失敗", 503, { error: { code: "busy" } }, false, true),
  await run("③ 會員中心明確回 401 invalid_refresh", 401, { error: { code: "invalid_refresh" } }, true, false),
];
await browser.close();
server.close();
if (results.includes(false)) {
  console.error("⛔ 「舊版登入資料 → 新版仍然已登入」測試沒過，不部署（杜杜龍：更新絕不登出）。");
  process.exit(1);
}
console.log("✔ 舊版登入資料 → 新版仍然已登入（測試通過）");
