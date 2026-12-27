/** 畫面函式：伺服器和手機共用的那一份，不可以把人打的字變成程式、不可以漏掉該有的按鈕。 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Reel, ReelEntry, ReelFeed } from "../../../../packages/shared/src/stage.ts";
import { TABS } from "../../../../packages/shared/src/routes.ts";
import { demoFeed, demoReel } from "../demo/data.ts";
import { CSS } from "../view/all-css.ts";
import { FRAME_CSS, FRAME_END, type Frame, frameHtml, TAB_SKELETON } from "../view/frame.ts";
import { icon } from "../view/icons.ts";
import { ratioOf, reelHtml, youtubeSrc } from "../view/reel.ts";
import { navHtml, pageHtml, stageHtml } from "../view/stage.ts";

const count = (s: string, what: string) => s.split(what).length - 1;
/** 伺服器先送到內容開頭，查好資料再補後面。 */
const whole = (f: Frame) => frameHtml(f) + FRAME_END;
/** 每個開頭的標籤都有收尾（簡單版：只看會成對的）。 */
function balanced(html: string) {
  const open: string[] = [];
  for (const m of html.matchAll(/<(\/?)([a-z][a-z0-9]*)([^>]*)>/gi)) {
    const name = m[2]!.toLowerCase();
    if (["img", "br", "path", "ellipse", "circle", "rect", "link", "meta", "use"].includes(name) || m[3]!.endsWith("/")) continue;
    if (!m[1]) open.push(name);
    else assert.equal(open.pop(), name, `標籤沒有對好：${html.slice(Math.max(0, m.index - 60), m.index + 20)}`);
  }
  assert.deepEqual(open, []);
}
test("一支影片該有的都在：讚、留言、清單、分享、訂閱、看完整版", () => {
  const h = reelHtml(demoReel(3), 0);
  for (const a of ["like", "comments", "save", "share", "owner", "info", "desc", "likers", "full"]) assert.equal(count(h, `data-a="${a}"`), 1, a);
  assert.equal(count(h, `data-a="sub"`), 2, "完整資訊的訂閱鈕、縮小以後的加號");
  balanced(h);
});
test("標題、名字、說明裡放程式碼：一律變成普通文字", () => {
  const evil = `"><script>alert(1)</script><img src=x onerror=alert(1)>`;
  const r: Reel = { ...demoReel(1), title: evil, desc: evil, courseTitle: evil, who: evil, id: evil, poster: `javascript:alert(1)`, href: "javascript:alert(1)", owner: { ...demoReel(1).owner, name: evil, image: "javascript:1" }, likers: [{ name: evil, avatar: null }], likes: 1 };
  const grid: ReelEntry = { insert: true, kind: "grid", id: evil, title: evil, cards: [{ key: "a", title: evil, sub: evil, image: "javascript:1", href: "javascript:1" }] };
  for (const h of [reelHtml(r, 0), pageHtml(grid, 0), whole({ tab: "find", title: evil, sub: evil, skeleton: "list" }), stageHtml({ feed: { items: [r], cursor: null, tab: "for" }, origin: "https://x", ios: true })]) {
    assert.ok(!/<script|<img src=x|javascript:/i.test(h), h.slice(0, 200));
    balanced(h);
  }
});
test("影片比例：不知道的當橫式，太誇張的不採用", () => {
  assert.deepEqual([ratioOf({ ratio: null }), ratioOf({ ratio: 0.5625 }), ratioOf({ ratio: 99 }), ratioOf({ ratio: 0 })], [1.7778, 0.5625, 1.7778, 1.7778]);
});
test("YouTube 一律靜音自動播、不顯示它自己的按鈕；編號不可以夾帶別的參數", () => {
  const u = new URL(youtubeSrc("abc&autoplay=0", 12.9, "https://learn.example"));
  assert.deepEqual([u.searchParams.get("mute"), u.searchParams.get("autoplay"), u.searchParams.get("start"), u.searchParams.get("controls"), u.searchParams.get("origin")], ["1", "1", "12", "0", "https://learn.example"]);
  assert.equal(u.searchParams.getAll("autoplay").length, 1);
});
test("整個舞台：第一支連播放器一起畫；YouTube、短片、串流各自寫對", () => {
  const one = (n: number, ios = false) => stageHtml({ feed: { items: [demoReel(n)], cursor: null, tab: "for" }, origin: "https://x", ios });
  assert.match(one(0), /<video [^>]*autoplay src="\/api\/v2\/media\/demo\/m1\.mp4"/);
  assert.match(one(6), /<iframe src="https:\/\/www\.youtube-nocookie\.com\/embed\//);
  assert.ok(!/<video [^>]*src=/.test(one(3)), "安卓、電腦的串流要等播放程式，不可以先寫網址");
  assert.match(one(3, true), /<video [^>]*src="\/api\/v2\/media\/demo\/hls\/h1\.m3u8"/);
  for (const n of [0, 3, 6]) balanced(one(n));
});
test("沒有登入的人：舞台上有記號，簡單畫面就不放「清單」", () => {
  const feed = { items: [demoReel(0)], cursor: null, tab: "for" } as const;
  assert.match(stageHtml({ feed: { ...feed, items: [...feed.items] }, origin: "https://x", ios: false, guest: true }), /^<div id="stage" class="sg gu"/);
  assert.match(stageHtml({ feed: { ...feed, items: [...feed.items] }, origin: "https://x", ios: false }), /^<div id="stage" class="sg"/);
});
test("沒有內容、第一頁是穿插頁也畫得出來", () => {
  balanced(stageHtml({ feed: { items: [], cursor: null, tab: "tech" }, origin: "https://x", ios: false }));
  for (const e of demoFeed("for", 0, undefined, true).items) balanced(pageHtml(e, 3));
});
test("五個分頁：名稱、網址照正本；未讀超過 99 寫 99+；只有一個亮著", () => {
  const h = navHtml("chat", 120);
  for (const t of TABS) assert.ok(h.includes(`href="${t.path}"`) && h.includes(`<span>${t.label}</span>`), t.key);
  assert.equal(count(h, 'class="on"'), 1);
  assert.ok(h.includes("<u>99+</u>") && navHtml("me", 0).includes("<u></u>"));
  balanced(h);
});
test("最上面：標題卡在分類的上面；十個分類照順序，後台改了順序、關掉的，伺服器先畫的就對", () => {
  const draw = (feed: Partial<ReelFeed>) => stageHtml({ feed: { items: [], cursor: null, tab: "food", ...feed }, origin: "https://x", ios: false });
  const names = (h: string) => [...h.matchAll(/data-a="tab"[^>]*>([^<]+)</g)].map((m) => m[1]);
  const h = draw({});
  assert.deepEqual(names(h), ["產品", "事業", "訂閱", "AI推薦", "公益", "營養", "美容", "高科技", "日用品", "烹飪"]);
  assert.ok(h.indexOf('class="hd"') < h.indexOf('class="tb r"') && /class="hd">.*短影音<small>寰宇行動大學 H-Global<\/small>/.test(h));
  assert.ok(h.includes('data-t="food" class="on"'));
  assert.deepEqual(names(draw({ tabs: ["for", "cook", "food"] })), ["AI推薦", "烹飪", "營養"]);
});
test("外框：每一種骨架都畫得出來，分頁第一頁放標誌、裡面的頁放返回", () => {
  for (const skeleton of [...new Set(Object.values(TAB_SKELETON)), "play", "course", "list"] as const) balanced(whole({ tab: "find", title: "找課", skeleton }));
  assert.ok(frameHtml({ tab: "find", title: "找課", skeleton: "cards" }).includes('class="lg"'));
  const inside = frameHtml({ tab: "find", title: "課程", back: true, skeleton: "course" });
  assert.ok(inside.includes("data-up") && inside.includes('href="/find"') && !inside.includes('class="lg"'));
  const play = frameHtml({ tab: "find", title: "課程", back: true, skeleton: "play" });
  assert.ok(play.includes('class="pv"') && play.includes("data-up") && !play.includes("<header>"), "課程頁沒有工具列，最上面是影片那一格");
});
test("外框的工具列：每一頁最右邊都是靜音鈕，而且只有一顆；全站沒有鈴鐺", () => {
  const right = (f: Frame) => /<div class="rt">(.*?)<\/div>/.exec(frameHtml(f))![1]!;
  const labels = (h: string) => [...h.matchAll(/aria-label="([^"]+)"/g)].map((m) => m[1]);
  for (const [tab, others] of [["home", ["搜尋"]], ["find", []], ["chat", ["搜尋"]], ["me", ["設定"]], [null, ["搜尋"]]] as const) {
    const h = right({ tab, title: "示範", skeleton: "cards" });
    assert.match(h, /<span class="sb0 mz">(?:(?!<span).)*<\/span>$/, `${tab} 最右邊不是靜音鈕`);
    assert.deepEqual([labels(h), count(h, "mz")], [[...others], 1], String(tab));
  }
  const inside = right({ tab: "me", title: "報名紀錄", back: true, skeleton: "list" });
  assert.ok(inside.startsWith('<span class="sb0 mz">') && count(inside, "sb0") === 1, "有返回箭頭的頁右邊只有靜音鈕");
  assert.ok(!/notices|鈴/.test(frameHtml({ tab: "home", title: "示範", skeleton: "cards" })));
});
test("樣式裡用到的動畫都有寫、圖示都存在", () => {
  for (const css of [CSS, FRAME_CSS]) {
    const names = new Set([...css.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]));
    for (const m of css.matchAll(/animation:([a-zA-Z][\w-]*)/g)) if (m[1] !== "none") assert.ok(names.has(m[1]), `少了動畫 ${m[1]}`);
  }
  for (const n of ["like", "talk", "save", "share", "loud", "mute", "cc", "play", "pause", "home", "find", "reels", "chat", "me", "gear", "sound", "hush", "back"]) assert.ok(icon(n), n);
});
test("App 的共用樣式不可以套到短影音的畫面：分類列曾經因為兩邊用了同一個記號，App 一載入就不見了", () => {
  const kit = readFileSync(new URL("../../../../packages/kit/src/theme/kit.css", import.meta.url), "utf8").replace(/\/\*[\s\S]*?\*\//g, "");
  // 單獨用一個 data-… 記號、沒有寫在哪裡面的那幾條。
  const loose = new Set([...kit.matchAll(/([^{}]+)\{/g)].flatMap((m) => m[1]!.split(",")).map((x) => /^\s*\[(data-[a-z]+)[^\]]*\]/.exec(x)?.[1]).filter((x) => x !== undefined));
  assert.ok(loose.size > 3);
  const run = readdirSync(new URL("../run/", import.meta.url)).filter((f) => f.endsWith(".ts")).map((f) => readFileSync(new URL(`../run/${f}`, import.meta.url), "utf8"));
  const html = stageHtml({ feed: demoFeed("for", 1), origin: "https://x", ios: true }) + run.join("\n");
  for (const name of loose) assert.ok(!new RegExp(`["\\s[]${name}[\\s"=\\]>]`).test(html), `${name}：短影音的畫面也在用，換一個名字，或在 kit.css 寫清楚是在哪一塊裡面`);
});

test("直式影片縮小以後：工具列最上面有頭像（按了資訊回來）和加號（直接訂閱）；訂閱過的沒有加號", () => {
  const r = demoReel(0);
  const page = (subscribed: boolean) => reelHtml({ ...r, ratio: 0.5625, owner: { ...r.owner, subscribed } }, 0);
  assert.match(page(false), /class="sd"><div class="me"><button[^>]*data-a="info"[\s\S]*?<button[^>]*class="ad" data-a="sub" aria-pressed="false" aria-label="訂閱/);
  assert.match(page(true), /class="ad on" data-a="sub" aria-pressed="true"/);
});
