import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { centerShareName, SITE_CARD, withShareMeta } from "../src/og.ts";
import { createWorker } from "../src/worker.ts";
import { createTestDb } from "./sqlite-d1.ts";

const html = '<!doctype html><html><head><title>寰宇行動大學</title></head><body><noscript> You need to enable JavaScript to run this app. </noscript><div id="root"></div></body></html>';
const files = { "/index.html": { type: "text/html; charset=utf-8", data: btoa(unescape(encodeURIComponent(html))) } };

test("網站預覽圖：滿版橫圖（不是圓角透明的 App 圖示），圖檔存在，網頁預設標籤也用同一張", () => {
  const file = new URL(`../../mobile/public${SITE_CARD.split("?")[0]}`, import.meta.url);
  assert.ok(existsSync(file));
  const b = readFileSync(file);
  assert.deepEqual([b[0], b[1]], [0xff, 0xd8], "JPEG 沒有透明，LINE 四角才不會露白");
  assert.ok(b.length < 300_000);
  assert.ok(readFileSync(new URL("../scripts/embed-static.mjs", import.meta.url), "utf8").includes(`content="https://learn.hglobal1985.com${SITE_CARD}"`));
});

test("分享預覽：短網址標題＝名稱 | 寰宇行動大學，說明＝隨機學習金句；其他網址不變", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('us', 'series', '美國洛杉磯中心')").run();
  await db.prepare("DELETE FROM quotes").run();
  await db.prepare("INSERT INTO quotes (id, body, created_by) VALUES ('q1', '心若向陽，無畏悲傷 & \"成長\"', 'x')").run();
  const w = createWorker(files);
  const get = async (path: string) => (await w.fetch(new Request(`https://learn.test${path}`), env)).text();

  const page = await get("/us");
  assert.match(page, /<title>美國洛杉磯中心 \| 寰宇行動大學 🎓<\/title>/);
  assert.match(page, /property="og:title" content="美國洛杉磯中心 \| 寰宇行動大學 🎓"/);
  assert.match(page, /property="og:description" content="心若向陽，無畏悲傷 &amp; &quot;成長&quot;"/);
  assert.match(page, /property="og:image" content="https:\/\/learn\.test\/share-card\.jpg\?v=1"/);
  assert.match(page, /property="og:url" content="https:\/\/learn\.test\/us"/);
  // 不存在的縮寫、一般頁面：預設預覽卡「寰宇行動大學 🎓」＋隨機金句（杜杜龍 2026-12-08 全站統一）
  for (const pth of ["/nope", "/courses", "/"]) {
    const pg = await get(pth);
    assert.match(pg, /property="og:title" content="寰宇行動大學 🎓"/);
    assert.match(pg, /property="og:description" content="心若向陽，無畏悲傷 &amp; &quot;成長&quot;"/);
  }
  // 沒有任何金句時，說明退回網站名稱
  await db.prepare("DELETE FROM quotes").run();
  assert.match(await get("/us"), /property="og:description" content="寰宇行動大學"/);
  assert.equal(withShareMeta("<head></head>", { title: "a", description: "b", url: "u", image: "i" }).includes('content="b"'), true);
});

test("中心分享標題：只去掉數字代碼，不自動加「中心」（杜杜龍 2026-11-17）", async () => {
  assert.equal(centerShareName("南京中心 062"), "南京中心");
  assert.equal(centerShareName("美國洛杉磯中心"), "美國洛杉磯中心");
  assert.equal(centerShareName("嘉義生活美學館 166"), "嘉義生活美學館");
  assert.equal(centerShareName("安麗公司"), "安麗公司");
  assert.equal(centerShareName("南京 062"), "南京");
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('nj', 'center', '南京 062')").run();
  const page = await (await createWorker(files).fetch(new Request("https://learn.test/nj"), env)).text();
  assert.match(page, /property="og:title" content="南京 \| 寰宇行動大學 🎓"/);
});

test("分享預覽：沒設短網址的中心／分類／系列、已上架課程與章節都帶出標題；未上架不洩漏；特殊字元跳脫", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("DELETE FROM quotes").run();
  await db.prepare("INSERT INTO center_names (center_key, center_label, display_name) VALUES (?, ?, ?)").bind("員林 153", "員林 153", "員林分校").run();
  await db.prepare("INSERT INTO courses (id, title, status) VALUES ('pub1', '公開課 <b>', 'published'), ('dr1', '草稿課', 'draft')").run();
  await db.prepare("INSERT INTO courses (id, title, status, host_unit, host_center_key) VALUES ('pub2', '員林的課', 'published', '員林 153', '員林 153')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title) VALUES ('l1', 'pub1', 1, '第一堂'), ('l2', 'dr1', 1, '草稿章節')").run();
  const w = createWorker(files);
  const get = async (path: string) => (await w.fetch(new Request(`https://learn.test${path}`), env)).text();
  const title = (page: string) => /property="og:title" content="([^"]*)"/.exec(page)?.[1];

  assert.equal(title(await get("/courses?center=%E5%BD%B0%E5%8C%96%20151")), "彰化 | 寰宇行動大學 🎓", "沒有短網址的中心（彰化 151）");
  assert.equal(title(await get("/courses?center=%E5%93%A1%E6%9E%97%20153")), "員林分校 | 寰宇行動大學 🎓", "有自訂名稱的中心");
  assert.equal(title(await get("/courses?category=%E6%96%B0%E4%BA%BA")), "新人 | 寰宇行動大學 🎓", "分類");
  assert.equal(title(await get("/courses?center=%E5%BD%B0%E5%8C%96%20151&category=%E6%96%B0%E4%BA%BA")), "彰化・新人 | 寰宇行動大學 🎓", "中心＋分類");
  assert.equal(title(await get("/series/%E7%BF%A1%E7%BF%A0%E9%81%94%E6%A8%99%E7%8F%AD")), "翡翠達標班 | 寰宇行動大學 🎓", "系列");
  assert.equal(title(await get("/course/pub1")), "公開課 &lt;b&gt; | 寰宇行動大學 🎓", "單堂課程＝課程名稱（杜杜龍 2026-11-26 一律格式）");
  assert.equal(title(await get("/course/pub2")), "員林的課 | 寰宇行動大學 🎓", "中心主辦的課程也是課程名稱");
  assert.equal(title(await get("/learn/pub1/l1")), "公開課 &lt;b&gt; | 寰宇行動大學 🎓", "章節也用課程名稱");
  assert.equal(title(await get("/course/dr1")), "寰宇行動大學 🎓", "未上架課程不洩漏名稱（用預設預覽卡）");
  assert.equal(title(await get("/learn/dr1/l2")), "寰宇行動大學 🎓", "未上架章節不洩漏");
  assert.equal(title(await get("/course/nope")), "寰宇行動大學 🎓");
  assert.equal(title(await get("/courses")), "寰宇行動大學 🎓", "沒有參數的 /courses 用預設預覽卡");
});

test("中心分享預覽：標題＝中心名稱 | 寰宇行動大學 🎓；中心卡第二行＝地址（沒填地址才用金句）；短網址與 /courses?center= 一致", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("DELETE FROM quotes").run();
  await db.prepare("INSERT INTO quotes (id, body, created_by) VALUES ('q1', '每天進步一點點', 'x')").run();
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('ch', 'center', '彰化 151')").run();
  const w = createWorker(files);
  const meta = async (path: string) => {
    const page = await (await w.fetch(new Request(`https://learn.test${path}`), env)).text();
    return { title: /property="og:title" content="([^"]*)"/.exec(page)?.[1], desc: /property="og:description" content="([^"]*)"/.exec(page)?.[1] };
  };
  const q = "/courses?center=%E5%BD%B0%E5%8C%96%20151";
  assert.deepEqual(await meta("/ch"), { title: "彰化 | 寰宇行動大學 🎓", desc: "每天進步一點點" }, "中心還沒填地址：退回金句");
  await db.prepare("INSERT INTO center_info (center_key, center_label, address) VALUES ('彰化 151', '彰化 151', '彰化市中山路 1 號')").run();
  const want = { title: "彰化 | 寰宇行動大學 🎓", desc: "📍 彰化市中山路 1 號" }; // 中心卡第二行固定是地址（杜杜龍 2026-11-26）
  assert.deepEqual(await meta("/ch"), want, "短網址");
  assert.deepEqual(await meta(q), want, "沒設短網址的網址");
  assert.deepEqual(await meta(`${q}&category=%E6%96%B0%E4%BA%BA`), { title: "彰化・新人 | 寰宇行動大學 🎓", desc: want.desc }, "中心＋分類");
  await db.prepare("DELETE FROM quotes").run();
  assert.equal((await meta("/ch")).desc, "📍 彰化市中山路 1 號", "有地址：不受金句影響，固定顯示地址");
});

test("分享預覽：縮寫照設定的大小寫顯示（og:url）、輸入不分大小寫；總部課程 /hq/…", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('NJ', 'center', '南京 062')").run();
  await db.prepare("INSERT INTO courses (id, title, status, host_center_key, url_name) VALUES ('a1', '中心課', 'published', '南京 062', 'wang-xiaoming-001'), ('h1', '總部課', 'published', NULL, 'wang-likai-001')").run();
  const w = createWorker(files);
  const meta = async (path: string) => {
    const page = await (await w.fetch(new Request(`https://learn.test${path}`), env)).text();
    return { title: /property="og:title" content="([^"]*)"/.exec(page)?.[1], url: /property="og:url" content="([^"]*)"/.exec(page)?.[1] };
  };
  assert.deepEqual(await meta("/nj"), { title: "南京 | 寰宇行動大學 🎓", url: "https://learn.test/NJ" }, "短網址：輸入小寫，顯示設定的大小寫");
  assert.deepEqual(await meta("/NJ/Wang-Xiaoming-001"), { title: "中心課 | 寰宇行動大學 🎓", url: "https://learn.test/NJ/wang-xiaoming-001" }, "中心課程網址");
  assert.deepEqual(await meta("/HQ/wang-likai-001"), { title: "總部課 | 寰宇行動大學 🎓", url: "https://learn.test/hq/wang-likai-001" }, "總部課程網址");
});

test("分享預設值：改標題格式、地址圖示、開關後，預覽卡片跟著變；單堂課程的卡片與主辦中心一致；分享文字範本帶入主講人與課程名稱", async () => {
  const { handleApi } = await import("../src/api.ts");
  const { shareMessage, DEFAULT_SHARE_SETTINGS, shareTypeLead, shareKindOfName, lessonShareMedia, lockerShareMedia } = await import("../src/contract.ts");
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  const admin = (await call("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token as string;
  const student = (await call("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token as string;
  await db.prepare("DELETE FROM quotes").run();
  await db.prepare("INSERT INTO quotes (id, body, created_by) VALUES ('q1', '每天進步一點點', 'x')").run();
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('ch', 'center', '彰化 151')").run();
  await db.prepare("INSERT INTO center_info (center_key, center_label, address) VALUES ('彰化 151', '彰化 151', '彰化市中山路 1 號')").run();
  await db.prepare("INSERT INTO courses (id, title, status, host_unit, host_center_key) VALUES ('c1', '彰化的課', 'published', '彰化 151', '彰化 151')").run();
  const w = createWorker(files);
  const meta = async (path: string) => {
    const page = await (await w.fetch(new Request(`https://learn.test${path}`), env)).text();
    return { title: /property="og:title" content="([^"]*)"/.exec(page)?.[1], desc: /property="og:description" content="([^"]*)"/.exec(page)?.[1] };
  };
  const base = { title: "彰化 | 寰宇行動大學 🎓", desc: "📍 彰化市中山路 1 號" };
  assert.deepEqual(await meta("/ch"), base, "預設");
  assert.deepEqual(await meta("/course/c1"), { title: "彰化的課 | 寰宇行動大學 🎓", desc: "每天進步一點點" }, "單堂課程＝課程名稱");

  assert.equal((await call("PUT", "/admin/ui-config", student, { share: { siteName: "X" } })).status, 403, "只有超級管理員能改");
  const put = await call("PUT", "/admin/ui-config", admin, { share: { siteName: "寰宇大學", titleSeparator: "｜", addressIcon: "🏠", showQuote: false } });
  assert.equal(put.status, 200);
  assert.deepEqual(await meta("/ch"), { title: "彰化｜寰宇大學 🎓", desc: "🏠 彰化市中山路 1 號" }, "改了格式：中心卡第二行是地址");
  assert.deepEqual(await meta("/course/c1"), { title: "彰化的課｜寰宇大學 🎓", desc: "寰宇大學" });
  await call("PUT", "/admin/ui-config", admin, { share: { showAddress: false } });
  assert.equal((await meta("/ch")).desc, "寰宇大學", "地址與金句都關閉＝備用文字（站名）");
  await call("PUT", "/admin/ui-config", admin, { share: { siteName: "", titleSeparator: "   " } });
  assert.equal((await meta("/ch")).title, "彰化 | 寰宇行動大學 🎓", "站名、分隔符號清成空白＝退回預設，不會存成空的");

  const S = DEFAULT_SHARE_SETTINGS;
  assert.equal(shareMessage(S, "https://u/x"), "寰宇行動大學\n\n按此開啟 👉\nhttps://u/x");
  assert.equal(shareMessage(S, "https://u/y", ["翡翠班"]), "翡翠班\n\n按此開啟 👉\nhttps://u/y");
  // 類型開頭（杜杜龍 2026-12-21）
  const T = "黃品歷-醫學營養系高材生-為何小五就愛賺錢？竟為行善公益（台南羽捷&建全兒子）";
  assert.equal(shareMessage(S, "https://learn.hglobal1985.com/TW9475831/2026-xf4?v=3", [T], { kind: "video", seconds: 250 }), `短片4分鐘 🎞️ ${T}\n\n按此開啟 👉\nhttps://learn.hglobal1985.com/TW9475831/2026-xf4?v=3`);
  assert.equal(shareTypeLead(S, { kind: "video", seconds: 15 * 60 + 59 }), "短片15分鐘 🎞️ ", "15 分多鐘（不算秒）仍是短片");
  assert.equal(shareTypeLead(S, { kind: "video", seconds: 16 * 60 }), "影片16分鐘 🎬 ");
  assert.equal(shareTypeLead(S, { kind: "video", seconds: 3600 + 5 * 60 + 30 }), "影片1小時5分 🎬 ");
  assert.equal(shareTypeLead(S, { kind: "video", seconds: 7200 }), "影片2小時 🎬 ");
  assert.equal(shareTypeLead(S, { kind: "video", seconds: 20 }), "短片1分鐘 🎞️ ");
  assert.equal(shareTypeLead(S, { kind: "audio", seconds: 1800 }), "音檔30分鐘 🎧 ");
  assert.equal(shareTypeLead(S, { kind: "slides", pages: 12 }), "簡報12頁 📊 ");
  assert.equal(shareTypeLead(S, { kind: "slides" }), "簡報 📊 ");
  assert.equal(shareTypeLead(S, { kind: "article" }), "文章 📝 ");
  assert.equal(shareTypeLead({ ...S, typeLead: false }, { kind: "article" }), "");
  assert.equal(shareKindOfName("https://docs.google.com/presentation/d/abc/edit", true), "slides");
  assert.equal(shareKindOfName("https://www.canva.com/design/xyz/view", true), "slides");
  assert.equal(shareKindOfName("https://example.com", true), "link");
  assert.equal(shareKindOfName("筆記.txt"), "article");
  assert.equal(shareKindOfName("報告.pptx"), "slides");
  assert.equal(shareKindOfName("合約.pdf"), "file");
  assert.equal(lessonShareMedia({ kind: "video", minutes: 3, start: 60, end: 60 + 42 * 60 })?.kind, "video");
  assert.equal(lessonShareMedia({ kind: "video", minutes: 0, linkType: "canva" })?.kind, "slides");
  assert.deepEqual(lockerShareMedia({ kind: "file", name: "簡報.pptx", pages: 8, ftype: "slide" }), { kind: "slides", seconds: null, pages: 8 });
});

test("中心分享預覽圖＝中心封面照片（封面輪播第一張）；短網址與 /courses?center= 一致；沒有封面照片才用網站圖示（杜杜龍 2026-12-09）", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('061', 'center', '自強中心 061')").run();
  const w = createWorker(files);
  const img = async (path: string) => /property="og:image" content="([^"]*)"/.exec(await (await w.fetch(new Request(`https://learn.test${path}`), env)).text())?.[1];
  assert.equal(await img("/061"), "https://learn.test/share-card.jpg?v=1", "還沒有封面照片");
  await db.prepare("INSERT INTO cover_media (id, owner_kind, owner_key, center_key, scope, kind, r2_key, position) VALUES ('m2', 'center', '自強中心 061', '自強中心 061', 'cover', 'image', 'album/b/22222222.jpg', 2), ('m1', 'center', '自強中心 061', '自強中心 061', 'cover', 'image', 'album/a/11111111.jpg', 1)").run();
  const want = "https://learn.test/api/v2/media/pub?k=album%2Fa%2F11111111.jpg&amp;v=11111111&amp;og=1";
  assert.equal(await img("/061"), want, "短網址");
  assert.equal(await img("/courses?center=%E8%87%AA%E5%BC%B7%E4%B8%AD%E5%BF%83%20061"), want, "中心網址");
});

test("教材分享網址（課程網址?編號）：標題＝課程 – 教材 – 上台者獎銜，圖＝教材自己的封面（杜杜龍 2026-12-19）", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  await db.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('15-Percent', 'series', '銅章會議')").run();
  await db.prepare("INSERT INTO courses (id, title, status, series, mat_url, cover_key) VALUES ('cc1', '銅章會議2026年12月', 'published', '銅章會議', '202612', 'cover/cc1/a.jpg')").run();
  const rank = (await db.prepare("SELECT code, name FROM ranks ORDER BY sort_order DESC LIMIT 1").first<{ code: string; name: string }>())!;
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, sharer, sharer_rank, media_type, media_ref, frame_key) VALUES ('la', 'cc1', 1, '第一段', '甲', '', 'youtube', 'abc', NULL), ('lb', 'cc1', 2, '如何分享與結單', '盧映臻', ?, 'youtube', 'abc', 'lesson/frame/lb.jpg')").bind(rank.code).run();
  await db.prepare("INSERT INTO lesson_share_nos (course_id, lesson_id, no) VALUES ('cc1', 'la', 1), ('cc1', 'lb', 3)").run();
  const w = createWorker(files);
  const get = async (path: string) => (await w.fetch(new Request(`https://learn.test${path}`), env)).text();
  const pg = await get("/15-Percent/202612?3");
  assert.ok(pg.includes(`property="og:title" content="銅章會議2026年12月 – 如何分享與結單 – 盧映臻${rank.name}"`));
  assert.match(pg, /property="og:image" content="https:\/\/learn\.test\/api\/v2\/media\/pub\?k=lesson%2Fframe%2Flb\.jpg&amp;v=0&amp;og=1"/);
  assert.match(pg, /property="og:url" content="https:\/\/learn\.test\/15-Percent\/202612\?3"/);
  // 沒有固定縮圖的 YouTube 教材：用 YouTube 縮圖；帶其他參數（邀請碼、模式）也認得
  const p1 = await get("/15-Percent/202612?1&m=XL");
  assert.match(p1, /property="og:title" content="銅章會議2026年12月 – 第一段 – 甲"/);
  assert.match(p1, /property="og:image" content="https:\/\/i\.ytimg\.com\/vi\/abc\/hqdefault\.jpg"/);
  // 沒帶編號、編號不存在：照課程的預覽卡
  for (const u of ["/15-Percent/202612", "/15-Percent/202612?9"]) {
    const c = await get(u);
    assert.match(c, /property="og:title" content="銅章會議2026年12月 \| 寰宇行動大學 🎓"/);
    assert.match(c, /k=cover%2Fcc1%2Fa\.jpg/);
  }
  // /course/課程?lesson=教材 也一樣
  assert.match(await get("/course/cc1?lesson=lb"), /property="og:title" content="銅章會議2026年12月 – 如何分享與結單 – 盧映臻/);
});
