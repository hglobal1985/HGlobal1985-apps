/** 檔案的封面和文字：同一份只做一次、兩種方法輪流、服務停了不算失敗、每一頁和插圖的字搜尋得到、看不到檔案的人看不到字。 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import type { DocBoard, DocText, SearchDeep } from "../src/shared.ts";
import { camera } from "../src/domains/previews/cover.ts";
import { extFor, readsAs, wayOf } from "../src/domains/previews/kinds.ts";
import { picText } from "../src/domains/previews/pics.ts";
import { decode, splitText } from "../src/domains/previews/read.ts";
import { slideText } from "../src/domains/previews/slides.ts";
import { NoBrowser } from "../src/domains/media/shots.ts";
import { pic, start } from "./locker-world.ts";

const H = (n: number) => String(n).repeat(40);
/** 假的轉檔服務：簡報兩頁，第二頁有一張插圖；檔名（內容）裡有「壞」的打不開；down＝沒有回應。 */
function service() {
  const s = {
    down: false,
    calls: [] as string[],
    fetch: async (url: string, init?: RequestInit): Promise<Response> => {
      const u = new URL(url);
      if (s.down) throw new Error("沒有回應");
      if (u.pathname === "/health") return new Response("ok");
      const body = init?.body ? await new Response(init.body).text() : "";
      s.calls.push(`${u.pathname}.${u.searchParams.get("ext")}`);
      if (body.includes("很大")) return new Response("slow", { status: 504 });
      if (body.includes("壞")) return new Response("bad", { status: 422 });
      if (u.pathname === "/cover") return new Response(pic(3) as BodyInit, { headers: { "x-pages": "2" } });
      const logo = { h: H(9), b64: Buffer.from(pic(9)).toString("base64") };
      return Response.json({ pages: 2, items: [{ n: 1, text: "成功 八步\n列名單", imgs: [logo] }, { n: 2, text: `${body}：邀約的藝術`, imgs: [{ h: H(9) }, { h: H(1), b64: Buffer.from(pic(1)).toString("base64") }] }] });
    },
  };
  return s;
}
/** box＝「雲端花費」的轉檔主機開關；平常預設關著，這裡大部分的測試要先打開。 */
async function world(o: { ai?: (n: number) => string; browser?: boolean; box?: boolean } = {}) {
  const convert = service();
  let asked = 0;
  const w = await start({ env: { CONVERT: convert, ...(o.browser === false ? {} : { BROWSER: {} }), AI: { run: async () => ({ response: (o.ai ?? (() => "鑽石之夜 倒數三天"))(++asked), usage: { prompt_tokens: 100, completion_tokens: 20 } }) } } as never });
  const box = async (on: boolean): Promise<void> => void assert.equal((await w.as("super").put("/admin/settings/spend", { change: { box: on } })).status, 200);
  if (o.box !== false) await box(true);
  const attach = async (lesson: string, name: string, data: string | Uint8Array): Promise<string> => {
    const hash = await w.upload("super", name, data);
    const b = w.one<{ key: string; type: string }>("SELECT key, type FROM blobs WHERE hash = ?", hash)!;
    w.env.DB.raw.prepare("INSERT INTO attachments (id, lesson_id, main, pos, name, kind, type, file_key, hash, size, content_type, by_id, created_at) VALUES (?, ?, 0, 9, ?, 'file', 'ppt', ?, ?, 10, ?, 'x', '2026-12-01T00:00:00.000Z')").run(`f-${name}`, lesson, name, b.key, hash, b.type);
    w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
    w.env.MEMORY!.versionsAt = 0;
    await w.as("super").get("/courses/c-good");
    await w.drain(true);
    return hash;
  };
  /** 十分鐘後的排程，連同它叫醒的工作。 */
  const tick = async (name = "preview.tick") => {
    w.env.DB.raw.exec("UPDATE previews SET tried_at = '2026-01-01T00:00:00.000Z' WHERE tried_at IS NOT NULL");
    await w.app.queue({ messages: [{ id: "", body: { cron: name }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, w.env, w.exec);
    await w.due();
  };
  const at = (hash: string) => w.one<{ cover: number; text: number; pages: number; cover_why: string; text_why: string }>("SELECT cover, text, pages, cover_why, text_why FROM previews WHERE hash = ?", hash)!;
  const thumb = (hash: string) => w.one<{ t: string | null }>("SELECT thumb_key AS t FROM blobs WHERE hash = ?", hash)!.t;
  return { w, convert, attach, tick, at, thumb, box, asked: () => asked };
}

test("哪一種檔案用什麼方法做", () => {
  assert.deepEqual([extFor("blob/up/a.PPTX", ""), extFor("blob/ab/cd", "application/pdf"), extFor("a.zip", ""), extFor("x", "image/jpeg"), extFor("x.bin", "video/mp4")], ["pptx", "pdf", "", "jpg", "mp4"]);
  assert.deepEqual([wayOf("pptx", 1e6, 0), wayOf("pptx", 1e6, 1), wayOf("pptx", 5e7, 0), wayOf("pptx", 5e7, 1), wayOf("pptx", 1e6, 0, false)], ["page", "office", "office", "page", "office"]);
  assert.deepEqual([wayOf("pdf", 1, 0), wayOf("pdf", 1, 0, false), wayOf("ppt", 1, 0), wayOf("key", 1, 0), wayOf("mov", 1, 0), wayOf("png", 1, 0)], ["page", null, "office", "apple", "video", "image"]);
  assert.deepEqual([readsAs("ai"), readsAs("xlsx"), readsAs("csv"), readsAs("key"), readsAs("mp4")], ["pdf", "xlsx", "txt", "", ""]);
});
test("純文字：舊的記事本看得懂；長的照行分頁", () => {
  assert.equal(decode(new Uint8Array([0xa4, 0xa4, 0xa4, 0xe5]).buffer), "中文");
  const pages = splitText(Array.from({ length: 300 }, (_, i) => `第${i}行${"字".repeat(40)}`).join("\r\n"));
  assert.ok(pages.length > 2 && pages.every((p) => p.length <= 5000 && p.startsWith("第")));
  assert.deepEqual([splitText(""), splitText("字".repeat(12_000)).length], [[], 3]);
});
test("AI 說沒有字、一直重複的，當作沒有字", () => {
  assert.deepEqual([picText("無。"), picText("「無」"), picText("謝謝".padEnd(400, "\n謝謝")), picText("倒數三天")], ["", "", "", "倒數三天"]);
});

test("教材的簡報：封面、每一頁的字、插圖的字；同一份再放一次不用重做；搜尋得到", async () => {
  const { w, convert, attach, tick, at, thumb, asked } = await world();
  const urls: string[] = [];
  camera.first = async (_s, url) => (urls.push(url), { pic: pic(5).slice().buffer as ArrayBuffer, pages: 2 });
  const hash = await attach("l-new1", "第八步.pptx", "簡報甲");
  await tick();
  assert.equal(urls.length, 1);
  assert.match(urls[0]!, /\/office\/cover\?k=pptx&u=%2Fapi%2Fv2%2Flocker%2Fraw%3Fk%3Dblob/);
  assert.deepEqual({ ...at(hash) }, { cover: 1, text: 1, pages: 2, cover_why: "", text_why: "" });
  assert.ok(thumb(hash)?.startsWith("blob/t/"));
  assert.deepEqual([convert.calls, asked()], [["/text.pptx"], 2], "封面用雲端瀏覽器，字用轉檔服務，兩張不一樣的圖各讀一次");
  assert.equal((await w.env.MEDIA.list({ prefix: "docimg/" })).objects.length, 0, "讀完就刪");
  const d = (await w.as("partner").get("/docs/lesson/l-new1/f-第八步.pptx")).body as DocText;
  assert.deepEqual([d.state, d.total, d.left, d.pages.map((p) => [p.n, p.text, p.pics])], ["done", 2, 0, [[1, "成功 八步\n列名單", ["鑽石之夜 倒數三天"]], [2, "簡報甲：邀約的藝術", ["鑽石之夜 倒數三天"]]]]);
  const txt = await (await w.as("partner").raw("/api/v3/docs/lesson/l-new1/f-第八步.pptx/text.txt")).text();
  assert.match(txt, /【第 1 頁】\n成功 八步/);
  // 搜尋：字中間有空白也找得到；插圖上的字也算；看不到這堂課的人找不到。
  const deep = async (who: string, q: string) => ((await w.as(who).get(`/search/deep?q=${encodeURIComponent(q)}`)).body as SearchDeep).pages.map((x) => [x.name, x.page]);
  assert.deepEqual(await deep("partner", "成功八步"), [["第八步.pptx", 1]]);
  assert.deepEqual(await deep("partner", "倒數三天"), [["第八步.pptx", 1], ["第八步.pptx", 2]]);
  assert.deepEqual(await deep("partner", "步成功"), []);
  // 同一份檔案放到另一筆教材：什麼都不用重做。
  await attach("l-new2", "又一份.pptx", "簡報甲");
  await tick();
  assert.deepEqual([urls.length, convert.calls.length, asked()], [1, 1, 2]);
});

test("一種方法不行，下次換另一種；兩次都不行就停，後台可以再試一次", async () => {
  const { w, convert, attach, tick, at, thumb } = await world();
  let bad = true;
  camera.first = async () => (bad ? Promise.reject(new Error("畫太久（超過 45 秒）")) : { pic: pic(5).slice().buffer as ArrayBuffer, pages: 1 });
  const [a, b] = [await attach("l-new1", "好的.pptx", "簡報乙"), await attach("l-new1", "壞的.docx", "壞的文件")];
  await tick();
  assert.deepEqual([at(a).cover, at(a).cover_why, at(b).cover, at(b).text], [-1, "畫太久（超過 45 秒）", -1, -1]);
  for (let i = 0; i < 2; i++) await tick();
  assert.deepEqual([at(a).cover, !!thumb(a), at(b).cover, at(b).cover_why, at(b).text], [1, true, -2, "檔案打不開（可能壞掉或有密碼）", -2]);
  await tick();
  assert.equal(convert.calls.filter((x) => x === "/text.docx").length, 2, "失敗兩次不再試");
  const board = (await w.as("super").get("/admin/previews")).body as DocBoard;
  assert.deepEqual([board.cover, board.text, board.bad.map((x) => [x.name, x.what])], [{ done: 1, queued: 0, failed: 1 }, { done: 1, queued: 0, failed: 1 }, [["壞的.docx", ["cover", "text"]]]]);
  assert.equal(((await w.as("partner").get("/docs/lesson/l-new1/f-壞的.docx")).body as DocText).state, "failed");
  bad = false;
  await w.as("super").post("/admin/previews/again", { hash: b });
  await w.due();
  assert.deepEqual([at(b).cover, at(b).text], [1, -1]);
  assert.equal((await w.as("partner").get("/admin/previews")).status, 403);
});

/** 一個小壓縮檔（不壓縮，只有目錄和內容）。 */
function zip(files: Record<string, string>): Uint8Array {
  const u16 = (n: number) => [n & 255, (n >> 8) & 255];
  const u32 = (n: number) => [...u16(n), ...u16(n >>> 16)];
  const [body, dir]: [number[], number[]] = [[], []];
  for (const [name, text] of Object.entries(files)) {
    const [n, d] = [[...Buffer.from(name)], [...Buffer.from(text)]];
    dir.push(0x50, 0x4b, 1, 2, ...Array(16).fill(0), ...u32(d.length), ...u32(d.length), ...u16(n.length), ...Array(12).fill(0), ...u32(body.length), ...n);
    body.push(0x50, 0x4b, 3, 4, ...Array(14).fill(0), ...u32(d.length), ...u32(d.length), ...u16(n.length), 0, 0, ...n, ...d);
  }
  return new Uint8Array([...body, ...dir, 0x50, 0x4b, 5, 6, ...Array(8).fill(0), ...u32(dir.length), ...u32(body.length), 0, 0]);
}
const page = (...p: string[]) => `<p:sld>${p.map((x) => `<a:p><a:pPr/><a:r><a:rPr/><a:t>${x}</a:t></a:r></a:p>`).join("")}</p:sld>`;

test("簡報太大、轉檔服務來不及轉：直接從檔案拿每一頁的字，照播放的順序；不是簡報的照樣算失敗", async () => {
  assert.equal(slideText('<a:p><a:r><a:t>成功</a:t></a:r><a:r><a:t xml:space="preserve"> 八步</a:t></a:r></a:p><a:p/><a:p><a:t>A&amp;B&#x4E00;</a:t><a:br/><a:t>下一行</a:t></a:p>'), "成功 八步\nA&B一\n下一行");
  const { w, attach, tick, at } = await world();
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 2 });
  const rel = (n: number, f: string) => `<Relationship Id="rId${n}" Type="slide" Target="slides/${f}.xml"/>`;
  const big = zip({
    "ppt/presentation.xml": '<p:sldIdLst><p:sldId id="256" r:id="rId7"/><p:sldId id="257" r:id="rId3"/></p:sldIdLst>',
    "ppt/_rels/presentation.xml.rels": `<Relationships>${rel(3, "slide1")}${rel(7, "slide2")}</Relationships>`,
    "ppt/slides/slide1.xml": page("後播的這一頁"),
    "ppt/slides/slide2.xml": page("很大的簡報", "先播的這一頁"),
  });
  const [a, b] = [await attach("l-new1", "大簡報.pptx", big), await attach("l-new1", "大文件.docx", "很大的文件")];
  for (let i = 0; i < 3; i++) await tick();
  assert.deepEqual([at(a).text, at(a).pages, at(b).text, at(b).text_why], [1, 2, -2, "轉太久沒有完成"]);
  assert.deepEqual(w.all<{ text: string }>("SELECT text FROM preview_pages WHERE hash = ? ORDER BY page", a).map((x) => x.text), ["很大的簡報\n先播的這一頁", "後播的這一頁"]);
});

test("雲端瀏覽器、轉檔服務停了：不算檔案失敗，恢復以後自己做好", async () => {
  const { convert, attach, tick, at } = await world();
  camera.first = async () => Promise.reject(new NoBrowser("今天的時數用完了"));
  convert.down = true;
  const [a, b] = [await attach("l-new1", "講義.pdf", "講義"), await attach("l-new1", "舊的.ppt", "舊簡報")];
  for (let i = 0; i < 3; i++) await tick();
  assert.deepEqual([at(a).cover, at(a).text, at(b).cover, at(b).text], [0, 0, 0, 0]);
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 7 });
  convert.down = false;
  await tick();
  assert.deepEqual([at(a).cover, at(a).text, at(b).cover, at(b).text], [1, 1, 1, 1]);
});

test("轉檔主機預設關著：一次都不叫它；做得了的照做；其他的寫清楚在等什麼，打開以後自己補", async () => {
  const { w, convert, attach, tick, at, box } = await world({ box: false });
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 2 });
  const deck = zip({
    "ppt/presentation.xml": '<p:sldIdLst><p:sldId id="256" r:id="rId7"/></p:sldIdLst>',
    "ppt/_rels/presentation.xml.rels": '<Relationships><Relationship Id="rId7" Type="slide" Target="slides/slide1.xml"/></Relationships>',
    "ppt/slides/slide1.xml": page("第一頁的字"),
  });
  const [ppt, pdf, old] = [await attach("l-new1", "簡報.pptx", deck), await attach("l-new1", "講義.pdf", "講義"), await attach("l-new1", "舊的.xls", "舊表格")];
  for (let i = 0; i < 3; i++) await tick();
  assert.deepEqual(convert.calls, [], "關著的時候完全不開轉檔主機");
  assert.deepEqual([at(ppt).cover, at(ppt).text, at(pdf).cover, at(pdf).text, at(old).cover, at(old).text], [1, 1, 1, 0, 0, 0]);
  assert.equal(w.one<{ text: string }>("SELECT text FROM preview_pages WHERE hash = ?", ppt)!.text, "第一頁的字");
  const id = w.one<{ id: string }>("SELECT id FROM attachments WHERE hash = ?", pdf)!.id;
  const seen = async () => ((await w.as("super").get(`/docs/lesson/l-new1/${id}`)).body as DocText).state;
  assert.equal(await seen(), "off");
  const b = (await w.as("super").get("/admin/previews")).body as DocBoard;
  assert.deepEqual([b.held.n, b.held.only], [2, true]);
  assert.match(b.held.why, /轉檔主機」關著.*雲端花費/);
  await box(true);
  assert.equal(await seen(), "queued");
  await tick();
  assert.deepEqual([at(pdf).text, at(old).cover, at(old).text], [1, 1, 1]);
  assert.equal(((await w.as("super").get("/admin/previews")).body as DocBoard).held.n, 0);
});

test("雲端檔案：看得到檔案的人看得到字、找得到；沒有人在用的不做；文字檔自己讀", async () => {
  const { w, convert, tick, at } = await world({ ai: () => "無" });
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 1 });
  const f = await w.add("partner", "計畫.docx", { level: "private" }, "計畫內容");
  const lost = await w.upload("partner", "沒用到.docx", "沒有放進任何地方");
  const note = await w.add("partner", "筆記.md", {}, "今天學到：先聽再說\n第二行");
  await tick();
  assert.deepEqual([at(lost).cover, at(lost).text], [0, 0]);
  const mine = (await w.as("partner").get(`/docs/file/${f.id}`)).body as DocText;
  assert.deepEqual([mine.state, mine.pages.length, mine.pages[1]!.text], ["done", 2, "計畫內容：邀約的藝術"]);
  assert.equal(((await w.as("partner").get(`/docs/file/${note.id}`)).body as DocText).pages[0]!.text, "今天學到：先聽再說\n第二行");
  assert.ok(!convert.calls.some((x) => x.endsWith(".txt") || x.endsWith(".md")), "文字檔不用麻煩轉檔服務");
  assert.equal((await w.as("consumer").get(`/docs/file/${f.id}`)).status, 403);
  const found = (await w.as("partner").get(`/locker/search?q=${encodeURIComponent("邀約的藝術")}&scope=mine`)).body;
  assert.deepEqual(found.files.map((x: { name: string; snippet: string }) => [x.name, x.snippet]), [["計畫.docx", "計畫內容：邀約的藝術"]]);
});

test("AI 額度用完：插圖留到明天，不算失敗；一直讀不出來三次就停", async () => {
  const over = await world();
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 1 });
  over.w.env.DB.raw.exec("INSERT INTO ai_usage (day, neurons) VALUES (strftime('%Y-%m-%d','now'), 9000)");
  await over.attach("l-new1", "甲.pptx", "甲");
  await over.tick();
  assert.equal(over.asked(), 0);
  const d = (await over.w.as("partner").get("/docs/lesson/l-new1/f-甲.pptx")).body as DocText;
  assert.deepEqual([d.state, d.left], ["done", 2], "字先看得到，插圖還在排隊");
  const bad = await world({ ai: () => { throw new Error("這次沒有回答"); } });
  await bad.attach("l-new1", "乙.pptx", "乙");
  for (let i = 0; i < 5; i++) await bad.tick();
  assert.deepEqual(bad.w.all("SELECT state, tries FROM pic_texts").map((r) => ({ ...r })), [{ state: "failed", tries: 3 }, { state: "failed", tries: 3 }]);
  assert.equal((await bad.w.env.MEDIA.list({ prefix: "docimg/" })).objects.length, 0);
});

test("每天整理：漏掉的補進來，永久刪掉的檔案跟著清掉", async () => {
  const { w, attach, tick, at } = await world();
  camera.first = async () => ({ pic: pic(5).slice().buffer as ArrayBuffer, pages: 1 });
  const hash = await attach("l-new1", "丙.pptx", "丙");
  w.env.DB.raw.exec("DELETE FROM previews");
  await tick("preview.sweep");
  assert.equal(at(hash).text, 1);
  w.env.DB.raw.exec("DELETE FROM blobs");
  await tick("preview.sweep");
  assert.deepEqual(["previews", "preview_pages", "preview_pics", "pic_texts"].map((t) => w.one<{ n: number }>(`SELECT COUNT(*) AS n FROM ${t}`)!.n), [0, 0, 0, 0]);
});

test("畫封面的那一頁：公開、不給搜尋引擎、只收本站的檔案網址", async () => {
  const { w } = await world();
  const r = await w.as("guest").raw("/office/cover?k=pdf&u=/api/v2/locker/raw?k=1");
  const html = await r.text();
  assert.deepEqual([r.status, r.headers.get("cache-control"), r.headers.get("x-robots-tag")], [200, "no-store", "noindex"]);
  assert.ok(html.includes('u.startsWith("/api/v2/locker/raw?")') && html.includes("/office/office-6.min.mjs"));
  // 在我們的網址上畫別人的檔案：只准跑這一頁自己的那一段程式。
  const run = r.headers.get("content-security-policy")!.split("; ").find((x) => x.startsWith("script-src "))!;
  const mine = createHash("sha256").update(/<script>([\s\S]*?)<\/script>/.exec(html)![1]!).digest("base64");
  assert.equal(run, `script-src 'self' 'sha256-${mine}'`);
});
