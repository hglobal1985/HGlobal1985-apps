/**
 * 佈景前後對照：每一款在幾個重要的畫面各拍一張，再和另一次拍的比，差一點點都會說。
 *   拍：node apps/app/tests/live/skins.mjs <port> <放圖的資料夾> [哪一款,哪一款]     （要先開著本機網站；不寫就是全部的款；有一張打不開、出錯就算不過）
 *   比：node apps/app/tests/live/skins.mjs 比 <資料夾甲> <資料夾乙>
 * 改佈景的共用部分、或改版面以後用：改之前拍一次、改之後拍一次。動畫都停住、亂數固定，畫面才會每次一樣。
 */
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { CARDS } from "../../../../packages/skins/cards.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const [port, out, list] = process.argv.slice(2);
const browser = await chromium.launch();
let wrong = 0;

if (port === "比") await compare(out, list);
else await shoot();
await browser.close();
process.exit(wrong ? 1 : 0);

async function shoot() {
  mkdirSync(out, { recursive: true });
  const base = `http://localhost:${port}`;
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  /** 名字、誰、哪一頁、多大（手機、平板橫式、電腦）。 */
  const PHONE = [390, 844, true], WIDE = [1180, 820, true], DESK = [1440, 900, false];
  const LINE_UA = "Mozilla/5.0 (Linux; Android 15; Pixel 9 Build/AP4A; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/140.0.0.0 Mobile Safari/537.36 Line/15.0.0/IAB";
  const SHOTS = [
    ["reel", "partner", "/", PHONE], ["home", "partner", "/home", PHONE], ["home-dark", "partner", "/home", PHONE, { dark: true }], ["home-wide", "partner", "/home", WIDE], ["home-desk", "partner", "/home", DESK],
    ["reel-wide", "partner", "/", WIDE], ["find", "partner", "/find", PHONE], ["people", "partner", "/find?tab=people", PHONE], ["chat", "partner", "/chat", PHONE], ["hq", "partner", "/chat/@secretary", PHONE],
    ["hq-dark", "partner", "/chat/@secretary", PHONE, { dark: true }], ["me", "partner", "/me", PHONE], ["me-desk", "partner", "/me", DESK], ["pass", "partner", "/me/pass", PHONE], ["badges", "partner", "/me/achievements", PHONE], ["rank", "partner", "/rank", PHONE],
    ["invite", "partner", "/me/invite", PHONE], ["set", "partner", "/me/settings", PHONE], ["gate", "guest", "/gate", PHONE], ["home-guest", "guest", "/home", PHONE], ["me-guest", "guest", "/me", PHONE],
    ["guide", "guest", "/home", PHONE, { ua: LINE_UA }], ["guide-dark", "guest", "/home", PHONE, { ua: LINE_UA, dark: true }], ["door", "", `http://localhost:${Number(port) + 1000}/login`, PHONE], ["door-desk", "", `http://localhost:${Number(port) + 1000}/login`, DESK],
  ];
  for (const skin of (list?.split(",") ?? CARDS.map((x) => x.id))) {
    // 後台把這一款排成今天在過節（示範資料，不是正式站）。
    const boss = await browser.newContext({ serviceWorkers: "block" });
    const p = await boss.newPage();
    await p.goto(`${base}/dev/login?as=super&back=/me`);
    const ok = await p.evaluate(async (change) => (await fetch("/api/v3/admin/settings/festivals", { method: "PUT", headers: { "content-type": "application/json", "x-hg": "1" }, body: JSON.stringify({ change }) })).status, { list: skin === "classic" ? [] : [{ id: "look", title: "試穿", skin, on: true, when: { how: "once", from: day(-2), to: day(2) } }] });
    if (ok !== 200) throw new Error(`排佈景沒有成功（${ok}）`);
    await boss.close();
    await new Promise((r) => setTimeout(r, 6000)); // 設定每五秒看一次
    const queue = [...SHOTS];
    await Promise.all(Array.from({ length: 4 }, async () => {
      for (let s = queue.shift(); s; s = queue.shift()) {
        const [name, who, path, [width, height, touch], more = {}] = s;
        const c = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: "zh-TW", serviceWorkers: "block", reducedMotion: "reduce", colorScheme: more.dark ? "dark" : "light", ...(more.ua ? { userAgent: more.ua } : {}) });
        const page = await c.newPage();
        await page.addInitScript(() => { let n = 7; Math.random = () => ((n = (n * 16807) % 2147483647) - 1) / 2147483646; });
        page.on("pageerror", (e) => (wrong++, console.log(`✗ ${skin} ${name}：畫面出錯 ${e.message}`)));
        await page.goto(path.startsWith("http") ? path : who === "guest" ? base + path : `${base}/dev/login?as=${who}&back=${path}`);
        await page.waitForTimeout(5000);
        // 真的穿上這一款了沒（引導頁和會員中心是另外的小網頁，沒有這個記號）。
        const worn = /^(guide|door)/.test(name) ? skin : await page.evaluate(() => document.documentElement.dataset.skin ?? "classic");
        if (worn !== skin) wrong++, console.log(`✗ ${skin} ${name}：沒有換上，還是「${worn}」`);
        await page.screenshot({ path: join(out, `${skin}-${name}.png`), animations: "disabled", mask: [page.locator("video,iframe")] });
        await c.close();
      }
    }));
    console.log(`${skin}：${SHOTS.length} 張`);
  }
}
/** 兩個資料夾同名的圖一點一點比；差的印出來（差多少點、在哪一塊）。 */
async function compare(a, b) {
  const p = await browser.newPage();
  const url = (dir, f) => `data:image/png;base64,${readFileSync(join(dir, f)).toString("base64")}`;
  let bad = 0;
  for (const f of readdirSync(a).filter((x) => x.endsWith(".png"))) {
    const d = await p.evaluate(async ([x, y]) => {
      const px = async (src) => { const i = new Image(); i.src = src; await i.decode(); const c = new OffscreenCanvas(i.width, i.height), g = c.getContext("2d"); g.drawImage(i, 0, 0); return g.getImageData(0, 0, i.width, i.height); };
      const [m, n] = [await px(x), await px(y)];
      if (m.width !== n.width || m.height !== n.height) return { n: -1 };
      let count = 0, l = 1e9, t = 1e9, r = 0, z = 0;
      for (let i = 0; i < m.data.length; i += 4) if (Math.abs(m.data[i] - n.data[i]) + Math.abs(m.data[i + 1] - n.data[i + 1]) + Math.abs(m.data[i + 2] - n.data[i + 2]) > 12) { const q = i / 4, X = q % m.width, Y = (q / m.width) | 0; count++; l = Math.min(l, X); r = Math.max(r, X); t = Math.min(t, Y); z = Math.max(z, Y); }
      return { n: count, at: `左 ${l} 上 ${t} 右 ${r} 下 ${z}` };
    }, [url(a, f), url(b, f)]);
    if (d.n) { bad++; console.log(`✗ ${f}：${d.n < 0 ? "大小不一樣" : `差 ${d.n} 點（${d.at}）`}`); }
  }
  console.log(bad ? `有 ${bad} 張不一樣` : "全部一模一樣");
}
