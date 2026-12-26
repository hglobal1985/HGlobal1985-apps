/** 不是 /api 的網址：轉址、預覽卡、第一個畫面、舊的程式檔、停機。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Domain } from "../src/kernel/domain.ts";
import { atUrl } from "../src/shared.ts";
import { SHELL } from "./cards.ts";
import { ORIGIN, world, type WorldOptions } from "./world.ts";

const start = (o: WorldOptions = {}) => world({ files: { "/shell.json": SHELL, "/manifest.webmanifest": { name: "寰宇大學", start_url: "/" } }, ...o });
type W = Awaited<ReturnType<typeof start>>;
const open = async (w: W, path: string, o: { who?: string; headers?: Record<string, string>; method?: string } = {}) => {
  const res = await w.as(o.who ?? "guest").raw(path, { method: o.method ?? "GET", headers: o.headers ?? {} });
  const html = res.status === 200 || res.status === 404 || res.status === 503 ? await res.text() : "";
  const tag = (p: string) => new RegExp(`property="og:${p}" content="([^"]*)"`).exec(html)?.[1];
  const data = /id="hg-data">([\s\S]*?)<\/script>/.exec(html)?.[1];
  return { status: res.status, to: res.headers.get("location"), html, title: tag("title"), about: tag("description"), image: tag("image"), url: tag("url"), h1: /<h1>([^<]*)</.exec(html)?.[1], headers: res.headers, boot: data ? (JSON.parse(data) as { hg: { feed: unknown; who: string }; boot: { data: Record<string, any>; viewer: { id: string } | null } }) : null };
};

test("預覽卡：課程、教材、系列、還沒上架的、沒有這一頁", async () => {
  const w = await start();
  await w.env.DB.prepare("INSERT INTO settings (key, value_json, updated_at) VALUES ('quotes', ?, '')").bind(JSON.stringify({ list: [{ id: "1", text: "今天也要往前一步" }] })).run();
  const night = await open(w, "/night/2026");
  assert.deepEqual([night.status, night.about, night.url], [200, "今天也要往前一步", `${ORIGIN}/night/2026`]);
  assert.match(night.title!, / \| 寰宇行動大學 🎓$/);
  const one = await open(w, "/night/2026?1&openExternalBrowser=1");
  assert.match(one.title!, / – .*林示範白金/);
  assert.equal(one.url, `${ORIGIN}/night/2026?1`);
  assert.match(one.image!, /^https:\/\/(i\.ytimg\.com|learn\.test)\//);
  assert.match((await open(w, "/night")).title!, /^成功之夜 \| /);
  const draft = await open(w, (await open(w, "/course/c-draft")).to ?? "/course/c-draft");
  assert.equal(draft.title, "寰宇行動大學 🎓", "還沒上架的不可以從預覽卡看到名稱");
  const none = await open(w, "/沒有這個");
  assert.deepEqual([none.status, none.title, none.h1], [404, "寰宇行動大學 🎓", "找不到這一頁"]);
  assert.match(none.html, /noindex/);
  assert.match(none.image!, /share-card\.jpg/);
});
test("個人頁：卡片寫名字和獎銜；本人沒有打開就不給搜尋引擎收錄，打開了才給", async () => {
  const site = (indexable: boolean) => start({ id: { "card/page": () => ({ indexable }) } });
  const bot = { headers: { "user-agent": "Mozilla/5.0 (compatible; Googlebot/2.1)" } };
  const w = await site(true);
  const path = `/${w.cards.find((x) => x.id === "partner")!.code}`;
  const seen = await open(w, path, bot);
  assert.match(seen.title!, /^林示範 白金 \| /);
  assert.doesNotMatch(seen.html, /noindex/);
  assert.match((await open(await site(false), path, bot)).html, /noindex/);
  assert.match((await open(await start({ id: { "card/page": () => { throw new Error("沒有回答"); } } }), path, bot)).html, /noindex/, "會員中心沒有回答，先不給");
  assert.match((await open(w, "/speaker003", bot)).html, /noindex/, "還不是會員的人，沒有人能替他打開");
  // 有人物照的，卡片圖就是他
  const x = await start({ id: {} });
  x.env.DB.raw.exec("INSERT INTO person_photos (id, person_id, cover_key, updated_at) VALUES ('pp1', 'p1', 'lesson/p1/a.jpg', '2026-12-01')");
  assert.match((await open(x, path)).image!, /media\/pub\?k=lesson%2Fp1%2Fa\.jpg.*og=1/);
});
test("第一個畫面：這一頁要的資料一起給、標題先寫好、App 的程式檔看得到", async () => {
  const w = await start();
  const x = await open(w, "/night/2026", { who: "partner" });
  assert.equal(x.boot!.boot.viewer!.id, "partner");
  assert.equal(x.boot!.boot.data[atUrl("/night/2026")].id, "c-night");
  assert.equal(x.headers.get("cache-control"), "private, no-cache");
  assert.ok(x.headers.get("content-security-policy")!.includes("sha256-x"));
  assert.match(x.html, /\/_expo\/static\/js\/web\/entry-[a-f0-9]+\.js/, "還開著舊畫面的人靠這一行知道有新版");
  assert.equal((await open(w, "/me/orders")).h1, "報名紀錄");
  assert.equal((await open(w, "/find")).h1, "找課");
  const home = await open(w, "/");
  assert.match(home.html, /\/_expo\/static\/js\/web\/entry-[a-f0-9]+\.js/);
  assert.equal(home.boot!.hg.who, "guest");
});
test("分享的短影音：封面寫在檔頭，還沒收到網頁就開始抓；打開首頁的不知道第一支是誰，不寫", async () => {
  const w = await start();
  const link = (await open(w, "/reel/night/2026/1", { who: "partner" })).headers.get("link");
  assert.match(link ?? "", /^<[^<>"]+>; rel=preload; as=image; fetchpriority=high$/);
  assert.equal((await open(w, "/")).headers.get("link"), null);
});
test("轉址：多出來的斜線、舊網址、換過的會員編號；不可以被帶去別的網站", async () => {
  const w = await start();
  const real = w.roster.byCode;
  w.roster.byCode = async (code) => (code === "TW5555555" ? { members: ["newbie"], code: "US1000009" } : real(code));
  const cases: [string, number, string][] = [
    ["/night/2026/", 308, "/night/2026"],
    ["/find/?q=1", 308, "/find?q=1"],
    ["//evil.example/", 308, "/evil.example"],
    ["/learning?tab=badges", 302, "/me/achievements"],
    ["/orders/ORD-1", 302, "/me/orders"],
    ["/admin/orders/ORD-1", 302, "/me/orders?tab=wait"],
    ["/course/c-night?3", 302, "/night/2026?3"],
    ["/courses?center=" + encodeURIComponent("示範一中心"), 302, "/901"],
    ["/TW5555555/LINE?k=1", 308, "/US1000009/LINE?k=1"],
  ];
  for (const [path, status, to] of cases) {
    const x = await open(w, path);
    assert.deepEqual([path, x.status, x.to], [path, status, to]);
  }
});
test("教材搬到別門課：以前分享的網址帶去它現在的地方，從幾秒看、誰邀請的都還在；沒搬的、沒有這個編號的不動", async () => {
  const w = await start();
  const one = w.one<{ id: string; title: string }>("SELECT l.id, l.title FROM lessons l JOIN share_nos n ON n.target_id = l.id AND n.kind = 'l' AND n.course_id = 'c-night' AND n.no = 1")!;
  w.env.DB.raw.exec(`UPDATE lessons SET course_id = 'c-class', block_id = (SELECT id FROM blocks WHERE course_id = 'c-class' LIMIT 1), pos = 99 WHERE id = '${one.id}'`);
  const x = await open(w, "/night/2026?1&at=30&r=TW1000003");
  assert.deepEqual([x.status, x.to], [302, `/901/9?lesson=${one.id}&at=30&r=TW1000003`], "新的課還沒給它編號，先用教材自己的編號");
  w.env.DB.raw.exec(`INSERT INTO share_nos (course_id, kind, no, target_id) VALUES ('c-class', 'l', 77, '${one.id}')`);
  w.as("super");
  assert.equal((await open(w, "/night/2026?999")).status, 200);
  assert.equal((await open(w, "/night/2026?2")).status, 200);
});
test("會員中心問不到：不可以說沒有這一頁，也不可以說沒登入", async () => {
  const w = await start();
  await w.as("partner").get("/boot?path=/me");
  w.down();
  const x = await open(w, "/TW1000007");
  assert.deepEqual([x.status, x.boot!.boot.data[atUrl("/TW1000007")]], [200, undefined]);
  assert.notEqual(x.h1, "找不到這一頁");
  const y = await open(w, "/night/2026", { who: "partner" });
  assert.notEqual(y.boot!.hg.who, "guest");
});
test("內建瀏覽器：先給很小的那一頁，預覽卡照舊", async () => {
  const w = await start();
  const x = await open(w, "/night/2026", { headers: { "user-agent": "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) Safari Line/14.1.0" } });
  assert.match(x.title!, /寰宇行動大學/);
  assert.ok(!x.boot && x.html.includes("/*guide*/") && !x.html.includes("/_expo/"));
  assert.equal(x.headers.get("cache-control"), "no-store");
});
test("舊的程式檔照樣給；沒有的檔案簡單回 404", async () => {
  const w = await start();
  await w.env.MEDIA.put("static-old/_expo/static/js/web/[_dots_path]-1.js.br", "壓好的");
  const old = await w.as("guest").raw("/_expo/static/js/web/%5B...path%5D-1.js".replace("%5B", "[").replace("%5D", "]"));
  assert.deepEqual([old.status, old.headers.get("content-encoding"), old.headers.get("cache-control")], [200, "br", "public, max-age=31536000, immutable"]);
  for (const p of ["/_expo/static/js/web/none.js", "/wp-login.php", "/.well-known/x", "/robots.txt", "/.env"]) assert.deepEqual([p, (await open(w, p)).status], [p, 404]);
  const m = await w.as("guest").raw(`/manifest.webmanifest?t=${"a".repeat(43)}`);
  assert.equal(((await m.json()) as { start_url: string }).start_url, `/?t=${"a".repeat(43)}`);
  assert.equal(m.headers.get("cache-control"), "no-store");
});
test("停機、出錯：整頁「網站正在升級中」，不寫技術錯誤；只收看的請求", async () => {
  const closed = await start({ env: { CLOSED: "1" } });
  const x = await open(closed, "/night/2026");
  assert.deepEqual([x.status, x.headers.get("retry-after")], [503, "180"]);
  assert.match(x.html, /網站正在升級中/);
  const broken = await start({ files: {} });
  assert.equal((await open(broken, "/find")).status, 503);
  assert.equal((await broken.as("guest").raw("/find", { method: "POST" })).status, 405);
});
test("網頁的後半畫不出來（資料長得和想的不一樣）：照樣把整頁送完，讓畫面自己再問；不可以只送半張", async () => {
  const w = await start();
  const inside = w.app.inside.bind(w.app);
  w.app.inside = async (c, path) => (path.startsWith("/reels/feed") ? { items: [{ id: "r-1" }], cursor: null, tab: "for" } : inside(c, path));
  const x = await open(w, "/");
  assert.deepEqual([x.status, x.html.endsWith("</html>"), x.boot?.boot], [200, true, null]);
});
test("離線程式：手機每次都會問有沒有新的；它有錯時，伺服器可以換成「關掉」的那一支", async () => {
  const ask = async (env: WorldOptions["env"]) => {
    const r = await (await start({ files: { "/shell.json": SHELL, "/sw.js": "平常的", "/sw-off.js": "關掉的" }, env })).as("guest").raw("/sw.js");
    return [r.headers.get("cache-control"), r.headers.get("content-type"), JSON.parse(await r.text())];
  };
  assert.deepEqual(await ask({}), ["no-cache", "text/javascript; charset=utf-8", "平常的"]);
  assert.deepEqual(await ask({ SW_OFF: "1" }), ["no-cache", "text/javascript; charset=utf-8", "關掉的"]);
});
test("各區自己的特別網址、只給本機看的頁", async () => {
  const site: Domain = { name: "x", tables: {}, site: [{ method: "GET", path: "/office/demo", need: "open", run: async () => new Response("封面") }] };
  const w = await start({ more: [site] });
  assert.equal(await (await w.as("guest").raw("/office/demo")).text(), "封面");
  assert.equal((await open(w, "/dev/kit")).status, 404);
});
