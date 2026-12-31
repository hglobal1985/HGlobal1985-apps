/** 課程頁、播放、學習時數：每一種身分看到什麼、時數怎麼算、數字怎麼加。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CoursePage, type PlayInfo, type WatchBack, type WatchSend, firstCells, twDay } from "../src/shared.ts";
import { ticketOf } from "../src/domains/play/info.ts";
import { courseRows } from "../dev/seed.ts";
import { type World, world } from "./world.ts";

const secret = { env: { MEDIA_URL_SECRET: "test-key" } };
const page = async (w: World, who: string, id = "c-night") => (await w.as(who).get<CoursePage>(`/courses/${id}`)).body;
const play = async (w: World, who: string, id: string, q = "") => w.as(who).get<PlayInfo>(`/lessons/${id}/play${q}`);
/** 回報：ago＝幾秒前拿到播放資料。 */
async function send(w: World, who: string, lesson: string, n: number, ago: number, more: Partial<WatchSend> = {}) {
  const l = (await play(w, who, lesson)).body;
  const key = await ticketOf(w.env, who, l.play, Date.now() - ago * 1000);
  const r = await w.as(who).post<{ list: WatchBack[] }>("/watch", { list: [{ lesson, key, cells: firstCells(n), pos: 100, long: 1000, sec: ago, ...more }] });
  await w.drain();
  return r.body.list[0];
}
const later = (w: World, member: string, minutes: number) => w.env.WATCH.raw.exec(`UPDATE watch SET last_at = '${new Date(Date.now() - minutes * 60_000).toISOString()}' WHERE member_id = '${member}'`);
const one = (db: { raw: { prepare(q: string): { get(...v: any[]): any } } }, q: string, ...v: unknown[]) => db.raw.prepare(q).get(...v);
/** 直接改了資料庫以後：記憶體裡的目錄先回舊的、背景換新的，所以先打一次再等它換好。 */
async function fresh(w: World) {
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await w.as("guest").get("/courses/c-good");
  await w.drain();
}

test("課程頁：教材照順序分塊、寫誰上台、數字和我的進度；先準備好該播的那一筆", async () => {
  const w = await world(secret);
  w.env.DB.raw.exec("INSERT INTO counts (kind, target_id, likes, guest_likes, comments, views) VALUES ('course', 'c-night', 0, 0, 2, 9)");
  const p = await page(w, "partner");
  assert.deepEqual([p.card.title, p.card.gate.open, p.views, p.comments, p.follow.on], ["成功之夜 2026", true, 9, 2, false]);
  const ids = p.lessons.map((l) => l.id);
  assert.deepEqual(ids.slice(0, 1), ["l-n1"]);
  assert.ok(p.blocks.every((b) => b.lessons.every((id) => ids.includes(id))), "區塊裡的教材都在清單裡");
  assert.equal(new Set(p.blocks.flatMap((b) => b.lessons)).size + p.full.length, ids.length, "每一筆教材都找得到位置");
  const first = p.lessons[0]!;
  assert.ok(first.people[0]?.name && p.people.some((x) => x.id === first.people[0]!.id && x.href.startsWith("/")));
  assert.equal(p.now, "l-n1");
  await send(w, "partner", "l-n2", 40, 3600);
  const again = await page(w, "partner");
  assert.equal(again.now, "l-n2", "看到一半的那一筆排前面");
  assert.deepEqual(again.lessons.find((l) => l.id === "l-n2")!.my, { pct: 40, pos: 100, done: false });
  assert.deepEqual([p.can.edit, (await page(w, "super")).can.edit], [false, true]);
});

test("課程頁：每一塊多長（同一支影片重疊的只算一次）、檔案和連結、用課程號碼也打得開", async () => {
  const w = await world(secret);
  const p = await page(w, "partner");
  assert.deepEqual(p.blocks.map((b) => [b.title, b.seconds]), [["十二月", 1860 + 1440], ["十一月", 900]]);
  assert.deepEqual(p.lessons.find((l) => l.id === "l-n4")!.files, [{ id: "f-l-n4", name: "十一月講義.pdf", kind: "file", type: "pdf", size: 120_000 }], "上傳的檔案不直接給網址");
  assert.equal(p.dates, false, "教材列預設不寫日期");
  w.env.DB.raw.exec("INSERT INTO attachments (id, lesson_id, main, pos, name, kind, type, url, size, by_id, created_at) VALUES ('f-link', 'l-n1', 1, 0, '報名表', 'link', 'web', 'https://example.com/form', 0, 'super', '2026-12-01T00:00:00Z')");
  w.env.DB.raw.exec("UPDATE lessons SET media_id = (SELECT media_id FROM lessons WHERE id = 'l-n1'), start_sec = 1000, end_sec = 1900 WHERE id = 'l-n2'");
  await fresh(w);
  const again = await page(w, "partner", "1");
  assert.equal(again.card.id, "c-night", "課程號碼也認得");
  assert.equal(again.blocks[0]!.seconds, 1900, "1～1860 和 1000～1900 疊在一起，只算 1900 秒");
  assert.equal(again.lessons.find((l) => l.id === "l-n1")!.files[0]!.url, "https://example.com/form");
  assert.ok((await page(w, "guest")).lessons.every((l) => l.files.every((f) => !f.url)), "打不開的人拿不到連結的網址");
});

test("課程頁：看不到的課從連結打開，看得到標題、內容鎖住並寫原因；草稿找不到", async () => {
  const w = await world(secret);
  const g = await page(w, "guest");
  assert.equal(g.card.title, "成功之夜 2026");
  assert.equal(g.card.gate.open, false);
  assert.ok(g.card.gate.text.length > 0);
  assert.ok(g.lessons.every((l) => !l.gate.open) && g.now === null);
  const no = await play(w, "guest", "l-n1");
  assert.equal(no.status, 401);
  w.env.DB.raw.exec("UPDATE courses SET status = 'draft' WHERE id = 'c-night'");
  await fresh(w);
  assert.equal((await w.as("consumer").get("/courses/c-night")).status, 404);
  assert.equal((await w.as("super").get("/courses/c-night")).status, 200, "管理的人還看得到");
  assert.equal((await w.as("partner").get("/courses/nothing")).status, 404);
});

test("名單入口：改得動這門課的人、審核的人才有；不用報名的課只有改得動的人有", async () => {
  const w = await world(secret);
  const can = async (who: string, id = "c-class") => (await page(w, who, id)).can.roster;
  assert.deepEqual([await can("super"), await can("president"), await can("reviewer"), await can("partner"), await can("newbie"), await can("guest")], [true, true, true, false, false, false]);
  assert.deepEqual([await can("super", "c-rank"), await can("reviewer", "c-rank")], [true, false]);
  await w.as("super").put("/admin/review-rules", { kind: "center", target: "u1", member: "newbie", on: true });
  w.env.MEMORY!.versionsAt = 0;
  await can("newbie");
  await w.drain();
  assert.equal(await can("newbie"), true, "指定他審這個中心的報名以後就有");
});

test("直接打開課程頁按返回：回系列頁；系列只有這一門課就去找課（不然系列頁會自動跳回來）", async () => {
  const w = await world(secret);
  const up = async (who: string, id: string) => (await page(w, who, id)).up;
  assert.deepEqual([await up("partner", "c-new"), await up("partner", "c-night"), await up("guest", "c-good")], ["/series/s-new", "/find", "/find"]);
  assert.equal(await up("super", "c-night"), "/series/s-night", "改得動系列的人：系列頁不會自動跳，照樣回系列頁");
});

test("連結區塊帶進來的教材：在這一頁播，下一筆照這一頁的順序；網址用這一頁的編號", async () => {
  const w = await world(secret);
  const p = await page(w, "partner", "c-good");
  const linked = p.blocks.find((b) => b.from)!;
  assert.deepEqual([linked.from!.title, linked.lessons.includes("l-n1")], ["成功之夜 2026", true]);
  const on = (await play(w, "partner", "l-n1", "?on=c-good")).body;
  assert.deepEqual([on.course, on.sub, on.path.startsWith(p.card.path)], ["c-good", "偏鄉愛心活動", true]);
  const own = (await play(w, "partner", "l-n1")).body;
  assert.equal(own.course, "c-night");
  assert.equal((await play(w, "partner", "l-n1", "?on=c-brand")).body.course, "c-night", "那一頁沒有這一筆，就回到它自己的課");
});

test("搬到別門課的教材：舊的分享編號告訴畫面現在在哪裡", async () => {
  const w = await world(secret);
  const no = one(w.env.DB, "SELECT no FROM share_nos WHERE course_id = 'c-night' AND kind = 'l' AND target_id = 'l-n2'").no;
  w.env.DB.raw.exec("UPDATE lessons SET course_id = 'c-new', block_id = NULL WHERE id = 'l-n2'");
  await fresh(w);
  const p = await page(w, "partner");
  assert.match(p.moved[no]!, /^\/.+\?(\d+|lesson=)/);
  assert.equal(Object.keys(p.moved).length, 1, "沒有搬走的不列");
});

test("播放資料：從哪裡播、起訖、接著看、下一筆；有起訖的聲音檔照原始秒數", async () => {
  const w = await world(secret);
  const a = (await play(w, "partner", "l-n1")).body;
  assert.deepEqual([a.source.type, a.start, a.end, a.from, a.every], ["yt", 0, 1860, null, 60]);
  assert.equal(a.next?.id, "l-n2");
  assert.match(a.key, /^\d{13}-[0-9a-f]{24}$/);
  assert.equal((await play(w, "guest", "l-g1")).body.key, "", "訪客不記時數");
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-sound", no: 90, title: "錄音", kind: "list", series: "s-new", url: "sound", lessons: [{ id: "l-snd", title: "有聲書", media: "r2:audio/demo.mp3", seconds: 900, row: { start_sec: 60, end_sec: 600 } }] }));
  await fresh(w);
  const s = (await play(w, "partner", "l-snd")).body;
  assert.ok(s.source.type === "file" && s.source.sound, JSON.stringify(s.source));
  assert.deepEqual([s.start, s.end], [60, 600]);
  await send(w, "partner", "l-snd", 20, 3600, { pos: 200 });
  assert.equal((await play(w, "partner", "l-snd")).body.from, 200, "接著上次的地方");
});

test("學習時數：真的播過才算、同一格不重複、不可能比經過的時間多；看完算進每天和總計", async () => {
  const w = await world(secret);
  const fast = await send(w, "partner", "l-n1", 100, 0);
  assert.ok(fast!.pct > 0 && fast!.pct < 10 && !fast!.done, `剛拿到就說看完了：只收一點點（${fast!.pct}）`);
  later(w, "partner", 60);
  const half = await send(w, "partner", "l-n1", 50, 3600);
  assert.equal(half!.pct, 50);
  const day = () => one(w.env.WATCH, "SELECT seconds, lessons FROM watch_days WHERE member_id = 'partner'");
  assert.equal(day().seconds, 930, "一半＝930 秒");
  later(w, "partner", 60);
  await send(w, "partner", "l-n1", 50, 3600);
  assert.equal(day().seconds, 930, "同一格再看一次不會再加");
  later(w, "partner", 60);
  const end = await send(w, "partner", "l-n1", 96, 3600);
  assert.deepEqual([end!.done, end!.fresh, end!.course], [true, true, false]);
  assert.deepEqual({ ...day() }, { seconds: Math.round(1860 * 0.96), lessons: 1 });
  later(w, "partner", 60);
  assert.equal((await send(w, "partner", "l-n1", 100, 3600))!.fresh, false, "看完只慶祝一次");
  const t = one(w.env.WATCH, "SELECT * FROM learn_totals WHERE member_id = 'partner'");
  assert.deepEqual([t.seconds, t.lessons, t.days, t.streak, t.last_day], [1860, 1, 1, 1, twDay(Date.now())]);
  assert.ok(one(w.env.WATCH, "SELECT started_at FROM course_state WHERE member_id = 'partner' AND course_id = 'c-night'").started_at);
});

test("連續天數：昨天有學就加一、隔了一天重新算；重看也算那天有學習，但不加時數", async () => {
  const w = await world(secret);
  await send(w, "partner", "l-n1", 50, 3600);
  const set = (day: number, streak: number) => w.env.WATCH.raw.exec(`UPDATE learn_totals SET last_day = '${twDay(Date.now() - day * 86_400_000)}', streak = ${streak}, best_streak = ${streak}; DELETE FROM watch_days`);
  const total = () => one(w.env.WATCH, "SELECT seconds, days, streak, best_streak AS best FROM learn_totals");
  set(1, 6);
  later(w, "partner", 60);
  await send(w, "partner", "l-n1", 50, 600);
  assert.deepEqual({ ...total() }, { seconds: 930, days: 2, streak: 7, best: 7 });
  set(2, 7);
  later(w, "partner", 60);
  await send(w, "partner", "l-n1", 50, 600);
  assert.deepEqual({ ...total() }, { seconds: 930, days: 3, streak: 1, best: 7 });
  set(1, 1);
  await send(w, "partner", "l-n1", 50, 5, { sec: 5 });
  assert.equal(total().days, 3, "打開就關掉不算");
});

test("看完整門課、憑據不對、訪客、拿掉再看", async () => {
  const w = await world(secret);
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-two", no: 91, title: "兩堂課", kind: "list", series: "s-new", url: "two", lessons: ["x1", "x2"].map((id) => ({ id, title: id, media: `yt:two${id}`, seconds: 600 })) }));
  await fresh(w);
  assert.equal((await send(w, "partner", "x1", 100, 3600))!.course, false);
  assert.equal((await send(w, "partner", "x2", 100, 3600))!.course, true);
  const p = await page(w, "partner", "c-two");
  assert.deepEqual([p.done, p.lessons.map((l) => l.my?.done)], [2, [true, true]]);
  const bad = await w.as("partner").post("/watch", { list: [{ lesson: "x1", key: await ticketOf(w.env, "partner2", "x", Date.now()), cells: firstCells(100), pos: 1, long: 600, sec: 1 }] });
  assert.deepEqual(bad.body, { list: [] });
  assert.equal((await w.as("guest").post("/watch", { list: [] })).status, 401);
  await w.as("partner").post("/courses/c-two/hide");
  const hidden = () => one(w.env.WATCH, "SELECT hidden FROM course_state WHERE member_id = 'partner' AND course_id = 'c-two'").hidden;
  assert.equal(hidden(), 1);
  later(w, "partner", 60);
  await send(w, "partner", "x1", 100, 600);
  assert.equal(hidden(), 0);
});

test("不知道多長的影片：照前台量到的算，並把長度記下來", async () => {
  const w = await world(secret);
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-long", no: 92, title: "沒寫長度", kind: "list", series: "s-new", url: "long", lessons: [{ id: "x9", title: "沒寫長度", media: "yt:nolength99" }] }));
  w.env.DB.raw.exec("UPDATE media SET seconds = 0 WHERE ref = 'nolength99'; UPDATE lessons SET minutes = 0 WHERE id = 'x9'");
  await fresh(w);
  assert.equal((await send(w, "partner", "x9", 30, 3600, { long: 1000 }))!.pct, 30);
  assert.equal(one(w.env.WATCH, "SELECT seconds FROM watch WHERE lesson_id = 'x9'").seconds, 300);
  assert.equal(one(w.env.DB, "SELECT seconds FROM media WHERE ref = 'nolength99'").seconds, 1000);
});

test("點閱、觀看加一：訪客也算；課程的系列和中心一起加", async () => {
  const w = await world(secret);
  await w.as("guest").post("/courses/c-class/open");
  await w.as("partner").post("/courses/c-class/open");
  await w.as("guest").post("/lessons/l-class1/played");
  await w.drain();
  const n = (kind: string, id: string) => one(w.env.DB, "SELECT views FROM counts WHERE kind = ? AND target_id = ?", kind, id)?.views;
  assert.equal(n("course", "c-class"), 2);
  assert.equal(n("center", "u1"), 2);
  assert.ok(one(w.env.WATCH, "SELECT opened_at FROM course_state WHERE member_id = 'partner' AND course_id = 'c-class'").opened_at);
  assert.equal(n("play", (await page(w, "super", "c-class")).lessons[0]!.play), 1);
});

test("字幕樣式：跟著帳號走；只收認得的格子；沒登入的只記在手機", async () => {
  const w = await world(secret);
  const p = w.as("partner");
  assert.deepEqual(await p.get("/me/cc-style").then((r) => r.body), { style: null });
  await p.put("/me/cc-style", { style: { size: 42, color: "#ffffff", bold: false, more: "x", font: "h".repeat(40) } });
  assert.deepEqual(await p.get("/me/cc-style").then((r) => r.body), { style: { size: 42, color: "#ffffff", bold: false } });
  assert.deepEqual(await w.as("partner2").get("/me/cc-style").then((r) => r.body), { style: null });
  assert.equal((await p.put("/me/cc-style", {})).status, 400);
  assert.equal((await w.as("guest").get("/me/cc-style")).status, 401);
});

test("課程頁：主辦的中心、怎麼去——還沒辦完、不是線上、登入了才給；借別的場地用課程寫的地點", async () => {
  const w = await world(secret);
  const set = async (more: string) => {
    w.env.DB.raw.exec(`UPDATE courses SET ${more} WHERE id = 'c-good'`);
    await fresh(w);
  };
  await set("starts_on = '2099-01-02', ends_on = NULL, online = 0, location = '示範會館三樓'");
  const at = async (who: string) => (await page(w, who, "c-good")).place;
  assert.deepEqual(await at("partner"), { address: "示範會館三樓" });
  assert.equal(await at("guest"), null, "沒登入不給");
  await set("online = 1");
  assert.equal(await at("partner"), null, "線上的不用去");
  await set("online = 0, starts_on = '2020-01-02'");
  assert.equal(await at("partner"), null, "辦過了");
});

/** 一支影片切成兩段，另外一筆標示完整版（同一支、從頭到尾）；第二門課只有完整版。 */
async function twins(w: World) {
  await w.env.DB.batch(courseRows(w.env.DB, {
    id: "c-pair", no: 93, title: "銅章會議", kind: "course", series: "s-new", url: "pair", blocks: [{ id: "bk-p1", title: "上半場" }],
    lessons: [
      { id: "y1", title: "第一段", media: "yt:samefilm001", seconds: 1000, start: 0, end: 500, who: ["p1", "p2"] }, { id: "y2", title: "第二段", media: "yt:samefilm001", seconds: 1000, start: 500, end: 1000 },
      { id: "yf", block: "bk-p1", title: "原本的標題", media: "yt:samefilm001", seconds: 1000, row: { is_full: 1 } },
    ],
  }));
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-only", no: 94, title: "只有完整版", kind: "course", series: "s-new", url: "only", lessons: [{ id: "z1", title: "原本", media: "yt:onlyfull0001", seconds: 600, row: { is_full: 1 } }] }));
  await fresh(w);
}
test("完整版集中到最後一塊、標題寫「區塊名稱 完整版」，沒有區塊就省略；沒有區塊的教材不會自己長出「其他教材」", async () => {
  const w = await world(secret);
  await twins(w);
  const p = await page(w, "partner", "c-pair");
  const full = p.lessons.find((l) => l.id === "yf")!;
  assert.equal(full.title, "上半場 完整版");
  assert.ok(!JSON.stringify(p).includes("其他教材"));
  assert.equal((await page(w, "partner", "c-only")).lessons[0]!.title, "完整版");
});
test("看分段或完整版，進度互相算；同一段影片只算一次學習時間", async () => {
  const w = await world(secret);
  await twins(w);
  await send(w, "partner", "y1", 100, 3600, { long: 500 });
  let p = await page(w, "partner", "c-pair");
  const pct = (id: string) => p.lessons.find((l) => l.id === id)!.my?.pct ?? 0;
  assert.deepEqual([pct("y1"), pct("y2"), pct("yf")], [100, 0, 50], "看完第一段，完整版就是一半");
  const seconds = () => one(w.env.WATCH, "SELECT seconds FROM learn_totals WHERE member_id = 'partner'").seconds as number;
  assert.equal(seconds(), 500);
  later(w, "partner", 60);
  await send(w, "partner", "yf", 100, 3600);
  p = await page(w, "partner", "c-pair");
  assert.deepEqual([pct("y1"), pct("y2"), pct("yf")], [100, 100, 100], "看完完整版，每一段都算看完");
  assert.equal(p.done, 2, "看完幾堂只數分段");
  assert.ok(seconds() <= 1000, `重複看的不多算（${seconds()}）`);
});
test("夫妻照會員中心綁的自動排成一列，還沒註冊的人也一樣", async () => {
  const w = await world(secret);
  await twins(w);
  const card = (id: string) => w.cards.find((c) => c.id === id)!;
  Object.assign(card("partner"), { spouse: "president" });
  Object.assign(card("president"), { spouse: "partner" });
  const who = (await page(w, "partner", "c-pair")).people;
  assert.deepEqual(["p1", "p2"].map((id) => who.find((x) => x.id === id)?.spouse), ["p2", "p1"]);
});
