/** 問答庫：一樣的問題用存好的答案、什麼時候重新回答、次數怎麼算、敏感話題、有沒有幫助、本人補充、收藏、後台怎麼改。AI 是假的。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ASK_RULES, type AskBoard, type AskHome, type AskRules, type Asked, type BankItem, type KeptAsk, askRules, howSay } from "../src/shared.ts";
import { type World, answer, talk } from "./ask-world.ts";
import { speechWorld } from "./speech-world.ts";

const Q = "新人第一步該做什麼？";
const at = "/ask/person/p1";
async function start(rules: Partial<AskRules> = {}): Promise<World> {
  const w = await speechWorld({ words: answer });
  await talk(w, "l-n1", 31);
  if (Object.keys(rules).length) await set(w, rules);
  await w.renew();
  return w;
}
async function set(w: World, change: Partial<AskRules>): Promise<void> {
  const r = await w.as("super").put("/admin/settings/ask", { change });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await w.renew();
}
const ask = async (w: World, who: string, question = Q, more: object = {}) => {
  const r = await w.as(who as "partner").post<Asked>(at, { question, ...more });
  assert.equal(r.status, 200, `${who} ${JSON.stringify(r.body)}`);
  return r.body;
};
const board = async (w: World, who: string): Promise<AskBoard> => (await w.as(who as "partner").get<AskBoard>(at)).body;
const bank = async (w: World, f = "hot"): Promise<BankItem[]> => (await w.as("super").get<{ items: BankItem[] }>(`/admin/ask/bank?f=${f}`)).body.items;
const undo = async (w: World, who: string, r: { body: { undo?: { id: string } } }) => assert.equal((await w.as(who as "super").post(`/undo/${r.body.undo!.id}`, {})).status, 200);

test("一樣的問題：第二個人不問 AI、不扣次數，次數用完也拿得到；上台者看到的只列一次", async () => {
  const w = await start();
  const one = await ask(w, "partner2");
  assert.equal(one.row.note, "本次提問使用 1 次。今日尚可提問0次。");
  assert.deepEqual([one.left.left, w.texts.length], [0, 1]);
  const two = await ask(w, "newbie", " 新人第一步 該做什麼 ");
  assert.equal(two.row.note, "此問題先前已有夥伴提問，本次優惠，不扣次數。今日尚可提問1次。");
  assert.deepEqual([two.row.answer, two.left.left, w.texts.length], [one.row.answer, 1, 1]);
  assert.equal(two.row.cites.length, one.row.cites.length, "出處一樣有");
  // 自己問過的再問一次也不扣；次數已經用完。
  assert.match((await ask(w, "partner2")).row.note!, /^這一題你之前問過，不扣次數/);
  const b = await board(w, "partner2");
  assert.deepEqual([b.open, b.soft, b.starts.includes(Q), b.free], [true, "今日提問次數已使用完畢，早上 6 點恢復。", false, []], "問過的那一題不再建議，也不拿別人的原句出來");
  assert.deepEqual((await board(w, "consumer")).free, [Q], "建議的問題有存好答案的寫免扣次數");
  assert.deepEqual([(await w.as("partner2").post(at, { question: "沒有人問過的問題？" })).body.error.message], ["今日提問次數已使用完畢，早上 6 點恢復。"]);
  assert.equal((await board(w, "partner")).items.length, 1, "用存好的那幾次，別人不會看到重複的");
  // 只有最新的一題寫還剩幾次。
  await ask(w, "super", "另外一個問題是什麼？");
  assert.deepEqual((await board(w, "partner2")).items.filter((x) => x.mine).map((x) => /今日尚可/.test(x.note!)), [true, false]);
  assert.equal(w.one<{ h: number }>("SELECT hits AS h FROM ask_bank WHERE question = ?", Q).h, 3);
});

test("講師有新的課程才重新回答，要扣一次；不夠次數先給舊的；固定的不會換", async () => {
  const w = await start();
  const one = await ask(w, "partner2");
  await talk(w, "l-n2", 40, ["新人第一步就是列名單，先寫一百個", "團隊的力量就是一起做"]);
  w.env.DB.raw.exec("INSERT OR IGNORE INTO lesson_people (lesson_id, person_id, role, pos) SELECT 'l-n2', person_id, role, 5 FROM lesson_people WHERE lesson_id = 'l-n1' AND pos = 0");
  await w.renew();
  const reads = (await board(w, "newbie")).reads;
  assert.equal(reads, 2, "多了一場");
  assert.match((await ask(w, "partner2")).row.note!, /^這是之前整理的回答，不扣次數/);
  assert.equal(w.texts.length, 1);
  const fresh = await ask(w, "newbie");
  assert.deepEqual([fresh.left.left, w.texts.length, fresh.row.note], [0, 2, "講師有新的分享，本次重新整理回答，使用 1 次。今日尚可提問0次。"]);
  assert.match((await ask(w, "partner")).row.note!, /^此問題先前已有夥伴提問/, "後面的人又是免扣");
  // 後台：改過的答案就固定，問過的人看到的也跟著換；講師再有新的，列在「有新內容」等人看。
  const [x] = await bank(w);
  assert.deepEqual([x!.hits, x!.pinned, x!.fresh, x!.kind], [4, false, false, "person"]);
  const edit = await w.as("super").put<{ item: BankItem; undo: { id: string } }>(`/admin/ask/bank/${x!.id}`, { answer: "先約一位朋友喝咖啡。" });
  assert.deepEqual([edit.body.item.pinned, edit.body.item.answer], [true, "先約一位朋友喝咖啡。"]);
  assert.equal((await board(w, "partner2")).items.find((r) => r.id === one.row.id)!.answer, "先約一位朋友喝咖啡。");
  w.env.DB.raw.exec("DELETE FROM lesson_people WHERE lesson_id = 'l-n2' AND pos = 5");
  await w.renew();
  assert.equal((await ask(w, "super")).row.answer, "先約一位朋友喝咖啡。");
  assert.equal(w.texts.length, 2);
  const home = (await w.as("super").get<AskHome>("/admin/ask/home")).body;
  assert.deepEqual([home.todo.fresh, home.today], [1, { all: 5, free: 3, ai: 2 }]);
  assert.equal((await bank(w, "fresh")).length, 1);
  const seen = await w.as("super").put<{ item: BankItem }>(`/admin/ask/bank/${x!.id}`, { seen: true });
  assert.deepEqual([seen.body.item.fresh, (await bank(w, "fresh")).length], [false, 0]);
  const again = await w.as("super").post<{ item: BankItem; undo: { id: string } }>(`/admin/ask/bank/${x!.id}/again`, {});
  assert.deepEqual([again.status, again.body.item.pinned, w.texts.length], [200, false, 3]);
  await undo(w, "super", again);
  assert.equal((await bank(w))[0]!.answer, "先約一位朋友喝咖啡。");
  // 刪掉：上台者的清單不列，問的人自己還看得到；下一位重新回答。
  const gone = await w.as("super").del<{ undo: { id: string } }>(`/admin/ask/bank/${x!.id}`);
  assert.deepEqual([(await board(w, "partner")).items.every((r) => r.mine), (await board(w, "partner2")).items.length > 0], [true, true]);
  await undo(w, "super", gone);
  assert.ok((await board(w, "partner")).items.some((r) => !r.mine));
});

test("改錯字不重新回答；後台打開才會。關掉「重複使用」就每次都問 AI", async () => {
  const w = await start();
  await ask(w, "partner2");
  w.env.DB.raw.exec("UPDATE transcript_parts SET edited_at = '2026-12-28T01:00:00Z' WHERE part = 3");
  await ask(w, "newbie");
  assert.equal(w.texts.length, 1);
  await set(w, { typo: true });
  await ask(w, "newbie");
  assert.equal(w.texts.length, 2);
  await ask(w, "partner");
  assert.equal(w.texts.length, 2);
  await set(w, { reuse: false });
  const b = await board(w, "partner");
  assert.deepEqual(b.free, []);
  await ask(w, "super");
  assert.equal(w.texts.length, 3);
});

test("排除不能看的：看得到的不一樣，答案分開存，不會拿到別人那一份", async () => {
  const w = await start({ all: false });
  await talk(w, "l-new1", 10, ["新人第一步就是列名單，先寫一百個", "團隊的力量就是一起做"]);
  w.env.DB.raw.exec("INSERT OR IGNORE INTO lesson_people (lesson_id, person_id, role, pos) SELECT 'l-new1', person_id, role, 5 FROM lesson_people WHERE lesson_id = 'l-n1' AND pos = 0");
  w.env.DB.raw.exec("UPDATE courses SET min_rank = 'founders_diamond' WHERE id = 'c-new'");
  await w.renew();
  await ask(w, "super");
  await ask(w, "partner2");
  assert.equal(w.texts.length, 2);
  assert.deepEqual(w.all("SELECT scope = '' AS shared FROM ask_bank ORDER BY 1").map((r) => r["shared"]), [0, 1]);
  await ask(w, "newbie");
  assert.equal(w.texts.length, 2, "看得到一樣多的人共用");
});

test("接著聊的不存；建議的問題、打得清楚的一樣拿得到存好的", async () => {
  const w = await start();
  const first = await ask(w, "super");
  await ask(w, "super", "那要寫幾個人？", { follows: first.row.id });
  assert.equal(w.all("SELECT id FROM ask_bank").length, 1);
  const { starts } = await board(w, "super");
  const got = await ask(w, "super", starts[0]!, { follows: first.row.id });
  assert.equal(got.row.follows, null);
  assert.equal(w.all("SELECT id FROM ask_bank").length, 2);
  assert.equal((await ask(w, "newbie", starts[0]!, { follows: "x" })).left.left, 1);
});

test("敏感話題直接回固定的話；不能問的人一樣不能問；全站可以暫停", async () => {
  const w = await start();
  const x = await ask(w, "partner2", "做這個每個月收 入 多少？");
  assert.deepEqual([x.row.answer, x.row.fixed, x.row.note, x.left.left, w.texts.length], [ASK_RULES.fixed, true, "本次為固定回覆，不扣次數。", 1, 0]);
  assert.equal((await board(w, "partner")).items.length, 0, "固定回覆只有自己看得到，上台者也不列");
  assert.ok((await w.as("guest").post(at, { question: "收入多少？" })).status >= 400);
  await set(w, { on: false, offWhy: "整理中，明天再來" });
  const b = await board(w, "partner2");
  assert.deepEqual([b.open, b.why, (await w.as("partner2").post(at, { question: Q })).body.error.code], [false, "整理中，明天再來", "paused"]);
});

test("次數的幾種算法：存好的也扣、重新回答不扣、好問題獎勵", async () => {
  const w = await start({ chargeHit: true, chargeNew: false });
  await ask(w, "partner2");
  const hit = await ask(w, "newbie");
  assert.deepEqual([hit.left.left, hit.row.note], [0, "本次提問使用 1 次。今日尚可提問0次。"]);
  assert.equal((await w.as("newbie").post(at, { question: Q })).body.error.code, "used_up");
  w.env.DB.raw.exec("UPDATE ask_bank SET said = 'old'");
  assert.match((await ask(w, "newbie")).row.note!, /^講師有新的分享，本次重新整理回答，不扣次數/);
  await set(w, { chargeHit: false, gift: true });
  w.env.DB.raw.exec("UPDATE ask_bank SET used = 4");
  await ask(w, "partner");
  assert.equal((await board(w, "partner2")).left.left, 1, "問的問題被用滿五次，多送一次");
  assert.equal((await ask(w, "partner2", "再問一個新的問題？")).left.left, 0);
});

test("有沒有幫助、本人補充、收藏", async () => {
  const w = await start();
  const id = (await ask(w, "partner2")).row.bank!.id;
  for (const good of [false, false, true, false]) await w.as("partner2").put(`/ask/vote/${id}`, { good });
  await w.as("newbie").put(`/ask/vote/${id}`, { good: true });
  assert.deepEqual((await bank(w, "bad")).map((x) => [x.good, x.bad]), [[1, 1]]);
  assert.equal((await board(w, "partner2")).items[0]!.bank!.vote, false);
  await w.as("partner2").put(`/ask/vote/${id}`, { good: null });
  assert.equal((await bank(w, "bad")).length, 0);
  assert.equal((await w.as("partner2").put(`/ask/add/${id}`, { text: "我來補充" })).status, 403);
  const add = await w.as("partner").put<{ undo: { id: string } }>(`/ask/add/${id}`, { text: "名單先寫最熟的二十位。" });
  assert.equal(add.status, 200, "本人");
  assert.equal((await board(w, "partner2")).items[0]!.bank!.add, "名單先寫最熟的二十位。");
  await undo(w, "partner", add);
  assert.equal((await board(w, "partner2")).items[0]!.bank!.add, "");
  const row = (await ask(w, "newbie")).row;
  assert.deepEqual((await w.as("newbie").put(`/ask/keep/${row.id}`, { on: true, kind: "person", at: "p1" })).body, { kept: true });
  assert.equal((await w.as("newbie").put(`/ask/keep/${row.id}`, { on: true, kind: "course", at: "c-night" })).status, 404, "不是在那裡問的");
  const kept = (await w.as("newbie").get<{ items: KeptAsk[] }>("/ask/kept")).body.items;
  assert.deepEqual([kept.length, kept[0]!.question, kept[0]!.name.startsWith("AI "), kept[0]!.path], [1, Q, true, "/chat/ai/p1"]);
  assert.equal((await board(w, "newbie")).items[0]!.kept, true);
  await w.as("newbie").put(`/ask/keep/${row.id}`, { on: false });
  assert.equal((await w.as("newbie").get<{ items: KeptAsk[] }>("/ask/kept")).body.items.length, 0);
});

test("不給 AI 讀的課：找不到、問不到；設定整理成合法的", async () => {
  const w = await start();
  const course = w.one<{ c: string }>("SELECT course_id AS c FROM lessons WHERE id = 'l-n1'").c;
  await set(w, { skip: [course] });
  assert.equal((await board(w, "partner2")).reads, 0);
  assert.equal((await w.as("partner2").post("/ask/lesson/l-n1", { question: Q })).body.error.code, "no_text");
  const r = askRules({ on: "x", words: ["  收入 ", "收入", 3, ""], says: { hit: "  " }, fixed: "", skip: "x" });
  assert.deepEqual([r.on, r.words, r.says.hit, r.fixed, r.skip], [true, ["收入"], ASK_RULES.says.hit, ASK_RULES.fixed, []]);
  assert.equal(howSay("hit", r.says, null), "此問題先前已有夥伴提問，本次優惠，不扣次數。今日提問不限次數。");
  assert.equal(howSay("", r.says, 3), "");
});
