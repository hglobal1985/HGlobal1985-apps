/** 問 AI（人、影片、整堂課）和重點卡：誰能問、次數、出處、誰看得到、刪除、關掉、中斷的收尾。AI 是假的，不會真的呼叫。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_STARTS, aiOrder, type AskBoard, type Asked, type ChatHome, type FindPage, type FindPerson, type LessonCards } from "../src/shared.ts";
import { ask as domain } from "../src/domains/ask/index.ts";
import { joined, makeStarts } from "../src/domains/ask/starts.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { answer, numberOf, talk } from "./ask-world.ts";
import { speechWorld } from "./speech-world.ts";

test("問上台的人：讀他看得到的分享、核對出處、扣一次；問過的只有自己、上台者本人、超級管理員看得到", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  const before = await w.as("partner2").get<AskBoard>("/ask/person/p1");
  assert.equal(before.status, 200);
  assert.deepEqual([before.body.open, before.body.why, before.body.left.left, before.body.reads >= 1, before.body.items.length], [true, "", 1, true, 0]);
  const got = await w.as("partner2").post<Asked>("/ask/person/p1", { question: "新人第一步該做什麼？" });
  assert.equal(got.status, 200, JSON.stringify(got.body));
  const { row, left } = got.body;
  assert.equal(row.state, "done");
  assert.equal(row.answer, "先列名單，把認識的人都寫下來，至少寫一百個。\n\n被拒絕的時候先謝謝他的時間。\n\n你想先約誰呢？", "編號拿掉了");
  assert.equal(row.more, "名單要怎麼排？", "簡體字換成繁體");
  assert.equal(left.left, 0);
  assert.ok(row.cites.length >= 1 && row.cites.every((x) => x.path.includes("?") && x.sec !== null && x.lesson === "l-n1"));
  assert.match(row.cites[0]!.text, /列名單/);
  // 指令、逐字稿、問題都有給；沒有打開思考過程。
  const sent = w.texts.at(-1);
  assert.match(sent.messages[0].content, /你不是他本人/);
  assert.match(sent.messages[1].content, /■ 第 1 場/);
  assert.deepEqual(sent.chat_template_kwargs, { enable_thinking: false });
  // 用完了；別的會員看不到這一題，上台者本人看得到、寫是誰問的。
  const again = await w.as("partner2").post("/ask/person/p1", { question: "那被拒絕怎麼辦？" });
  assert.deepEqual([again.status, again.body.error.code], [429, "used_up"]);
  assert.equal((await w.as("newbie").get<AskBoard>("/ask/person/p1")).body.items.length, 0);
  const other = await w.as("partner").get<AskBoard>("/ask/person/p1");
  assert.deepEqual([other.body.items.length, other.body.items[0]!.mine, other.body.items[0]!.drop, !!other.body.items[0]!.who.name], [1, false, true, true]);
  const find = await w.as("partner2").get<{ items: FindPerson[] }>("/find/people");
  assert.equal(find.body.items.find((x) => x.id === "p1")?.ask, true);
  assert.equal(find.body.items.filter((x) => x.ask).length, find.body.items.filter((x) => x.id === "p1").length, "沒有逐字稿的人不會標可以問");
});

test("沒有成功不扣次數；額度用完說明天早上 8 點；一次只問一題；沒登入不能問", async () => {
  let mode: "bad" | "empty" | "ok" = "bad";
  const w = await speechWorld({
    words: (i) => {
      if (mode === "bad") throw new Error("internal error");
      return mode === "empty" ? "" : answer(i);
    },
  });
  await talk(w, "l-n1", 31);
  await w.renew();
  const bad = await w.as("partner2").post<Asked>("/ask/person/p1", { question: "新人第一步該做什麼？" });
  assert.deepEqual([bad.status, bad.body.row.state, bad.body.row.why, bad.body.left.left], [200, "failed", "本次未能順利回答，不扣次數。", 1]);
  assert.equal((await w.as("newbie").get<AskBoard>("/ask/person/p1")).body.items.length, 0, "沒成功的只有自己看得到");
  mode = "empty";
  assert.equal((await w.as("partner2").post<Asked>("/ask/person/p1", { question: "新人第一步該做什麼？", again: bad.body.row.id })).body.row.state, "failed");
  assert.equal(w.all("SELECT id FROM asks").length, 1, "重問時換掉上一次沒成功的");
  mode = "ok";
  // 正在回答的時候不能再問第二題。
  w.env.DB.raw.exec("UPDATE asks SET state = 'work'");
  assert.equal((await w.as("partner2").post("/ask/person/p1", { question: "第二題可以問嗎？" })).body.error.code, "busy");
  w.env.DB.raw.exec("DELETE FROM asks");
  // 全站今天的額度用完。
  // （這個測試沒有 Claude 的金鑰，用的是 Cloudflare。）
  w.env.DB.raw.exec("INSERT OR REPLACE INTO ai_usage (day, neurons) VALUES (strftime('%Y-%m-%d', 'now'), 9000)");
  const rest = await w.as("partner2").post("/ask/person/p1", { question: "新人第一步該做什麼？" });
  assert.deepEqual([rest.status, rest.body.error.code], [429, "ai_rest"]);
  const board = (await w.as("partner2").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([board.open, board.why, board.left.left], [false, "今天全站的 AI 免費額度用完了，明天早上 8 點恢復", 1]);
  w.env.DB.raw.exec("DELETE FROM ai_usage");
  const guest = await w.as("guest").get<AskBoard>("/ask/person/p1");
  assert.equal(guest.body.open, false);
  assert.ok([401, 409].includes((await w.as("guest").post("/ask/person/p1", { question: "新人第一步該做什麼？" })).status));
  assert.equal((await w.as("partner2").post("/ask/person/p1", { question: "？" })).body.error.code, "empty");
  assert.equal((await w.as("partner2").post("/ask/nobody/p1", { question: "你好嗎" })).status, 404);
});

test("大家問過的只有上台者本人和超級管理員看得到；其他人、沒登入的一題都拿不到，也收藏不走", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  const row = (await w.as("partner2").post<Asked>("/ask/person/p1", { question: "新人第一步該做什麼？" })).body.row;
  type Who = "partner2" | "partner" | "super" | "newbie" | "outsider" | "consumer" | "guest";
  for (const at of ["/ask/person/p1", "/ask/person/p1?mine=1"]) {
    for (const who of ["newbie", "outsider", "consumer", "guest"] as Who[]) {
      const b = (await w.as(who).get<AskBoard>(at)).body;
      assert.deepEqual([b.items.length, b.next, b.sees], [0, null, undefined], `${who} ${at}`);
      assert.ok(!JSON.stringify(b).includes(row.answer.slice(0, 8)), `${who} 拿不到回答`);
    }
    assert.equal((await w.as("partner2").get<AskBoard>(at)).body.items.length, 1, "自己問的");
  }
  for (const who of ["partner", "super"] as Who[]) {
    const b = (await w.as(who).get<AskBoard>("/ask/person/p1")).body;
    assert.deepEqual([b.sees, b.items.length, b.items[0]!.mine], [true, 1, false], who);
    // 他們在聊天視窗裡一樣只有自己的。
    assert.equal((await w.as(who).get<AskBoard>("/ask/person/p1?mine=1")).body.items.length, 0, who);
  }
  assert.equal((await w.as("newbie").put(`/ask/keep/${row.id}`, { on: true, kind: "person", at: "p1" })).status, 404, "別人的收藏不走");
  assert.equal((await w.as("partner").put(`/ask/keep/${row.id}`, { on: true, kind: "person", at: "p1" })).status, 200);
  // 那門課改成要更高的獎銜才能看：問的人自己照樣看得到，出處寫為什麼還不能播；不能再問新的。
  w.env.DB.raw.exec("UPDATE courses SET min_rank = 'founders_diamond' WHERE id = (SELECT course_id FROM lessons WHERE id = 'l-n1')");
  await w.renew();
  const lesson = (await w.as("newbie").get<AskBoard>("/ask/lesson/l-n1")).body;
  assert.ok(!lesson.open && lesson.why && lesson.reads === 0, "鎖著的那一支：打得開，不能問");
  assert.equal((await w.as("newbie").post("/ask/lesson/l-n1", { question: "這一支在講什麼？" })).status, 403);
  const mine = (await w.as("partner2").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([mine.items.length, mine.items[0]!.cites.length > 0 && mine.items[0]!.cites.every((x) => !!x.gate && !x.text), mine.reads, mine.more], [1, true, 1, 0], "不能看的也讀；出處寫原因，不寫那一句話");
  // 後台改成「排除，不用」：只讀他看得到的。
  const saved = await w.as("super").put("/admin/settings/ask", { change: { all: false, quoteLocked: true } });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  await w.renew();
  const only = (await w.as("partner2").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([only.reads, only.more, only.why, !!only.items[0]!.cites[0]!.text], [0, 1, "可以看他的分享以後，就可以問", true]);
  // 整門課下架：上台者的清單不列，問的人自己還在。
  w.env.DB.raw.exec("UPDATE courses SET status = 'draft' WHERE id = (SELECT course_id FROM lessons WHERE id = 'l-n1')");
  await w.renew();
  assert.equal((await w.as("partner").get<AskBoard>("/ask/person/p1")).body.items.length, 0);
  assert.equal((await w.as("partner2").get<AskBoard>("/ask/person/p1")).body.items.length, 1);
});

test("接著問會帶前面聊過的；自己的可以刪、五秒內可以復原；本人可以關掉", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  const first = (await w.as("super").post<Asked>("/ask/person/p1", { question: "新人第一步該做什麼？" })).body.row;
  const next = (await w.as("super").post<Asked>("/ask/person/p1", { question: "那要寫幾個人？", follows: first.id })).body.row;
  assert.equal(next.follows, first.id);
  assert.match(w.texts.at(-1).messages[1].content, /剛才聊到：\n夥伴：新人第一步該做什麼？\n你：先列名單[\s\S]+他接著問：那要寫幾個人？$/);
  assert.equal((await w.as("partner2").del(`/ask/${first.id}`)).status, 403);
  const gone = await w.as("super").del<{ undo: { id: string } }>(`/ask/${first.id}`);
  assert.equal(gone.status, 200);
  assert.equal((await w.as("super").get<AskBoard>("/ask/person/p1")).body.items.length, 1);
  await w.as("super").post(`/undo/${gone.body.undo.id}`, {});
  assert.equal((await w.as("super").get<AskBoard>("/ask/person/p1")).body.items.length, 2);
  // 別人不能替他關；超級管理員、本人可以。
  assert.equal((await w.as("partner2").put("/ask/person/p1/off", { off: true })).status, 403);
  assert.equal((await w.as("partner").get<AskBoard>("/ask/person/p1")).body.own, true, "本人");
  assert.equal((await w.as("partner").put("/ask/person/p1/off", { off: true })).status, 200);
  await w.renew();
  const off = (await w.as("partner2").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([off.off, off.open, off.why, off.items.length], [true, false, "他沒有開放大家問", 0]);
  assert.equal((await w.as("partner2").post("/ask/person/p1", { question: "新人第一步該做什麼？" })).body.error.code, "off");
  assert.equal((await w.as("partner2").get<{ items: FindPerson[] }>("/find/people")).body.items.find((x) => x.id === "p1")?.ask, false);
});

test("問影片、問整堂課：同一段影片共用；整堂課一次讀好幾支", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await talk(w, "l-n2", 40, ["團隊的力量就是一起做，每個星期固定開會", "新人第一步就是列名單，先寫一百個", "我會先謝謝他的時間", "帶新人一起去"]);
  await w.renew();
  const one = await w.as("partner").post<Asked>("/ask/lesson/l-n2", { question: "這一支在講什麼？" });
  assert.equal(one.status, 200, JSON.stringify(one.body));
  assert.ok(one.body.row.cites.every((x) => x.lesson === "l-n2" && x.sec! >= 60 && x.sec! < 1500), "只有它播的那一段");
  assert.equal(one.body.left.use, "askCourse");
  const page = await w.as("partner").get<AskBoard>("/ask/course/c-night");
  assert.deepEqual([page.body.reads, page.body.items.length], [2, 0], "問影片的和問整堂課的分開放");
  const all = await w.as("super").post<Asked>("/ask/course/c-night", { question: "剛開始要先看哪一支？" });
  assert.equal(all.body.row.state, "done", JSON.stringify(all.body));
  const sent = w.texts.at(-1).messages[1].content as string;
  assert.ok(sent.includes("■ 第 1 場") && sent.includes("■ 第 2 場") && sent.includes("一起做"));
  assert.match(w.texts.at(-1).messages[0].content, /AI 學習助理/);
  assert.equal((await w.as("partner").get<AskBoard>("/ask/lesson/l-n3")).body.why, "即將開放，敬請期待");
});

const CARDS = (i: { messages: { content: string }[] }): string =>
  `好的，以下是整理：\n\`\`\`json\n${JSON.stringify({
    points: [
      { title: "先列名單", text: "新人第一步就是列名單，把認識的人都寫下來，至少寫一百個。", at: Number(numberOf(i, "列名單")) },
      { title: "被拒絕先說謝謝", text: "先謝謝他的時間，然後約下一次見面的日子。", at: 9999 },
      { title: "保證月入十萬", text: "照做一定會月入十萬。", at: 1 },
      { title: "", text: "沒有標題的不要", at: 1 },
    ],
    quiz: [
      { q: "新人第一步要做什麼？", options: ["列名單", "先看手機", "等別人來找"], right: 0, why: "把認識的人都寫下來。", at: 1 },
      { q: "被拒絕的時候先做什麼？", options: ["放棄", "謝謝他的時間"], right: 1, why: "選項不夠，不要", at: 1 },
    ],
  })}\n\`\`\``;
test("重點卡：做一次大家都看得到，按的人算一次；犯規的、缺字的不要；編課的人可以改、可以重做", async () => {
  let say = CARDS;
  const w = await speechWorld({ words: (i) => say(i) });
  await talk(w, "l-n1", 31);
  await w.renew();
  const none = (await w.as("partner").get<LessonCards>("/cards/l-n1")).body;
  assert.deepEqual([none.state, none.can.make, none.can.edit, none.left.left], ["none", true, false, 1]);
  const made = await w.as("partner").post<LessonCards>("/cards/l-n1", {});
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const { points, quiz } = made.body;
  assert.deepEqual([made.body.state, points.map((p) => p.title), quiz.length, made.body.left.left], ["done", ["先列名單", "被拒絕先說謝謝"], 1, 0]);
  assert.ok(points.every((p) => p.sec !== null), "標錯編號的也找得到是哪一句");
  assert.equal(quiz[0]!.options[quiz[0]!.right], "列名單", "選項換了位置，對的還是對的");
  // 別人直接看，不用再做、不用扣。
  const other = (await w.as("partner2").post<LessonCards>("/cards/l-n1", {})).body;
  assert.deepEqual([other.state, other.points.length, other.left.left], ["done", 2, 1]);
  assert.equal(w.texts.length, 1);
  // 一般會員不能改；編課的人可以，別人剛改過的會擋。
  const edit = { points: [{ ...points[0]!, title: "先列一百個名單" }], quiz: [], ver: made.body.ver };
  assert.equal((await w.as("partner").put("/cards/l-n1", edit)).status, 403);
  const saved = await w.as("super").put<LessonCards & { undo: { id: string } }>("/cards/l-n1", edit);
  assert.deepEqual([saved.status, saved.body.points[0]!.title, saved.body.quiz.length, !!saved.body.edited], [200, "先列一百個名單", 0, true]);
  assert.equal((await w.as("super").put("/cards/l-n1", edit)).body.error.code, "changed");
  assert.equal((await w.as("super").put("/cards/l-n1", { ...edit, ver: saved.body.ver, points: [{ title: "", text: "", sec: null }] })).body.error.code, "check");
  await w.as("super").post(`/undo/${saved.body.undo.id}`, {});
  assert.equal((await w.as("partner").get<LessonCards>("/cards/l-n1")).body.points.length, 2);
  // 重做失敗：舊的還在。
  say = () => "我不會";
  const redo = (await w.as("super").post<LessonCards>("/cards/l-n1", { again: true })).body;
  assert.deepEqual([redo.state, redo.points.length, redo.why], ["done", 2, "這次沒有做成功，沒有扣次數，請再試一次"]);
});

test("同一段影片放在兩門課：問答共用、只有自己和上台者看得到；別門課自己的講義不會從重點卡露出來", async () => {
  const w = await speechWorld({ words: (i) => (/只回 JSON/.test(i.messages[0].content) ? CARDS(i) : answer(i)) });
  await talk(w, "l-n1", 31);
  // l-n1 只給事業經營者看、另外附了講義；l-g1 是大家都看得到的同一支影片。
  w.env.DB.raw.exec(`
    UPDATE lessons SET play_id = 'l-n1', media_id = 'yt:demoVideo01' WHERE id = 'l-g1';
    INSERT INTO attachments (id, lesson_id, main, pos, name, kind, type, file_key, size, by_id, created_at) VALUES ('f-only', 'l-n1', 0, 0, '講義.pdf', 'file', 'pdf', 'file/demo/only.pdf', 1, 'super', '2026-12-01');
    INSERT INTO blobs (hash, key, bytes, type, by_id, created_at) VALUES ('h-only', 'file/demo/only.pdf', 1, 'application/pdf', 'super', '2026-12-01');
    INSERT INTO previews (hash, ext, cover, text, pages, at) VALUES ('h-only', 'pdf', 1, 1, 1, '2026-12-01');
    INSERT INTO preview_pages (hash, page, text, find_id) VALUES ('h-only', 1, '講義裡才有的內容：列名單的三個步驟', 0);`);
  await w.renew();
  assert.equal((await w.as("partner").post<Asked>("/ask/lesson/l-n1", { question: "這一支在講什麼？" })).body.row.state, "done");
  assert.match(w.texts.at(-1).messages[1].content, /講義裡才有的內容/, "問這一支的時候，附的講義也讀");
  const seen = async (who: string, id: string) => (await w.as(who).get<AskBoard>(`/ask/lesson/${id}`)).body.items.length;
  assert.deepEqual([await seen("partner", "l-n1"), await seen("partner", "l-g1"), await seen("partner2", "l-n1"), await seen("consumer", "l-g1")], [1, 1, 0, 0]);
  assert.equal((await w.as("partner").post<LessonCards>("/cards/l-n1", {})).body.state, "done");
  assert.doesNotMatch(w.texts.at(-1).messages[1].content, /講義裡才有的內容/, "重點卡是兩邊共用的，只讀兩邊都有的");
  await w.as("partner2").post<Asked>("/ask/lesson/l-g1", { question: "新人第一步該做什麼？" });
  assert.deepEqual([await seen("super", "l-g1"), await seen("partner2", "l-n1"), await seen("consumer", "l-g1")], [2, 1, 0]);
});

test("做到一半中斷：十分鐘內收尾，次數還給他", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  const me = (await w.as("partner").get<{ viewer: { id: string } }>("/boot")).body?.viewer?.id ?? w.one<{ id: string }>("SELECT 'x' AS id").id;
  await w.as("partner").post("/ask/person/p1", { question: "新人第一步該做什麼？" });
  const key = w.one<{ m: string }>("SELECT member_id AS m FROM asks").m;
  const old = new Date(Date.now() - 5 * 60_000).toISOString();
  w.env.DB.raw.prepare("UPDATE asks SET state = 'work', at = ?").run(old);
  w.env.DB.raw.prepare("INSERT INTO lesson_cards (play_id, state, by_id, at) VALUES ('yt:demoVideo01', 'work', ?, ?)").run(key, old);
  w.env.DB.raw.prepare("INSERT OR REPLACE INTO ai_uses (day, member_id, kind, n) SELECT day, member_id, 'cards', 1 FROM ai_uses WHERE member_id = ?").run(key);
  const shown = (await w.as("partner").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([shown.items[0]!.state, shown.items[0]!.why], ["failed", "回答到一半中斷了，沒有扣次數"]);
  const out = await domain.crons!.find((x) => x.name === "ask.sweep")!.run(w.job());
  assert.deepEqual(out, { note: "收尾 1 題" });
  assert.deepEqual(w.all("SELECT kind, n FROM ai_uses WHERE member_id = ? ORDER BY kind", key).map((r) => r["n"]), [0, 0]);
  assert.equal(w.one<{ s: string }>("SELECT state AS s FROM lesson_cards").s, "failed");
  void me;
});

test("主選單的聊天：只有自己問過的「AI 某某」，別人的問題一題都看不到；本人關掉以後自己問過的還在", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  await w.as("partner2").post("/ask/person/p1", { question: "新人第一步該做什麼？" });
  const ai = async (who: "partner2" | "newbie") => (await w.as(who).get<ChatHome>("/chat")).body.top!.ai;
  assert.deepEqual((await ai("partner2")).map((x) => [x.id, x.text.slice(0, 5), !!x.face.name]), [["p1", "先列名單，", true]]);
  assert.deepEqual(await ai("newbie"), []);
  // 「AI」那一類：每一位可以問的人（三位 AI助理只在「全部」）；沒問過的也列（at 是空的），打不開他的分享的人看不到。
  const bots = async (who: "partner2" | "newbie") => (await w.as(who).get<ChatHome>("/chat?tab=ai")).body.bots!;
  assert.deepEqual([(await bots("partner2")).helpers.length, (await bots("partner2")).people.map((x) => [x.id, !!x.at])], [0, [["p1", true]]]);
  assert.deepEqual((await bots("newbie")).people.map((x) => [x.id, x.at, x.text]), [["p1", "", ""]]);
  // 名字後面的獎銜和寰宇明星寫的一樣；問過的、沒問過的都要有（杜杜龍 2026-12-28）。
  const rank = (await w.as("partner2").get<{ items: FindPerson[] }>("/find/people")).body.items.find((x) => x.id === "p1")!.rank;
  assert.ok(rank);
  assert.deepEqual([(await bots("partner2")).people[0]!.rank, (await bots("newbie")).people[0]!.rank, (await ai("partner2"))[0]!.rank], [rank, rank, rank]);
  const mine = async (who: "partner2" | "newbie" | "guest") => (await w.as(who).get<AskBoard>("/ask/person/p1?mine=1")).body.items.length;
  assert.deepEqual([await mine("partner2"), await mine("newbie"), await mine("guest")], [1, 0, 0]);
  assert.equal((await w.as("newbie").get<AskBoard>("/ask/person/p1")).body.items.length, 0, "不帶 mine=1 也拿不到別人的");
  await w.as("super").put("/ask/person/p1/off", { off: true });
  await w.renew();
  assert.equal((await w.as("newbie").get<AskBoard>("/ask/person/p1")).body.items.length, 0);
  assert.equal(await mine("partner2"), 1);
});

test("「AI」名單的釘選：按了就排得出來、取消就沒有、別人看不到我的；最多五位", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  const bots = async (who: "partner2" | "newbie") => (await w.as(who).get<ChatHome>("/chat?tab=ai")).body.bots!.people;
  assert.equal((await w.as("partner2").put("/ask/pin/p1", { on: true })).status, 200);
  assert.deepEqual((await bots("partner2")).map((x) => [x.id, !!x.pin]), [["p1", true]]);
  assert.deepEqual((await bots("newbie")).map((x) => [x.id, !!x.pin]), [["p1", false]]);
  const star = (await w.as("partner2").get<{ items: FindPerson[] }>("/find/people")).body.items.find((x) => x.id === "p1")!;
  assert.ok(star.pin);
  assert.equal((await w.as("partner2").put("/ask/pin/p1", { on: false })).status, 200);
  assert.equal((await bots("partner2"))[0]!.pin, undefined);
  assert.equal((await w.as("partner2").put("/ask/pin/nobody", { on: true })).status, 404);
});

test("問 AI 只收獎銜夠的上台者：不到的名單不列、不能問、按鈕寫原因；預設 21% 以上", async () => {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  await w.renew();
  await w.as("partner2").post("/ask/person/p1", { question: "新人第一步該做什麼？" });
  const seen = async () => {
    const chat = (await w.as("partner2").get<ChatHome>("/chat")).body.top!.ai;
    const bots = (await w.as("partner2").get<ChatHome>("/chat?tab=ai")).body.bots!.people;
    const star = (await w.as("partner2").get<{ items: FindPerson[] }>("/find/people")).body.items.find((x) => x.id === "p1");
    const zone = (await w.as("partner2").get<FindPage>("/find")).body.heads.find((h) => h.key === "people")!.tiles.some((t) => t.id === "p1");
    return [chat.length, bots.length, star?.ask ?? false, !!star, zone];
  };
  assert.equal((await w.as("super").get<{ value: { minRank: string } }>("/admin/settings/ask")).body.value.minRank, "Percent_21");
  assert.deepEqual(await seen(), [1, 1, true, true, true]);
  // p1 是白金：門檻調到鑽石就不到了。
  await w.as("super").put("/admin/settings/ask", { change: { minRank: "Diamond" } });
  await w.renew();
  // 寰宇明星和問 AI 同一個門檻：整位不列。
  assert.deepEqual(await seen(), [0, 0, false, false, false]);
  const board = (await w.as("partner2").get<AskBoard>("/ask/person/p1")).body;
  assert.deepEqual([board.open, board.why, board.barred], [false, "獎銜 鑽石 以上的分享者才開放問 AI", "獎銜 鑽石 以上的分享者才開放問 AI"]);
  assert.equal((await w.as("partner2").post("/ask/person/p1", { question: "那第二步呢？" })).status, 403);
  // 全站同一個門檻：他講的影片、整堂課也一樣問不到。
  for (const at of ["/ask/lesson/l-n1", "/ask/course/c-night"]) {
    const b = (await w.as("partner2").get<AskBoard>(at)).body;
    assert.deepEqual([b.open, b.reads, b.barred], [false, 0, "獎銜 鑽石 以上的分享者才開放問 AI"], at);
    assert.equal((await w.as("partner2").post(at, { question: "忙的時候怎麼安排？" })).status, 403, at);
  }
  // 沒登入的人看到的是真正的原因，不是叫他去登入。
  assert.equal((await w.as("guest").get<AskBoard>("/ask/lesson/l-n1")).body.why, "獎銜 鑽石 以上的分享者才開放問 AI");
  // 紀錄沒有刪：門檻回來就看得到。
  await w.as("super").put("/admin/settings/ask", { change: { minRank: "Percent_21" } });
  await w.renew();
  assert.deepEqual(await seen(), [1, 1, true, true, true]);
  assert.equal((await w.as("partner2").get<AskBoard>("/ask/lesson/l-n1")).body.open, true);
  assert.equal((await w.as("partner2").get<AskBoard>("/ask/course/c-night")).body.reads, 1);
});

test("「AI」名單的順序：釘選的在最上面，再來創辦人，其他每一次換一種排法、同一次不亂跳", () => {
  const list = [{ id: "a" }, { id: "b" }, { id: "c" }, { id: "d" }, { id: "boss", first: true as const }, { id: "old", pin: "2026-12-01" }, { id: "new", pin: "2026-12-02" }];
  const at = (seed: number) => aiOrder(list, seed).map((x) => x.id).join();
  for (let seed = 1; seed < 40; seed++) assert.deepEqual(at(seed).split(",").slice(0, 3), ["new", "old", "boss"]);
  assert.equal(at(7), at(7));
  assert.ok(new Set(Array.from({ length: 40 }, (_, i) => at(i + 1))).size > 10);
});

test("建議問題：照他自己講得最多的排、至少三題；別人看不到的那幾場不露出來；內容沒變不重做、失敗最多三次", async () => {
  const real = net.fetch;
  let say = (_: string): string => "看不懂";
  let n = 0;
  const w = await speechWorld({ claude: (p) => (n++, say(p)) });
  try {
    await talk(w, "l-n1", 31);
    await w.renew();
    const go = async (days = 0) => makeStarts(Object.assign(new Job({ ...w.env }, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5), days ? { ms: Date.now() + days * 86_400_000, now: new Date(Date.now() + days * 86_400_000).toISOString() } : {}));
    const starts = async (who: "partner2" | "guest" | "super"): Promise<string[]> => (await w.as(who).get<AskBoard>("/ask/person/p1")).body.starts;
    // AI 一直回看不懂的：隔天才再試，三次就停。
    await go();
    await go();
    assert.deepEqual([n, await starts("partner2")], [1, [...ASK_STARTS.person]]);
    for (const d of [2, 4, 6, 8]) await go(d);
    assert.equal(n, 3);
    // 整理好：講得多的在前面；太短的、重複的、會犯規的、編號不存在的都不要。
    w.env.DB.raw.exec("DELETE FROM ask_starts");
    say = () => JSON.stringify({ list: [
      { q: "怎么开口约朋友？", at: [[1, 6]] }, { q: "時間要怎麼安排", at: [[1, 20]] }, { q: "怎麼開口約朋友？", at: [[1, 3]] }, { q: "名單要寫幾個？", at: [[2, 11]] },
      { q: "產品能治療糖尿病嗎？", at: [[1, 20]] }, { q: "一下就講完的事？", at: [[1, 1]] }, { q: "根本沒有講的事？", at: [[900, 999]] }, { q: 5 },
    ] });
    await go();
    assert.deepEqual(await starts("partner2"), ["時間要怎麼安排？", "名單要寫幾個？", "怎麼開口約朋友？"]);
    assert.equal((await starts("guest")).length, 3, "不能看的也讀：建議問題每個人一樣");
    await w.as("super").put("/admin/settings/ask", { change: { all: false } });
    await w.renew();
    assert.deepEqual(await starts("guest"), [], "後台改成「排除」：他打不開的那一場講的不給");
    await w.as("super").put("/admin/settings/ask", { change: { all: true } });
    await w.renew();
    const was = n;
    await go(3);
    assert.equal(n, was, "內容沒有變就不重做");
    assert.equal((await w.as("partner2").get<AskBoard>("/ask/lesson/l-n1")).body.starts.length, 2, "問影片的用一般的");
    // 問過的才拿掉，沒問過的一直都在；沒回答成功的不算問過；別人問的不影響我。
    const put = w.env.DB.raw.prepare("INSERT INTO asks (id, kind, target_id, member_id, question, state, at) VALUES (?, 'person', 'p1', ?, ?, ?, ?)");
    put.run("s1", "partner2", "時間要怎麼安排", "done", "2026-12-01T00:00:00Z");
    put.run("s2", "partner2", "名單要寫幾個？", "failed", "2026-12-01T00:00:01Z");
    put.run("s3", "newbie", "怎麼開口約朋友？", "done", "2026-12-01T00:00:02Z");
    assert.deepEqual(await starts("partner2"), ["名單要寫幾個？", "怎麼開口約朋友？"]);
    // 他又上台：以前的留在原位，新的接在後面，一樣的不重複。
    const [a, b, c] = ["甲？", "乙？", "丙？"].map((q) => ({ q, play: "x" }));
    assert.deepEqual(joined([a!, b!], [{ q: "乙", play: "y" }, c!]).map((x) => x.q), ["甲？", "乙？", "丙？"]);
  } finally {
    net.fetch = real;
  }
});

test("後台寫的公告：每一個問 AI 聊天室都拿得到；太長不收；清空就沒有", async () => {
  const w = await speechWorld({ words: answer });
  const board = async (as: "partner2" | "guest") => (await w.as(as).get<AskBoard>("/ask/person/p1")).body.notice;
  assert.equal(await board("partner2"), "");
  const put = await w.as("super").put("/admin/ai", { change: { askNotice: "  AI 整理的內容，重要的事請再問本人  " } });
  assert.equal(put.status, 200, JSON.stringify(put.body));
  assert.deepEqual([await board("partner2"), await board("guest")], ["AI 整理的內容，重要的事請再問本人", "AI 整理的內容，重要的事請再問本人"]);
  assert.equal((await w.as("super").put("/admin/ai", { change: { askNotice: "字".repeat(201) } })).status, 400);
  assert.equal((await w.as("partner2").put("/admin/ai", { change: { askNotice: "亂改" } })).status, 403);
  await w.as("super").put("/admin/ai", { change: { askNotice: "" } });
  assert.equal(await board("partner2"), "");
});
