/**
 * 染色測試：把整個網站染成一個怪顏色（紫紅），一頁一頁找「還留著經典校園的綠」的地方（杜杜龍 2026-12-27：按鈕、膠囊、字、標題、框線都要跟著佈景主題的主色換）。
 *   node apps/app/tests/live/dye.mjs <port> [快|只看名字有這個字的] [放圖的資料夾]     （要先開著本機網站）
 * 怪顏色只有測試時才有：從外面帶進瀏覽器，不在任何一款佈景裡，也不會進正式下載。連「成功」的綠也一起換掉，所以畫面上剩下的綠就是漏的。
 * 抓到的時候：那一處改用 useTheme() 的 c.…、舞台的 var(--…)；真的是固定不換的顏色，寫進下面的 STAY 和原因。
 */
import { mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import { join } from "node:path";

import { ADMIN_FOLLOW, chatDark, chatLight, dark, light, tints } from "../../../../packages/kit/src/theme/tokens.ts";
import { autoDoor } from "../../../../packages/skins/auto/door.ts";
import { doorOf } from "../../../../packages/skins/door.ts";
import { dye } from "../../../../packages/skins/palette.ts";
import { PLAIN } from "../../../../packages/skins/plain.ts";
import { stageOf } from "../../../../packages/skins/stage.ts";

const { chromium } = createRequire(import.meta.url)("playwright");
const [port, only = "", out = ""] = process.argv.slice(2);
const base = `http://localhost:${port}`;

const odd = dye({ main: { light: "#A0147A", dark: "#D94FB4" }, light: { success: "#8A2BB8", successSoft: "#F3E6FA" }, dark: { success: "#C08AF0", successSoft: "#33203F" } });
/** 借耶誕那一款的代號穿：伺服器先畫的樣式在路上換成怪顏色的。 */
const WEAR = "xmas";
const CSS = stageOf(WEAR, odd).css;

/** 每一款佈景都一樣的綠：[顏色, 為什麼]。 */
const STAY = {
  "#01481A": "App 圖示自己的底色（沒有圖的時候放圖示）", "#06C755": "LINE 規定的綠", "#34A853": "Google 的標誌", "#28C840": "小視窗的綠燈",
  [chatLight.mine]: "聊天自己的泡泡", [chatDark.mine]: "聊天自己的泡泡",
};
/** 找課、管理中心靠顏色認地方的那幾種，只有這幾頁可以有；標題（h1～h3）還是要跟著佈景，只有找課的分區標題不用。 */
const AREAS = Object.values(tints).flat().map((x) => x.toUpperCase());

const PHONE = [390, 844, true], DESK = [1440, 900, false];
/** 名字、誰、哪一頁、多大、areas＝有固定分區顏色的頁、admin＝管理中心（底色和字是自己的，只有主色那一組跟著換）。前面有星號的是上線前也看的那幾頁。 */
const PAGES = [
  ["*reel", "partner", "/", PHONE], ["*home", "partner", "/home", PHONE, { areas: true }], ["home-desk", "partner", "/home", DESK, { areas: true }], ["*find", "partner", "/find", PHONE, { areas: "標題也是" }], ["find-star", "partner", "/find?head=people", PHONE, { areas: "標題也是" }], ["find-people", "partner", "/find?tab=people", PHONE], ["find-all", "partner", "/find?by=head&value=courses", PHONE], ["find-search", "partner", "/find?q=示範", PHONE, { areas: "標題也是" }], ["*course", "partner", "/course/12", PHONE], ["course-night", "partner", "/night/2026", PHONE],
  ["*chat", "partner", "/chat", PHONE], ["room", "partner", "/chat/@secretary", PHONE], ["said", "partner", "/chat/comment", PHONE], ["tasks", "super", "/chat/task", PHONE, { areas: true }], ["line", "partner", "/chat/line", PHONE], ["*me", "partner", "/me", PHONE], ["me-desk", "partner", "/me", DESK], ["*set", "partner", "/me/settings", PHONE],
  ["pass", "partner", "/me/pass", PHONE], ["badges", "partner", "/me/achievements", PHONE], ["rank", "partner", "/rank", PHONE], ["invite", "partner", "/me/invite", PHONE], ["join", "partner", "/me/join", PHONE], ["orders", "partner", "/me/orders", PHONE],
  ["space", "partner", "/me/space", PHONE], ["lists", "partner", "/me/lists", PHONE], ["apps", "partner", "/me/apps", PHONE], ["team", "super", "/me/team", PHONE], ["listen", "partner", "/listen", PHONE], ["files", "partner", "/files", PHONE], ["recipes", "partner", "/recipes", PHONE],
  ["*admin", "super", "/admin", PHONE, { admin: true }], ["admin-desk", "super", "/admin", DESK, { admin: true }], ["admin-people", "super", "/admin/people", PHONE, { admin: true }], ["admin-content", "super", "/admin/content", PHONE, { admin: true }], ["*admin-fest", "super", "/admin/festivals", PHONE, { admin: true }], ["admin-cost", "super", "/admin/cost", PHONE, { admin: true }], ["admin-health", "super", "/admin/health", PHONE, { admin: true }],
  ["studio", "super", "/studio/c-night", PHONE, { admin: true }], ["*gate", "guest", "/gate", PHONE], ["home-guest", "guest", "/home", PHONE, { areas: true }], ["me-guest", "guest", "/me", PHONE], ["*door", "", `http://localhost:${Number(port) + 1000}/login`, PHONE],
].filter(([name]) => (only === "快" ? name.startsWith("*") : !only || name.includes(only)));

const browser = await chromium.launch();
/** 把怪顏色排成今天在過節（示範資料，不是正式站）。 */
async function wear(on) {
  const day = (n) => new Date(Date.now() + n * 86_400_000).toISOString().slice(0, 10);
  const c = await browser.newContext({ serviceWorkers: "block" });
  const p = await c.newPage();
  await p.goto(`${base}/dev/login?as=super&back=/me`);
  const status = await p.evaluate(async (change) => (await fetch("/api/v3/admin/settings/festivals", { method: "PUT", headers: { "content-type": "application/json", "x-hg": "1" }, body: JSON.stringify({ change }) })).status, { list: on ? [{ id: "dye", title: "染色", skin: WEAR, on: true, when: { how: "once", from: day(-2), to: day(2) } }] : [] });
  if (status !== 200) throw new Error(`排佈景沒有成功（${status}）`);
  await c.close();
}
/** 在畫面裡跑：每一個元素（連前後的小裝飾）用到的顏色都看一遍，把綠的列出來。 */
function greens({ stay, classic, areas, heads }) {
  const hex = (r, g, b) => `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, "0")).join("")}`.toUpperCase();
  const bad = (text, title) => [...text.matchAll(/rgba?\(([\d.]+), ([\d.]+), ([\d.]+)(?:, ([\d.]+))?\)/g)].flatMap(([, r, g, b, a = "1"]) => {
    const [R, G, B] = [r, g, b].map(Number), name = hex(R, G, B), max = Math.max(R, G, B), min = Math.min(R, G, B);
    if (Number(a) < 0.02 || stay.includes(name) || (!title && areas.includes(name))) return [];
    if (classic.includes(name)) return [name];
    // 綠：綠的那一格最大，而且看得出顏色（灰灰的不算）。
    const hue = max === G ? 120 + (60 * (B - R)) / (max - min || 1) : -1;
    return hue >= 80 && hue <= 175 && max - min >= 14 ? [name] : [];
  });
  /** 圖（小樹、葉子、標誌）：一張裡面有好幾種顏色的向量圖。一個顏色的是圖示，照樣要看。 */
  const pictures = new Map();
  const picture = (el) => {
    const svg = el.closest("svg");
    if (!svg) return false;
    if (!pictures.has(svg)) pictures.set(svg, new Set([...svg.querySelectorAll("*")].flatMap((x) => { const s = getComputedStyle(x); return [s.fill, s.stroke].filter((v) => v.startsWith("rgb") && !v.endsWith(", 0)")); })).size > 3);
    return pictures.get(svg);
  };
  const found = new Map();
  const note = (el, where, text) => {
    for (const name of bad(text, !heads && !!el.closest("h1, h2, h3"))) {
      const key = `${where} ${name}`, box = el.getBoundingClientRect();
      const say = (el.getAttribute("aria-label") || el.textContent || "").trim().replace(/\s+/g, " ").slice(0, 16);
      const old = found.get(key) ?? { n: 0, at: `${el.tagName.toLowerCase()}${typeof el.className === "string" && el.className && el.className.length < 30 ? `.${el.className}` : ""}「${say}」（左 ${Math.round(box.left)} 上 ${Math.round(box.top)}）` };
      found.set(key, { ...old, n: old.n + 1 });
    }
  };
  for (const el of document.querySelectorAll("html, body, body *")) {
    if (/^(SCRIPT|STYLE|NOSCRIPT|TEMPLATE|IFRAME|VIDEO|IMG)$/.test(el.tagName) || picture(el)) continue;
    const drawn = el instanceof SVGElement;
    for (const part of [null, "::before", "::after"]) {
      if (part && drawn) continue;
      const s = getComputedStyle(el, part);
      if (part && (s.content === "none" || s.content === "normal")) continue;
      if (drawn) {
        if (el.tagName !== "svg") note(el, "圖示", `${s.fill} ${s.stroke}`);
        continue;
      }
      if (part || [...el.childNodes].some((x) => x.nodeType === 3 && x.data.trim()) || /^(INPUT|TEXTAREA)$/.test(el.tagName)) note(el, "字", s.color);
      note(el, "底色", `${s.backgroundColor} ${s.backgroundImage.startsWith("url") ? "" : s.backgroundImage}`);
      note(el, "陰影", s.boxShadow);
      for (const side of ["Top", "Right", "Bottom", "Left"]) if (parseFloat(s[`border${side}Width`]) > 0 && s[`border${side}Style`] !== "none") note(el, "框線", s[`border${side}Color`]);
      if (s.outlineStyle !== "none" && parseFloat(s.outlineWidth) > 0) note(el, "外框", s.outlineColor);
    }
  }
  return [...found].map(([key, x]) => `${key}：${x.at}${x.n > 1 ? `，共 ${x.n} 處` : ""}`);
}
/** 經典校園自己的顏色，這次有換掉的：一個都不可以剩。 */
const now = new Set([odd.light, odd.dark].flatMap((x) => Object.values(x)).map((x) => x.toUpperCase()));
const gone = (keys) => [...new Set([light, dark].flatMap((x) => keys.map((k) => x[k].toUpperCase())).concat(PLAIN.classic.main))].filter((x) => /^#.{6}$/.test(x) && !now.has(x));
/** 管理中心自己的「成功」還是綠的。 */
const DESK_STAY = [light.success, dark.success, light.successSoft, dark.successSoft];

let wrong = 0;
async function look([star, who, path, [width, height, touch], more = {}]) {
  const name = star.replace("*", "");
  const c = await browser.newContext({ viewport: { width, height }, isMobile: touch, hasTouch: touch, locale: "zh-TW", serviceWorkers: "block", reducedMotion: "reduce", colorScheme: "light" });
  await c.addInitScript((x) => (globalThis.hgDye = x), odd);
  await c.route((u) => u.port === String(port) || u.port === String(Number(port) + 1000), async (route) => {
    if (route.request().resourceType() !== "document") return route.fallback();
    const res = await route.fetch({ maxRedirects: 0 });
    if (!res.headers()["content-type"]?.startsWith("text/html")) return route.fulfill({ response: res });
    const [html, own] = [await res.text(), doorOf(WEAR)], mine = autoDoor(odd);
    const next = html.replace(new RegExp(`html\\[data-skin=${WEAR}\\]\\{--g:[\\s\\S]*?</style>`), () => `${CSS}</style>`).replace(own.css, () => mine.css).replace(own.html, () => mine.html);
    return route.fulfill({ response: res, body: next });
  });
  const page = await c.newPage();
  page.on("pageerror", (e) => (wrong++, console.log(`✗ ${name}：畫面出錯 ${e.message}`)));
  // 登入會轉址，轉過去的那一頁換不到樣式，所以先登入、再自己打開那一頁。
  if (who && who !== "guest") await page.goto(`${base}/dev/login?as=${who}&back=/api/v3/version`);
  await page.goto(path.startsWith("http") ? path : base + path);
  const door = name === "door";
  await page.waitForFunction(() => document.querySelector("#root > *") || document.querySelector("main"), null, { timeout: 15_000 }).catch(() => {});
  await page.waitForTimeout(door ? 300 : 2500);
  // 真的染上去了沒：沒染上就什麼都抓不到，不可以當成通過。
  const worn = door ? (await page.locator(".ad").count()) > 0 : await page.evaluate(([skin, g]) => document.documentElement.dataset.skin === skin && getComputedStyle(document.documentElement).getPropertyValue("--g").trim() === g, [WEAR, odd.light.navBar]);
  if (!worn) wrong++, console.log(`✗ ${name}：沒有染上去，這一頁沒有看到`);
  for (const mode of ["light", "dark"]) {
    await page.emulateMedia({ colorScheme: mode, reducedMotion: "reduce" });
    if (mode === "dark") await page.waitForTimeout(400);
    const found = await page.evaluate(greens, { stay: [...Object.keys(STAY), ...(more.admin ? DESK_STAY : [])].map((x) => x.toUpperCase()), classic: gone(more.admin ? ADMIN_FOLLOW : Object.keys(light)), areas: more.areas || more.admin ? AREAS : [], heads: more.areas === "標題也是" });
    for (const x of found) wrong++, console.log(`✗ ${name}（${mode === "light" ? "淺色" : "深色"}）${x}`);
    if (out) await page.screenshot({ path: join(out, `dye-${name}-${mode}.png`), animations: "disabled" });
  }
  await c.close();
}
try {
  if (out) mkdirSync(out, { recursive: true });
  await wear(true);
  await new Promise((r) => setTimeout(r, 6000)); // 設定每五秒看一次
  const queue = [...PAGES];
  await Promise.all(Array.from({ length: 5 }, async () => {
    for (let x = queue.shift(); x; x = queue.shift()) await look(x).catch((e) => (wrong++, console.log(`✗ ${x[0]}：打不開 ${String(e.message).split("\n")[0]}`)));
  }));
} finally {
  await wear(false).catch(() => {});
  await browser.close();
}
console.log(wrong ? `染色測試：${wrong} 個地方沒有跟著佈景的主色換` : `染色測試：${PAGES.length} 頁都跟著換了`);
process.exit(wrong ? 1 : 0);
