/** 伺服器先畫的殼：第一頁夠小、分享預覽正確、人打的字不會變成程式、每一段程式都在安全設定的名單裡。 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { gzipSync } from "node:zlib";
import type { Boot } from "../../../packages/shared/src/boot.ts";
import { OFFLINE_MSG, UPGRADING_HINT, UPGRADING_TITLE } from "../../../packages/shared/src/errors.ts";
import { buildStage } from "../../app/stage/build.mjs";
import { demoFeed } from "../../app/stage/demo/data.ts";
import { stripOf } from "../../../packages/skins/strip.ts";
import { offlinePage, upgradingPage } from "../src/shell/down.ts";
import { NO_FEST } from "../src/shell/fest.ts";
import { framePage, skeletonOf, type FramePage } from "../src/shell/frame-page.ts";
import { guidePage, wantsGuide } from "../src/shell/guide.ts";
import { jsonBlock, shareTags } from "../src/shell/head.ts";
import { pageHeaders } from "../src/shell/headers.ts";
import { reelPage, type ReelPage } from "../src/shell/reel-page.ts";
import { whoOf } from "../src/shell/types.ts";

const EVIL = `</script><script>alert(1)</script>"><img src=x onerror=alert(1)>`;
const ANDROID = "Mozilla/5.0 (Linux; Android 14; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36";
const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";
const pages: [string, string[]][] = [["^\\/find\\/?$", ["/_expo/find.js", "/_expo/shared.js"]], ["^\\/course\\/[^/]+\\/?$", ["/_expo/course.js"]], ["^\\/.+\\/?$", ["/_expo/short.js"]], ["^\\/\\/?$", ["/_expo/reels.js"]]];
const kinds = { center: ["/_expo/center.js", "/_expo/shared.js"] };
const assets = (await buildStage({ out: mkdtempSync(join(tmpdir(), "stage-")), v: "abc", app: { js: ["/_expo/a.js"], css: ["/_expo/a.css"], pages, kinds } }));
const boot = (over: Partial<Boot> = {}): Boot => ({ sha: "abc", viewer: null, unknown: false, front: {}, data: {}, ...over }) as Boot;
const reel = (o: Partial<ReelPage> = {}): string => reelPage({ feed: demoFeed("for", 0, undefined, true), who: "guest", boot: boot(), assets, meta: { title: "寰宇行動大學", url: "https://learn.example/" }, ua: ANDROID, ...o });
const frame = (path: string, o: Partial<FramePage> = {}): string => framePage({ who: "guest", boot: boot(), assets, meta: { title: "如何開一場讀書會", url: `https://learn.example${path}` }, ua: ANDROID, tab: "find", ...o });
/** 網頁裡會執行的程式（資料區塊不算）。 */
const scripts = (html: string): string[] => [...html.matchAll(/<script(?![^>]*application\/json)[^>]*>([\s\S]*?)<\/script>/g)].map((m) => m[1]!);
const all = () => ({ 短影音: reel(), 外框: frame("/find"), 引導頁: guidePage({ meta: { title: "a", url: "https://learn.example/" }, assets }), 升級中: upgradingPage(), 沒網路: offlinePage() });

test("短影音頁：連第一批八支的資料，壓縮後 60 KB 內", () => {
  const kb = gzipSync(reel(), { level: 6 }).length / 1024;
  assert.ok(kb < 60, `${kb.toFixed(1)} KB`);
});
test("安全設定：每一頁的每一段程式都在名單裡，而且沒有放行別的內嵌程式", () => {
  const ok = pageHeaders(assets)["content-security-policy"]!;
  for (const [name, html] of Object.entries(all())) {
    const list = scripts(html);
    assert.ok(list.length > 0, name);
    for (const s of list) assert.ok(ok.includes(`'sha256-${createHash("sha256").update(s).digest("base64")}'`), `${name}：${s.slice(0, 80)}`);
  }
  assert.ok(!/script-src[^;]*unsafe/.test(ok));
  assert.ok(ok.includes("frame-ancestors 'none'") && ok.includes("object-src 'none'"));
});
test("標題、說明、會員名字裡放程式碼：不會多出一段程式", () => {
  const meta = { title: EVIL, description: EVIL, url: `https://learn.example/course/1?x=${EVIL}`, image: `https://a.example/${EVIL}.png` };
  const b = boot({ viewer: { id: EVIL, name: EVIL, avatar: null } as Boot["viewer"], data: { [EVIL]: EVIL } });
  assert.equal(scripts(reel({ meta, boot: b, lost: EVIL })).length, scripts(reel()).length);
  assert.equal(scripts(frame("/course/1", { meta, boot: b, title: EVIL, sub: EVIL })).length, scripts(frame("/course/1")).length);
  const data = /id="hg-data">([\s\S]*?)<\/script>/.exec(reel({ boot: b }))![1]!;
  assert.equal(JSON.parse(data).boot.viewer.name, EVIL, "資料要原樣拿得回來");
  assert.ok(!jsonBlock("x", "\u2028\u2029").includes("\u2028"));
});
test("分享預覽：標題、說明、圖片；沒有圖用網站的預覽卡；不收錄的有註明", () => {
  const h = shareTags({ title: "讀書會 & 分享", description: "第一行\n\n第二行", url: "https://learn.example/course/1", image: "https://learn.example/a.jpg" });
  assert.match(h, /<title>讀書會 &amp; 分享<\/title>/);
  assert.match(h, /og:description" content="第一行 第二行"/);
  assert.match(h, /og:image" content="https:\/\/learn\.example\/a\.jpg"/);
  assert.match(shareTags({ title: "a", url: "https://learn.example/x" }), /og:image" content="https:\/\/learn\.example\/share-card\.jpg/);
  assert.match(shareTags({ title: "a", url: "https://learn.example/x", index: false }), /noindex/);
});
test("短影音頁：先抓封面、先連影片那一頭；App 的大檔案晚一點才載入", () => {
  const h = reel();
  assert.match(h, /rel="preload" as="image" fetchpriority="high"/);
  const { hg } = JSON.parse(/id="hg-data">([\s\S]*?)<\/script>/.exec(h)![1]!);
  assert.deepEqual(hg.app, { js: ["/_expo/a.js"], css: ["/_expo/a.css"], page: ["/_expo/reels.js"] });
  assert.ok(!h.includes('src="/_expo/'), "App 的大檔案不可以一開始就載入");
  const yt = demoFeed("for", 0, undefined, true);
  yt.items.unshift(...yt.items.splice(yt.items.findIndex((e) => e.id === "r-y1"), 1));
  assert.match(reel({ feed: yt }), /preconnect" href="https:\/\/www\.youtube-nocookie\.com"/);
  assert.ok(reel({ feed: null }).includes('id="stage"'), "讀不到第一批也要有畫面");
});
test("短影音頁的順序：第一支在程式前面（封面早點開始抓），程式在資料前面（資料很大，不可以等它）", () => {
  const h = reel();
  const [first, js, data] = [h.indexOf('id="stage"'), h.indexOf('<script type="module">'), h.indexOf('id="hg-data"')];
  assert.ok(first > 0 && first < js && js < data, [first, js, data].join("、"));
});
test("蘋果手機：串流的網址直接寫好；其他手機等播放程式", () => {
  const h1 = demoFeed("for", 0, undefined, true);
  h1.items.unshift(...h1.items.splice(h1.items.findIndex((e) => e.id === "r-h1"), 1));
  assert.match(reel({ feed: h1, ua: IPHONE }), /<video [^>]*src="[^"]*\.m3u8"/);
  assert.doesNotMatch(reel({ feed: h1 }), /<video [^>]*src="[^"]*\.m3u8"/);
});
test("其他頁：這一頁的程式檔先叫瀏覽器下載；分頁第一頁放標誌、裡面的頁放返回", () => {
  const find = frame("/find");
  for (const f of ["/_expo/a.js", "/_expo/find.js", "/_expo/shared.js"]) assert.ok(find.includes(`<link rel="preload" as="script" href="${f}">`), f);
  assert.ok(!find.includes("/_expo/course.js") && find.includes('class="lg"') && find.includes("<h1>找課<small>寰宇行動大學 H-Global</small></h1>"));
  const c = frame("/course/1");
  assert.ok(c.includes("/_expo/course.js") && c.includes("data-up") && c.includes('class="pv"') && c.includes("<title>如何開一場讀書會</title>"));
  assert.ok(gzipSync(find).length < 20 * 1024);
});
test("短網址：伺服器已經知道是中心，中心頁的程式也先抓；有自己網址的頁不多抓", () => {
  const files = (html: string) => [...html.matchAll(/<link rel="preload" as="script" href="([^"]+)">/g)].map((m) => m[1]);
  assert.deepEqual(files(frame("/013", { kind: "center" })), ["/_expo/a.js", "/_expo/short.js", "/_expo/center.js", "/_expo/shared.js"]);
  assert.deepEqual(files(frame("/013")), ["/_expo/a.js", "/_expo/short.js"]);
  assert.deepEqual(files(frame("/course/1", { kind: "center" })), ["/_expo/a.js", "/_expo/course.js"]);
});
test("骨架：照網址猜", () => {
  assert.deepEqual(["/find", "/course/1", "/course/1/comments", "/series/3", "/center/013", "/chat/7", "/me/orders"].map((p) => skeletonOf(p, p === "/find" ? "find" : null)), ["find", "play", "list", "cards", "cards", "none", "list"]);
});
test("內建瀏覽器：LINE、Facebook、Instagram 先看引導頁；登入回來、機器人、一般瀏覽器不看", () => {
  const line = `${IPHONE} Safari Line/14.1.0`;
  const fb = `${ANDROID} [FB_IAB/FB4A;FBAV/450.0;]`;
  assert.ok(wantsGuide("/course/1", line, null) && wantsGuide("/", fb, null));
  assert.ok(wantsGuide("/", "Mozilla/5.0 (iPhone) Instagram 300.0", null));
  for (const p of ["/auth/callback", "/session/start", "/api/v3/boot"]) assert.ok(!wantsGuide(p, line, null), p);
  for (const ua of [ANDROID, IPHONE, "facebookexternalhit/1.1", "Twitterbot/1.0", "LINE-Parts/1.0", ""]) assert.ok(!wantsGuide("/course/1", ua, null), ua);
});
test("引導頁：保留分享預覽，不載入 App；每次都重新問", () => {
  const h = guidePage({ meta: { title: "課程甲", url: "https://learn.example/course/1", image: "https://learn.example/a.jpg" }, assets });
  assert.ok(h.includes("<title>課程甲</title>") && h.includes("/a.jpg") && !h.includes("/_expo/") && !h.includes("hg-data"));
  assert.equal(pageHeaders(assets, "guide")["cache-control"], "no-store");
  assert.match(pageHeaders(assets)["cache-control"]!, /private/);
});
test("停機頁和沒網路頁：說人話、有按鈕、會自己再試", () => {
  assert.ok(upgradingPage().includes(UPGRADING_TITLE) && upgradingPage().includes(UPGRADING_HINT));
  assert.ok(offlinePage().includes(OFFLINE_MSG));
  for (const h of [upgradingPage(), offlinePage()]) {
    assert.ok(h.includes("再試一次") && h.includes("noindex") && !/503|error|Error/.test(h.replace(/<(script|style)>[\s\S]*<\/\1>/g, "")));
    assert.ok(!/(src|href)="/.test(h), "整頁都在網頁裡，不靠任何檔案");
  }
});
test("停機頁自己再試：還在停機、問不到就繼續等，不會一直重新載入；開放了才換", async () => {
  let answer = () => Response.json({ sha: "a", closed: true });
  let loads = 0;
  let tick = (): void => undefined;
  const run = new Function("document", "navigator", "location", "addEventListener", "setInterval", "fetch", scripts(upgradingPage()).at(-1)!);
  run({ hidden: false, querySelector: () => ({}), addEventListener() {} }, { onLine: true }, { reload: () => loads++ }, () => undefined, (f: () => void) => (tick = f), async () => answer());
  const after = async () => (tick(), await new Promise((ok) => setTimeout(ok, 5)), loads);
  assert.equal(await after(), 0, "還在停機");
  answer = () => new Response("", { status: 503 });
  assert.equal(await after(), 0, "問不到");
  answer = () => Response.json({ sha: "b", closed: false });
  assert.equal(await after(), 1, "開放了");
});
test("登入狀態：有憑證但還不知道是誰，不可以當成訪客", () => {
  assert.deepEqual([whoOf(boot()), whoOf(boot({ unknown: true })), whoOf(boot({ viewer: { id: "a" } as Boot["viewer"] }))], ["guest", "unknown", "member"]);
});
test("手機最上面那一條：每一種頁面都有寫顏色，顏色和主選單一樣", () => {
  for (const [name, html] of Object.entries(all())) {
    const list = [...html.matchAll(/<meta name="theme-color"[^>]*content="([^"]+)"/g)].map((x) => x[1]);
    assert.equal(list.length, name === "引導頁" ? 2 : 1, name);
    assert.equal(list.at(-1), stripOf("classic").light, name);
    if (name !== "引導頁") assert.ok(html.includes("--strip:") && html.indexOf("theme-color") < html.indexOf("<script"), `${name}：小程式要先看得到那個標籤`);
  }
  const xmas = frame("/find", { fest: { ...NO_FEST, skin: "xmas" } });
  assert.ok(xmas.includes(`<meta name="theme-color" content="${stripOf("xmas").light}">`));
});
