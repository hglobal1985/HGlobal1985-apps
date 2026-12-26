/**
 * 伺服器要想多久（目標 300 毫秒內）：模擬雲端的來回時間，看每一頁等了幾趟。
 *   node --no-warnings tools/speed/server.mjs                       常用的幾頁各量一次
 *   node --no-warnings tools/speed/server.mjs --show /home          把每一趟問了什麼列出來
 *   --as partner 用哪個身分　--data <搬好的資料夾> 用搬來的資料
 */
import { startSite } from "./cloud.mjs";

const args = process.argv.slice(2);
const opt = (n, d) => (args.includes(n) ? args.splice(args.indexOf(n), 2)[1] : d);
const [as, data, port] = [opt("--as", "guest"), opt("--data"), Number(opt("--port", 8825))];
const show = args.includes("--show") && !!args.splice(args.indexOf("--show"), 1);
const PATHS = ["/", "/api/v3/reels/feed?tab=for", "/home", "/find", "/night/2026", "/api/v3/courses/c-night"];
const LIMIT = 300;

const log = [];
const s = await startSite({ port, data, log });
const jar = as === "guest" ? "" : (await s.login(as)).cookies.map((c) => c.split(";")[0]).join("; ");
let bad = 0;
async function ask(how, path) {
  log.length = 0;
  const later = [];
  const from = performance.now();
  const headers = { cookie: jar, accept: path.startsWith("/api") ? "application/json" : "text/html", "x-guest-id": "speed-guest-1", "user-agent": "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36" };
  const res = await s.app.fetch(new Request(`http://localhost:${port}${path}`, { headers }), s.env, { waitUntil: (p) => later.push(p), passThroughOnException() {} });
  const reader = res.body?.getReader();
  let [size, first] = [0, 0];
  for (let r; reader && !(r = await reader.read()).done; ) (size += r.value.length), (first ||= performance.now() - from);
  const all = performance.now() - from;
  const mine = log.filter((x) => x.from - from < all);
  if (all > LIMIT || res.status >= 400) bad++;
  console.log(`${how}　${path}　${res.status}　開始送 ${Math.round(first)}、送完 ${Math.round(all)} 毫秒　問了 ${mine.length} 次　${(size / 1024).toFixed(0)} KB${all > LIMIT ? "　← 太慢" : ""}`);
  if (show) for (const x of mine.sort((a, b) => a.from - b.from)) console.log(`   ${String(Math.round(x.from - from)).padStart(5)} → ${String(Math.round(x.to - from)).padStart(5)}  ${x.what}`);
  for (let i = 0; i < later.length; i++) await later[i].catch(() => 0);
}
// 先跑一輪熱身：第一次執行要編譯程式，不算。
for (const path of args.length ? args : PATHS) {
  s.fresh();
  await s.app.fetch(new Request(`http://localhost:${port}${path}`, { headers: { cookie: jar } }), s.env, s.exec).then((r) => r.text());
}
console.log("");
for (const path of args.length ? args : PATHS) {
  s.fresh();
  await ask("剛開的機器", path);
  await ask("平常　　　", path);
}
process.exit(bad ? 1 : 0);
