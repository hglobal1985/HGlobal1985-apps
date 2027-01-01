/** App 還在下載時先畫的真內容：首頁、課程頁。資料對、標籤有收尾、人打的字不會變成程式、畫不出來就留著骨架。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { UPGRADING_MSG } from "../../../packages/shared/src/errors.ts";
import type { CoursePage } from "../../../packages/shared/src/watch/course.ts";
import type { HomePage } from "../../../packages/shared/src/walk/home.ts";
import { realCourse } from "../../app/stage/view/real/course.ts";
import { realHome } from "../../app/stage/view/real/home.ts";
import { cookieName } from "../src/kernel/session.ts";
import { realOf } from "../src/shell/real.ts";
import { SHELL } from "./cards.ts";
import { world } from "./world.ts";

const start = () => world({ files: { "/shell.json": SHELL } });
type W = Awaited<ReturnType<typeof start>>;
const open = async (w: W, path: string, who = "guest") => (await w.as(who).raw(path)).text();
/** 後半補上的真內容（到資料區塊之前）。 */
const real = (html: string): string => /<style>[\s\S]*?<\/style>([\s\S]*?)<\/main><\/div><script type="application\/json"/.exec(html.slice(html.indexOf('<div id="hg-frame"')))?.[1] ?? "";
/** 看得到的字。 */
const words = (html: string): string => html.replace(/<svg[\s\S]*?<\/svg>/g, "").replace(/<[^>]*>/g, " ").replace(/\s+/g, " ").trim();
/** 每個標籤都有收尾，沒有把「沒有資料」寫到畫面上。 */
function sound(html: string) {
  const stack: string[] = [];
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>/gi)) {
    if (["img", "path", "ellipse", "circle", "rect"].includes(m[2]!) || m[3]!.endsWith("/")) continue;
    if (!m[1]) stack.push(m[2]!);
    else assert.equal(stack.pop(), m[2], `標籤沒有對好：${html.slice(Math.max(0, m.index - 80), m.index + 20)}`);
  }
  assert.deepEqual(stack, []);
  assert.doesNotMatch(words(html), /undefined|NaN|null|\[object/);
  assert.doesNotMatch(html, /NaN|undefined/);
}
/** 舊版網站的登入正要換成新的人（<html class="o">）看到的：class 有 gs 的整塊不見。 */
function changing(html: string): string {
  const [, tag] = /<(\w+) class="[^"]*\bgs"/.exec(html) ?? [];
  if (!tag) return html;
  const at = html.search(/<\w+ class="[^"]*\bgs"/);
  let deep = 0;
  for (const m of html.slice(at).matchAll(new RegExp(`<(/?)${tag}\\b[^>]*>`, "g"))) if (!(deep += m[1] ? -1 : 1)) return changing(html.slice(0, at) + html.slice(at + m.index + m[0].length));
  return assert.fail(`標籤沒有收尾：${html.slice(at, at + 80)}`);
}
const D = { icons: {}, ios: false, today: "2026-12-26", guest: false, unknown: false, search: "" };

test("首頁：訪客看到登入卡和活動，會員看到自己的小樹；標籤都有收尾", async () => {
  const w = await start();
  const guest = real(await open(w, "/home"));
  sound(guest);
  assert.match(words(guest), /登入後，這裡有你的小樹/);
  // 搬家後第一次打開：伺服器還不知道他是誰，舊版網站的登入正要換成新的，不可以叫他登入
  assert.doesNotMatch(words(changing(guest)), /登入/);
  const mine = real(await open(w, "/home", "partner"));
  sound(mine);
  assert.match(words(mine), /今天看了 \d+ 分鐘/);
  assert.doesNotMatch(words(mine), /登入後，這裡有你的小樹/);
});
test("課程頁：課名、教材、網址指定的那一筆；整頁的資料和 App 拿到的同一份", async () => {
  const w = await start();
  const html = await open(w, "/night/2026", "partner");
  const x = real(html);
  sound(x);
  const page = (await w.as("partner").get("/courses/c-night")).body as CoursePage;
  assert.ok(words(x).includes(page.card.title));
  // 有分區塊的一進來只打開第一個（杜杜龍 2027-01-01）：其他的看得到區塊的名稱，教材要點開才有
  const split = page.blocks.some((b) => b.id);
  for (const b of page.blocks.filter((v) => v.title).slice(0, 5)) assert.ok(words(x).includes(b.title), b.title);
  if (!split) for (const l of page.lessons.slice(0, 5)) assert.ok(words(x).includes(l.title), l.title);
  assert.equal(x.split('class="rw').length - 1, split ? page.blocks.find((b) => b.title)!.lessons.filter((id) => page.lessons.some((l) => l.id === id && l.media && !l.asFile)).length : Math.min(12, page.lessons.length));
  const nth = (h: string) => /<a class="rw on"[^>]*href="([^"]*)"/.exec(h)?.[1];
  // 只有文件的不在「列表」裡（杜杜龍 2026-12-31），在「附件」。
  const last = page.lessons.filter((l) => l.no && l.media).at(-1)!;
  assert.equal(nth(real(await open(w, `/night/2026?${last.no}`, "partner"))), `/night/2026?${last.no}`);
});
test("還不能看的課：訪客請他登入；會員中心忙的時候不可以叫他登入", async () => {
  const w = await start();
  const guest = real(await open(w, "/901/9"));
  sound(guest);
  assert.match(words(guest), /登入後免費報名/);
  assert.ok(!guest.includes('class="pl"'), "鎖住時沒有播放鈕");
  assert.doesNotMatch(words(changing(guest)), /登入/);
  assert.match(await open(w, "/901/9"), /\.o \.gs\{display:none!important\}/);
  // 帶著登入憑證，會員中心卻沒回答他是誰。
  const lost = await world({ files: { "/shell.json": SHELL }, id: { "session/check": () => { throw new Error("會員中心沒回答"); } } });
  const busy = real(await (await lost.as("guest").raw("/901/9", { headers: { cookie: `${cookieName(lost.env)}=partner.${"y".repeat(30)}` } })).text());
  sound(busy);
  assert.ok(words(busy).includes(UPGRADING_MSG), words(busy).slice(0, 200));
  assert.doesNotMatch(words(busy), /登入|報名後/);
});
test("標題、名字裡放程式碼：不會變成程式", async () => {
  const w = await start();
  const evil = `"><script>alert(1)</script><img src=x onerror=alert(1)>`;
  const dirty = (v: unknown, key = ""): unknown => (typeof v === "string" ? (["src", "path", "href", "tint", "icon", "color", "why", "starts", "ends", "on", "media", "type", "kind", "key"].includes(key) ? v : evil) : Array.isArray(v) ? v.map((x) => dirty(x, key)) : v && typeof v === "object" ? Object.fromEntries(Object.entries(v).map(([k, x]) => [k, dirty(x, k)])) : v);
  const course = dirty((await w.as("partner").get("/courses/c-night")).body) as CoursePage;
  const home = dirty((await w.as("partner").get("/home")).body) as HomePage;
  for (const h of [realCourse(course, D), realHome(home, D), realHome({ ...home, tree: null }, { ...D, guest: true })]) assert.ok(!/<script|<img src=x/i.test(h), h.slice(0, 300));
});
test("資料少一塊：留著灰色骨架，記下來，不會整頁打不開", async () => {
  let wrong = 0;
  const ask = { path: "/home", search: "", at: null, assets: {}, ua: "", ms: Date.now() };
  const boot = { viewer: null, unknown: false, data: { "/home": { tree: null } } } as never;
  assert.equal(realOf({ ...ask, boot }, () => wrong++), "");
  assert.equal(wrong, 1);
  assert.equal(realOf({ ...ask, boot: null }, () => wrong++), "");
  const w = await start();
  assert.ok(!(await open(w, "/find")).includes("data-real"), "其他頁還是骨架");
});
