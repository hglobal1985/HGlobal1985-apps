/** 雲端檔案：整理、復原、資料夾、回收桶、換內容，和背景補的東西（連結標題、預覽圖、視頻號下載）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { clock } from "../src/domains/locker/catcher.ts";
import { sphTitle } from "../src/domains/locker/grab.ts";
import { sameUrl } from "../src/domains/locker/save.ts";
import type { LockerFile, LockerTidy } from "../src/shared.ts";
import { pic, start } from "./locker-world.ts";

type W = Awaited<ReturnType<typeof start>>;
const undo = async (w: W, who: string, r: { body: { undo: { id: string } | null } }) => assert.equal((await w.as(who).post(`/undo/${r.body.undo!.id}`)).status, 200);
const names = async (w: W, who = "partner") => (await w.as(who).get(`/locker/me`)).body.view.files.map((f: LockerFile) => f.name).sort();

test("一次改好幾個誰看得到、搬資料夾、刪除：都可以復原", async () => {
  const w = await start();
  const me = w.as("partner");
  const [a, b] = [await w.add("partner", "a.pdf", { level: "team" }), await w.add("partner", "b.pdf")];
  const lv = await me.post("/locker/level", { files: [a.id, b.id], level: "private" });
  assert.deepEqual([lv.status, lv.body.n], [200, 2]);
  assert.deepEqual(w.all("SELECT level FROM locker_files ORDER BY name").map((x) => x.level), ["private", "private"]);
  await undo(w, "partner", lv);
  assert.deepEqual(w.all("SELECT level FROM locker_files ORDER BY name").map((x) => x.level), ["team", "public"]);
  assert.equal((await me.post("/locker/level", { files: [a.id], level: "platinum" })).status, 400);

  const dir = (await me.post("/locker/folders", { name: "課程" })).body.folder;
  const mv = await me.post("/locker/move", { files: [a.id, b.id], to: dir.id });
  assert.equal(mv.body.n, 2);
  assert.equal((await me.get("/locker/me")).body.view.folders[0].n, 2);
  // 整個資料夾一起改。
  assert.equal((await me.post("/locker/level", { folders: [dir.id], level: "link" })).body.n, 3);
  await undo(w, "partner", mv);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files WHERE folder_id = ''").n, 2);

  const del = await me.post("/locker/delete", { files: [a.id] });
  assert.deepEqual(await names(w), ["b.pdf"]);
  assert.equal(await w.see("partner", a.id), 404);
  await undo(w, "partner", del);
  assert.deepEqual(await names(w), ["a.pdf", "b.pdf"]);
  // 超過復原的時間，從回收桶拿回來也可以。
  await me.post("/locker/delete", { files: [a.id] });
  assert.equal((await me.get("/locker/bin")).body.items[0].id, a.id);
  assert.equal((await me.post("/locker/restore", { files: [a.id] })).body.n, 1);
  assert.deepEqual(await names(w), ["a.pdf", "b.pdf"]);
  // 滿 30 天才真的刪掉。
  await me.post("/locker/delete", { files: [a.id] });
  await w.cron("locker.clean");
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files").n, 2);
  w.env.DB.raw.prepare("UPDATE locker_files SET deleted_at = '2026-01-01T00:00:00.000Z' WHERE deleted_at IS NOT NULL").run();
  await w.cron("locker.clean");
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files").n, 1);
  // 分享編號不會再發給別的檔案。
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_codes WHERE code = ?", a.code).n, 1);
});

test("改名留著副檔名；換內容時網址、讚、資料夾不變，復原會回到原本的檔案", async () => {
  const w = await start();
  const me = w.as("partner");
  const f = await w.add("partner", "講義.pdf", {}, "第一版");
  await w.as("consumer").post("/like", { kind: "file", id: f.id, on: true });
  const rn = await me.put(`/locker/files/${f.id}`, { name: "新的名字", tags: ["#紐崔萊", "紐崔萊", " 保健 "] });
  assert.equal(rn.body.file.name, "新的名字.pdf");
  assert.deepEqual((await me.get(`/locker/files/${f.id}`)).body.tags, ["紐崔萊", "保健"]);
  const old = w.one("SELECT file_key FROM locker_files").file_key;
  const hash = await w.upload("partner", "第二版.docx", "第二版的內容");
  const rp = await me.post(`/locker/files/${f.id}/replace`, { hash, name: "第二版.docx" });
  const now = rp.body.file as LockerFile;
  assert.deepEqual([now.id, now.code, now.name, now.kind], [f.id, f.code, "新的名字.docx", "word"]);
  assert.equal((await me.get(`/locker/files/${f.id}`)).body.likes, 1);
  assert.equal(await w.env.MEDIA.head(old) !== null, true, "舊的內容還在回收桶期間不可以真的刪");
  await undo(w, "partner", rp);
  const back = w.one("SELECT name, file_key FROM locker_files");
  assert.deepEqual([back.name, back.file_key], ["新的名字.pdf", old]);
  assert.equal((await (await me.raw((await me.get(`/locker/files/${f.id}`)).body.url)).text()), "第一版");
  await undo(w, "partner", rn);
  assert.equal(w.one("SELECT name FROM locker_files").name, "講義.pdf");
});

test("資料夾：同一層不同名、最多六層、不能搬進自己裡面；刪掉時裡面的往上搬、撞名加（2）", async () => {
  const w = await start();
  const me = w.as("partner");
  const mk = (name: string, parent = "") => me.post("/locker/folders", { name, parent });
  const a = (await mk("甲")).body.folder;
  assert.equal((await mk("甲")).status, 409);
  let up = a.id;
  for (let i = 2; i <= 6; i++) up = (await mk(`第${i}層`, up)).body.folder.id;
  assert.equal((await mk("第7層", up)).body.error.code, "too_deep");
  assert.equal((await me.put(`/locker/folders/${a.id}`, { parent: up })).body.error.code, "bad_parent");
  const two = (await mk("乙")).body.folder;
  await mk("第2層", two.id);
  const inside = await w.add("partner", "裡面.pdf", { folder: a.id });
  const del = await me.del(`/locker/folders/${a.id}`);
  assert.equal(del.status, 200);
  assert.equal(w.one("SELECT folder_id FROM locker_files WHERE id = ?", inside.id).folder_id, "");
  // 「甲」裡面的「第2層」搬到最外層；再刪「乙」，它裡面的「第2層」就撞名了。
  await me.del(`/locker/folders/${two.id}`);
  const top = w.all("SELECT name FROM locker_folders WHERE parent_id = '' ORDER BY name").map((x) => x.name);
  assert.deepEqual(top, ["第2層", "第2層（2）"]);
  await undo(w, "partner", del);
  assert.equal(w.one("SELECT folder_id FROM locker_files WHERE id = ?", inside.id).folder_id, a.id);
  // 別人的資料夾不能放東西、不能改。
  assert.equal((await w.put("president", "x.pdf", { folder: a.id })).status, 404);
  assert.equal((await w.as("president").put(`/locker/folders/${a.id}`, { name: "搶走" })).status, 403);
});

test("連結：先用網站名字存、背景抓到標題和預覽圖；臉書、IG 的影片可以在站內看；短網址換成正式的", async () => {
  const w = await start();
  w.o.on((c) => {
    if (c.url.hostname === "www.facebook.com") return new Response('<meta property="og:title" content="活動花絮"><meta property="og:image" content="https://img.test/a.jpg"><meta property="og:url" content="https://www.facebook.com/reel/123456"><meta property="og:type" content="video.other">', { headers: { "content-type": "text/html" } });
    if (c.url.hostname === "img.test") return new Response(pic("封面") as BodyInit, { headers: { "content-type": "image/png" } });
    if (c.url.hostname === "www.youtube.com") return Response.json({ title: "示範影片", author_name: "示範頻道" });
    if (c.url.hostname === "bad.test") return new Response("", { status: 500 });
    return null;
  });
  const me = w.as("partner");
  const fb = (await me.post("/locker/links", { url: "https://www.facebook.com/reel/123456?mibextid=abc" })).body.items[0] as LockerFile;
  assert.equal(fb.kind, "facebook");
  const named = (await me.post("/locker/links", { url: "https://bad.test/page", name: "我自己取的" })).body.items[0] as LockerFile;
  const yt = (await me.post("/locker/links", { url: "https://youtu.be/abcdefghijk?si=xyz" })).body.items[0] as LockerFile;
  await w.drain(true);
  const got = (await me.get(`/locker/files/${fb.id}`)).body;
  assert.equal(got.file.name, "活動花絮");
  assert.equal(got.file.embed, true);
  assert.match(got.embed, /facebook\.com\/plugins\/video/);
  assert.equal(w.one("SELECT name FROM locker_files WHERE id = ?", named.id).name, "我自己取的");
  const v = (await me.get(`/locker/files/${yt.id}`)).body;
  assert.deepEqual([v.file.ref, v.play], ["abcdefghijk", { type: "yt", id: "abcdefghijk" }]);
  // 別人看 YouTube 影片：在站內播，不給原本的網址。
  assert.equal((await w.as("consumer").get(`/locker/files/${yt.id}`)).body.file.link, null);
  // 同一頁帶不同的追蹤碼算同一個。
  const again = await me.post("/locker/links", { url: "https://www.facebook.com/reel/123456?fbclid=zzz" });
  assert.equal(again.body.had[0].id, fb.id);
  assert.equal(sameUrl(new URL("https://www.youtube.com/watch?v=abcdefghijk&t=5")), sameUrl(new URL("https://youtu.be/abcdefghijk")));
  for (const url of ["javascript:alert(1)", "沒有網址", "http://localhost/x", ""]) assert.equal((await me.post("/locker/links", { url })).status, 400, url);
});

const SPH = "https://weixin.qq.com/sph/AbCd1234";
/** 假的繁星捕手。 */
function catcher(w: W, o: { job?: () => Response; file?: () => Response } = {}) {
  const seen: string[] = [];
  w.o.on((c) => {
    if (c.url.hostname !== "download.starry.phd") return null;
    seen.push(c.url.pathname);
    if (c.url.pathname === "/api/info") return Response.json({ title: "技术标题", caption: "《健康新生活》\n今天介绍营养知识。#营养 #健康", channel: "营养作者", published_at: "2026-11-02T03:00:00Z", fields: [{ basic: true, key: "likeCount", label: "赞", value: "1.2万" }, { basic: false, key: "sceneId", label: "场景", value: "9" }] });
    if (c.url.pathname === "/api/jobs") return o.job?.() ?? Response.json({ id: "job1", status: "running" });
    if (c.url.pathname.endsWith("/file")) return o.file?.() ?? new Response("影片的內容", { headers: { "content-type": "video/mp4", "content-length": "15" } });
    return Response.json({ id: "job1", status: "finished" });
  });
  return seen;
}

test("視頻號：先存成連結，下載好在同一個檔案上換成影片；文字轉繁體、標籤一起帶進來", async () => {
  clock.sleep = async () => undefined;
  const w = await start({ env: { CATCHER_API_KEY: "test-key" } });
  catcher(w);
  const me = w.as("partner");
  const f = (await me.post("/locker/links", { url: SPH })).body.items[0] as LockerFile;
  assert.deepEqual([f.kind, f.name, f.grab], ["wechat", "視頻號影片", "doing"]);
  assert.equal((await me.get(`/locker/files/${f.id}/grab`)).body.doing, true);
  await w.as("consumer").post("/like", { kind: "file", id: f.id, on: true });
  await w.drain(true);
  const p = (await me.get(`/locker/files/${f.id}`)).body;
  assert.deepEqual([p.file.id, p.file.code, p.file.kind, p.file.name, p.likes], [f.id, f.code, "video", "健康新生活.mp4", 1]);
  assert.match(p.caption, /今天介紹營養知識/);
  assert.deepEqual(p.tags, ["營養", "健康"]);
  assert.equal(p.file.link, undefined, "已經是影片了，不是連結");
  assert.equal((await me.get(`/locker/files/${f.id}/grab`)).body.doing, false);
  const facts = (await me.get(`/locker/files/${f.id}/facts`)).body;
  assert.deepEqual([facts.origin.author, facts.origin.counts, facts.origin.extra], ["營養作者", [["贊", "1.2萬"]], undefined]);
  assert.equal(w.one("SELECT taken_on FROM locker_files").taken_on, "2026-11-02");
  // 同一個連結再貼一次：說之前存過。
  assert.equal((await me.post("/locker/links", { url: SPH })).body.had[0].id, f.id);
  // 金鑰不會出現在任何給畫面的資料裡。
  assert.doesNotMatch(JSON.stringify([p, facts]), /test-key/);
});

test("視頻號下載不成：維持連結、寫明原因，可以再按一次；聊天裡貼的不下載", async () => {
  clock.sleep = async () => undefined;
  const w = await start({ env: { CATCHER_API_KEY: "test-key" } });
  let bad = true;
  const seen = catcher(w, { file: () => (bad ? new Response("<html>", { headers: { "content-type": "image/jpeg" } }) : new Response("影片", { headers: { "content-type": "video/mp4" } })) });
  const me = w.as("partner");
  const f = (await me.post("/locker/links", { url: SPH })).body.items[0] as LockerFile;
  await w.drain(true);
  const p = (await me.get(`/locker/files/${f.id}`)).body;
  assert.deepEqual([p.file.kind, p.file.grab, p.regrab], ["wechat", "fail", true]);
  assert.match(p.grabNote, /不是影片/);
  // 別人看不到原因、也沒有「重新下載」。
  const other = (await w.as("consumer").get(`/locker/files/${f.id}`)).body;
  assert.deepEqual([other.grabNote, other.regrab], [undefined, undefined]);
  assert.equal((await w.as("consumer").post(`/locker/files/${f.id}/grab`)).status, 403);
  bad = false;
  assert.equal((await me.post(`/locker/files/${f.id}/grab`)).status, 200);
  await w.drain(true);
  assert.equal(w.one("SELECT kind FROM locker_files").kind, "video");
  const n = seen.length;
  const chat = await me.post("/locker/links", { url: "https://weixin.qq.com/sph/ZzZz9999", chat: true });
  await w.drain(true);
  assert.deepEqual([chat.body.items[0].kind, chat.body.items[0].level, chat.body.items[0].grab, seen.length], ["wechat", "private", undefined, n]);
});

test("視頻號的檔名：獨立一行的《》優先，沒有就用第一句", () => {
  assert.equal(sphTitle("看完《一本書》很有感\n《真正的標題》\n內文"), "真正的標題");
  assert.equal(sphTitle("第一句話。第二句。 #標籤"), "第一句話");
  assert.equal(sphTitle("#只有標籤"), "");
  assert.ok([...sphTitle("長".repeat(200))].length <= 60);
});

test("整理空間：每一類佔多少、一模一樣的、90 天沒有人打開的；別人不能看", async () => {
  const w = await start();
  const me = w.as("partner");
  const a = await w.add("partner", "講義.pdf");
  const b = await w.add("partner", "講義 (2).pdf");
  const p = await w.add("partner", "照片.jpg");
  const raw = w.env.DB.raw;
  raw.prepare("UPDATE locker_files SET hash = 'same', bytes = 500 WHERE id IN (?, ?)").run(a.id, b.id);
  raw.prepare("UPDATE locker_files SET hash = 'other', bytes = 100, created_at = '2025-01-01T00:00:00.000Z' WHERE id = ?").run(p.id);
  let t = (await me.get("/locker/tidy")).body as LockerTidy;
  assert.deepEqual(t.tabs.map((x) => [x.key, x.n, x.bytes]), [["photo", 1, 100], ["video", 0, 0], ["audio", 0, 0], ["doc", 2, 1000], ["link", 0, 0]]);
  assert.deepEqual([t.twins.map((g) => g.map((f) => f.id)), t.twinBytes], [[[a.id, b.id]], 500]);
  assert.deepEqual([t.quiet.n, t.quiet.items.map((f) => f.id)], [1, [p.id]]);
  // 有人打開過就不列；刪掉重複的，進回收桶。
  raw.prepare("INSERT INTO counts (kind, target_id, views) VALUES ('file', ?, 1) ON CONFLICT(kind, target_id) DO UPDATE SET views = 1").run(p.id);
  await me.post("/locker/delete", { files: [b.id] });
  t = (await me.get("/locker/tidy")).body;
  assert.deepEqual([t.twins, t.twinBytes, t.quiet.n, t.bin], [[], 0, 0, { n: 1, bytes: 500 }]);
  assert.equal((await w.as("consumer").get("/locker/tidy?owner=partner")).status, 403);
});
