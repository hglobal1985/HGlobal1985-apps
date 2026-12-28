/** 誰看得到：一條一條的規則（全部網址一起掃的在 see.test.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { lineWatches } from "../src/domains/line/admin.ts";
import { erase } from "../src/domains/locker/clean.ts";
import { weeklyReports } from "../src/domains/notices/weekly.ts";
import { tell } from "../src/domains/studio/tell.ts";
import { Job } from "../src/kernel/jobs.ts";
import { HOLDER, LOOSE, seeWorld } from "./see-world.ts";

const w = await seeWorld();
const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
const AT = "2026-12-01T02:00:00.000Z";

test("誰訂閱了：會員的頻道大家看得到；課程只有可以改那張卡的人；中心、系列只有總部", async () => {
  const ask = async (who: string, kind: string, id: string) => (await w.as(who).get(`/followers?kind=${kind}&id=${id}`)).status;
  assert.equal(await ask("guest", "channel", HOLDER), 200);
  for (const [kind, id] of [["course", "x-team"], ["series", "s-good"], ["center", "u3"]] as const) {
    for (const who of ["guest", "partner", "editor"]) assert.equal(await ask(who, kind, id), 403, `${who} ${kind}`);
    assert.equal(await ask("super", kind, id), 200, kind);
  }
  assert.equal(await ask("president", "course", "c-class"), 200, "自己中心的課，會長可以改");
  assert.equal(await ask("president", "center", "u1"), 403);
});

test("誰說讚：留言的讚，要看得到那則留言的人才看得到", async () => {
  w.run("INSERT INTO likes (kind, target_id, member_id, at) VALUES ('comment', 'cm-m-team-v', 'partner', ?1), ('comment', 'cc-x', 'partner', ?1)", AT);
  const names = async (who: string, id: string) => (await w.as(who).get(`/likers?kind=comment&id=${id}`)).body.items.length;
  assert.deepEqual([await names("newbie", "cm-m-team-v"), await names("consumer", "cm-m-team-v"), await names("guest", "cm-m-team-v"), await names("super", "cc-x")], [1, 0, 0, 0]);
});

test("問整堂課：還沒上架、封存的當作沒有這門課；鎖住的說還有幾支", async () => {
  const ask = async (who: string, k: string) => w.as(who).get(`/ask/course/x-${k}`);
  for (const k of ["draft", "gone"]) assert.deepEqual([(await ask("partner", k)).status, (await ask("guest", k)).status, (await ask("super", k)).status], [404, 404, 200], k);
  assert.deepEqual([(await ask("partner", "rank")).body.reads, (await ask("partner", "rank")).body.more], [0, 2]);
});

test("還沒上架的卡不能訂閱（訂閱成功的通知會寫出名稱）；可以改它的人照舊", async () => {
  w.run("DELETE FROM notices");
  w.run("DELETE FROM follows WHERE target_id = 'x-draft'");
  assert.equal((await w.as("partner").post("/follow", { kind: "course", id: "x-draft" })).status, 404);
  assert.equal((await w.as("super").post("/follow", { kind: "course", id: "x-draft" })).status, 200);
  assert.equal((await w.as("partner").post("/follow", { kind: "course", id: "x-rank", on: false })).status, 200, "取消訂閱不用問看不看得到");
  await w.drain(true);
  assert.ok(!JSON.stringify(w.all("SELECT member_id, title, body FROM notices WHERE member_id = 'partner'")).includes("draft"));
  w.run("INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES ('partner', 'course', 'x-rank', ?)", AT);
});

test("有新內容：只通知自己看得到那張卡的訂閱者", async () => {
  // 四種身分都訂閱了每一張卡。
  const told = async (id: string) => {
    w.run("DELETE FROM notices");
    await tell(job(), { id, by: "super", born: true, added: 0, moved: false, files: "" });
    return w.all<{ m: string }>("SELECT member_id AS m FROM notices WHERE link LIKE '/903/x%' ORDER BY m").map((x) => x.m);
  };
  assert.deepEqual(await told("x-team"), ["newbie", "partner"], "只開放給事業經營者");
  assert.deepEqual(await told("x-hid"), [], "每一種身分都排除了");
  assert.deepEqual(await told("x-rank"), ["consumer", "newbie", "outsider", "partner"], "鎖獎銜的清單上看得到，照樣說");
});

test("每週學習報告：最新上架、看到一半的，只列他自己看得到、打得開的", async () => {
  w.run("UPDATE courses SET created_at = '2026-11-15T02:00:00.000Z' WHERE title LIKE '記號外題%'");
  w.env.WATCH.raw.exec("INSERT OR REPLACE INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES ('consumer', 'pl-zz', 'm-team-v', 'x-team', '', 40, 100, 360, NULL, '2026-11-20T00:00:00.000Z', '2027-01-01T00:00:00.000Z')");
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  const all = await weeklyReports(job(), "2026-11-14", ["partner", "consumer", "super"]);
  const news = (who: string) => all.get(who)!.site.newCourses.map((x) => x.title.replace("記號外題", "")).sort();
  assert.deepEqual([news("partner"), all.get("partner")!.site.newCourseN], [["pay", "rank", "team"], 3]);
  assert.deepEqual([news("consumer"), all.get("consumer")!.site.newCourseN], [["pay", "rank"], 2]);
  assert.ok(!JSON.stringify(all.get("consumer")).includes("team"), "以前看過、現在看不到的，也不說「接著看」");
  const asConsumer = (await weeklyReports(job(), "2026-11-14", ["super"], "consumer")).get("super")!;
  assert.deepEqual(asConsumer.site.newCourses.map((x) => x.title).sort(), ["記號外題pay", "記號外題rank"], "後台預覽照選的身分");
});

test("中心有幾門課、幾支影片：看不到的不算進去；上架的每個人都看得到", async () => {
  const sub = async (who: string) => (await w.as(who).get(`/search/more?q=${encodeURIComponent("示範三")}&kind=center`)).body.items.map((x: { sub: string }) => x.sub).join();
  assert.equal(await sub("super"), "5 門課程");
  assert.equal(await sub("partner"), "4 門課程", "上架的都算，私密連結的不算");
});

test("照意思找：每一筆都很像的時候，也只列出他看得到的", async () => {
  const near = async (who: string) => (await w.as(who).get(`/search/deep?q=${encodeURIComponent("記號外題")}&all=1`)).body.near.filter((x: { kind: string; title: string }) => x.kind === "course" && x.title.startsWith("記號外題")).map((x: { title: string }) => x.title.slice(4)).sort();
  assert.deepEqual(await near("super"), ["hid", "pay", "rank", "team"], "總部");
  for (const x of ["partner", "consumer", "guest"]) assert.deepEqual(await near(x), ["hid", "pay", "rank", "team"], "上架的每個人都找得到；草稿、封存、私密連結的不行");
});

test("私密連結的課：拿到連結的會員看得到區塊裡的照片，沒登入的不行；沒有開放的都不行", async () => {
  const see = async (who: string, k: string) => (await w.as(who).get(`/blocks/k-${k}/photos`)).status;
  assert.deepEqual([await see("consumer", "link"), await see("guest", "link")], [200, 403]);
  for (const k of ["draft", "hid", "rank", "pay"]) assert.equal(await see("partner", k), 403, k);
});

test("會員自己刪掉的檔案：後台的回收桶看不到、打不開、救不回來", async () => {
  const list = async () => (await w.as("super").get("/admin/loose?tab=trash")).body;
  assert.deepEqual((await list()).items.map((x: { key: string }) => x.key), [LOOSE.hq]);
  assert.equal((await list()).sums.trash.n, 1);
  assert.equal((await w.as("super").get(`/admin/loose/open?key=${LOOSE.own}`)).status, 404);
  assert.equal((await w.as("super").post("/admin/trash/keep", { keys: [LOOSE.own] })).body.done, 0);
  assert.equal((await w.as("super").post("/admin/trash/erase", { keys: [LOOSE.own] })).body.done, 0);
  // 真的刪一個私密的檔案：進回收桶的時候要記成會員自己的。
  const key = `locker/${HOLDER}/lk1.pdf`;
  await erase(job(), [{ id: "lk1", owner_id: HOLDER, file_key: key, thumb_key: null }], HOLDER);
  assert.equal(w.one("SELECT reason FROM file_trash WHERE key = ?", key).reason, "own");
  assert.deepEqual((await list()).items.map((x: { key: string }) => x.key), [LOOSE.hq]);
});

test("只給指定的人看的錄音：不收「幫忙改錯字」（審的人看不到內容），也不會出現在審核頁", async () => {
  w.run("INSERT INTO transcript_readers (member_id, by_id, created_at) VALUES ('partner', 'super', '2026-12-28')");
  w.run("UPDATE locker_files SET level = 'custom', rule_json = ? WHERE id = 'lkv'", JSON.stringify({ people: ["partner"] }));
  const open = await w.as("partner").get("/speech/file/lkv");
  assert.equal(open.status, 200, JSON.stringify(open.body));
  assert.deepEqual([open.body.can.edit, open.body.can.suggest], [false, false]);
  assert.equal((await w.as(HOLDER).get("/speech/file/lkv")).body.can.edit, true, "主人自己照樣改");
  const fixes = async () => (await w.as("super").get("/admin/fixes?state=all")).body.items.filter((x: { id: string }) => x.id.startsWith("fx-lkv")).length;
  assert.equal(await fixes(), 0);
  w.run("UPDATE locker_files SET level = 'public', rule_json = NULL WHERE id = 'lkv'");
  assert.equal((await w.as("partner").get("/speech/file/lkv")).body.can.suggest, true, "公開的照舊");
  assert.equal(await fixes(), 2);
});

test("LINE 收檔失敗的提醒：寫種類、代號和原因，不寫會員的檔名", async () => {
  const now = new Date().toISOString();
  w.run("INSERT INTO line_inbox (message_id, line_id, kind, name, text, state, note, sent_at, created_at, updated_at) VALUES ('msg-987654', 'Uxx', 'file', '會員自己的檔名.pdf', '', 'fail', 'E05|讀不到', ?1, ?1, ?1)", now);
  const label = (await lineWatches[0]!.run(job())).map((x) => x.label).join();
  assert.match(label, /檔案 LK-E05-987654：讀不到/);
  assert.ok(!label.includes("會員自己"));
});

test("報名過的付費課：身分改成看不到了，照樣打得開，也照樣收得到新教材通知", async () => {
  w.run("INSERT OR REPLACE INTO enrollments (member_id, course_id, state, at) VALUES ('consumer', 'x-pay', 'ok', ?)", AT);
  const a = JSON.parse(w.one<{ v: string }>("SELECT value_json AS v FROM settings WHERE key = 'audience'").v);
  a.consumer.deny = [...a.consumer.deny, "course:x-pay"];
  w.run("UPDATE settings SET value_json = ? WHERE key = 'audience'", JSON.stringify(a));
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  assert.equal((await w.as("consumer").get("/lessons/m-pay-v/play")).status, 200);
  assert.equal((await w.as("outsider").get("/lessons/m-pay-v/play")).status, 403);
  w.run("DELETE FROM notices");
  await tell(job(), { id: "x-pay", by: "super", born: false, added: 1, moved: false, files: "" });
  assert.deepEqual(w.all<{ m: string }>("SELECT member_id AS m FROM notices WHERE link LIKE '/903/x%' ORDER BY m").map((x) => x.m), ["consumer", "newbie", "outsider", "partner"]);
});
