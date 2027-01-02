/** 切頭尾：AI 找切點存草稿、發布才切、不切、復原、看到哪裡跟著搬、影片換過就不算數。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type TrimList, countCells, firstCells } from "../src/shared.ts";
import { makeTrim } from "../src/domains/trims/store.ts";
import { speechWorld } from "./speech-world.ts";

type World = Awaited<ReturnType<typeof speechWorld>>;
const ID = "l-n1";
const SRC = "yt:demoVideo01";
/** 31 分鐘的影片：前 5 分鐘三兩句閒聊，5 分整開場，29 分半道別，之後又有人聊天。 */
const say = (part: number): [number, number, string][] =>
  part < 5 ? [[2, 4, "麥克風有聲音嗎。"]] : part === 5 ? [[0, 3, "大家早安，我是今天的主持人小美。"], [5, 9, "歡迎大家。"]] : part === 29 ? [[30, 34, "今天就到這裡，謝謝大家，再見。"]] : part === 30 ? [[40, 42, "你等一下去哪裡吃飯。"]] : [[1, 4, `這是第${part}段正式的內容。`], [10, 14, "大家一起學習。"]];
/** AI 看到哪一句就回哪一句的號碼。 */
const pick = (word: string, prompt: string): number => Number(new RegExp(`^(\\d+) .*${word}`, "m").exec(prompt)?.[1] ?? 0);
const answer = (prompt: string, system: string): string =>
  system.includes("第一次「對著所有人」") ? JSON.stringify({ why: "前面在試麥克風", line: pick("大家早安", prompt), sure: true }) : JSON.stringify({ why: "後面在約吃飯", line: pick("今天就到這裡", prompt), sure: true });

async function start(words?: (input: any) => string): Promise<World> {
  const w = await speechWorld({ words: words ?? ((i) => answer(i.messages.at(-1).content, i.messages[0].content)) });
  const db = w.env.DB.raw;
  db.prepare("INSERT OR REPLACE INTO transcripts (src, state, parts, have_json, created_at, updated_at, done_at) VALUES (?, 'done', 31, '[[0,30]]', '2026-12-01', '2026-12-01', '2026-12-01')").run(SRC);
  for (let n = 0; n < 31; n++) db.prepare("INSERT OR REPLACE INTO transcript_parts (src, part, lines_json, polished_at) VALUES (?, ?, ?, '-')").run(SRC, n, JSON.stringify(say(n)));
  await w.renew();
  return w;
}
const find = async (w: World, id = ID) => {
  const j = w.job();
  return makeTrim(j, (await j.catalog()).lessons.get(id)!);
};
const list = async (w: World, state = "wait") => (await w.as("super").get<TrimList>(`/admin/trims?state=${state}`)).body;
const range = (w: World) => w.one<{ a: number | null; b: number | null }>("SELECT start_sec AS a, end_sec AS b FROM lessons WHERE id = ?", ID);

test("AI 找到的只是草稿：教材沒有動；看得到切點前後的話", async () => {
  const w = await start();
  assert.equal(await find(w), "draft");
  assert.deepEqual(range(w), { a: null, b: null });
  const got = await list(w);
  assert.equal(got.waiting, 1);
  const r = got.items[0]!;
  assert.deepEqual([r.id, r.state, r.from, r.to, r.long], [ID, "draft", 297, 1777, 1860]);
  assert.deepEqual(r.start.said, { off: [[242, "麥克風有聲音嗎。"]], on: [[300, "大家早安，我是今天的主持人小美。"], [305, "歡迎大家。"]] });
  assert.deepEqual(r.end.said.off, [[1840, "你等一下去哪裡吃飯。"]].slice(0, r.end.said.off.length));
  assert.equal(r.end.said.on.at(-1)![1], "今天就到這裡，謝謝大家，再見。");
  assert.equal((await w.as("partner").get("/admin/trims")).status, 403);
});

test("發布才真的切；復原放回整支，草稿也回來；AI 不可以再動發布過的", async () => {
  const w = await start();
  await find(w);
  const s = w.as("super");
  const r = await s.post(`/admin/trims/${ID}`, { from: 300.04, to: 1777, why: "talk" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(range(w), { a: 300, b: 1777 });
  const done = await list(w, "done");
  assert.deepEqual([done.waiting, done.items[0]!.from, done.items[0]!.to, done.items[0]!.start.at], [0, 300, 1777, 297]);
  assert.deepEqual(w.one("SELECT state, set_from, set_to, why FROM trims WHERE lesson_id = ?", ID), { state: "done", set_from: 300, set_to: 1777, why: "talk" });
  assert.equal(await find(w), null, "切過的不會再找");
  // 發布以後再調一次
  assert.equal((await s.post(`/admin/trims/${ID}`, { from: 295, to: 1860 })).status, 200);
  assert.deepEqual(range(w), { a: 295, b: null });
  // 第一次的復原已經不算數
  assert.equal((await s.post(`/undo/${r.body.undo.id}`)).status, 409);
  const back = await s.post(`/admin/trims/${ID}/keep`);
  assert.deepEqual(range(w), { a: null, b: null });
  assert.equal((await s.post(`/undo/${back.body.undo.id}`)).status, 200);
  assert.deepEqual(range(w), { a: 295, b: null });
  assert.equal(w.one<{ state: string }>("SELECT state FROM trims WHERE lesson_id = ?", ID).state, "done");
});
test("復原發布：教材和草稿都回到原本的樣子", async () => {
  const w = await start();
  await find(w);
  const r = await w.as("super").post(`/admin/trims/${ID}`, { from: 297, to: 1777 });
  assert.equal((await w.as("super").post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.deepEqual(range(w), { a: null, b: null });
  assert.equal((await list(w)).items[0]!.state, "draft");
});
test("不切：記下來，AI 不再找；可以復原", async () => {
  const w = await start();
  await find(w);
  const r = await w.as("super").post(`/admin/trims/${ID}/keep`);
  assert.equal(r.status, 200);
  assert.deepEqual([(await list(w)).waiting, (await list(w, "keep")).items[0]!.state], [0, "keep"]);
  assert.equal(await find(w), null);
  await w.as("super").post(`/undo/${r.body.undo.id}`);
  assert.equal((await list(w)).waiting, 1);
});
test("亂填的範圍不收；頭尾都沒切請按不切", async () => {
  const w = await start();
  await find(w);
  for (const body of [{ from: 300, to: 310 }, { from: -1, to: 900 }, { from: 0, to: 9999 }, { from: "x", to: 900 }, {}, { from: 0, to: 1860 }]) assert.equal((await w.as("super").post(`/admin/trims/${ID}`, body)).status, 400, JSON.stringify(body));
  assert.equal((await w.as("super").post("/admin/trims/nothing", { from: 1, to: 900 })).status, 404);
  assert.deepEqual(range(w), { a: null, b: null });
});
test("AI 沒把握、亂回答：標成請他看，不會自己帶進切點", async () => {
  const w = await start((i) => JSON.stringify(i.messages[0].content.includes("第一次「對著所有人」") ? { why: "分不出來", line: pick("大家早安", i.messages.at(-1).content), sure: false } : { why: "", line: 99999, sure: true }));
  assert.equal(await find(w), "ask");
  const r = (await list(w)).items[0]!;
  assert.deepEqual([r.from, r.to, r.start.found, r.start.at, r.end.found, r.end.at], [0, 1860, "unsure", 297, "unsure", null]);
  assert.equal(r.start.said.on[0]![1], "大家早安，我是今天的主持人小美。", "還是給他看 AI 猜的地方");
});
test("影片換過、已經在別的地方切過：草稿不算數", async () => {
  const w = await start();
  await find(w);
  w.env.DB.raw.prepare("UPDATE lessons SET start_sec = 10 WHERE id = ?").run(ID);
  await w.renew();
  assert.deepEqual([(await list(w)).waiting, (await list(w)).items.length], [0, 0]);
  assert.equal((await w.as("super").post(`/admin/trims/${ID}`, { from: 297, to: 1777 })).status, 409);
});
test("切掉開頭以後，大家看到哪裡、看過哪幾格跟著搬；看完的還是看完", async () => {
  const w = await start();
  await find(w);
  const play = w.one<{ p: string }>("SELECT play_id AS p FROM lessons WHERE id = ?", ID).p;
  const course = w.one<{ c: string }>("SELECT course_id AS c FROM lessons WHERE id = ?", ID).c;
  const db = w.env.WATCH.raw;
  const put = db.prepare("INSERT OR REPLACE INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, '2026-12-01', '2026-12-01')");
  put.run("t-half", play, ID, course, firstCells(50), 50, 900, 930, null);
  put.run("t-all", play, ID, course, firstCells(100), 100, 1850, 1860, "2026-12-02");
  put.run("t-front", play, ID, course, firstCells(5), 5, 90, 93, null);
  await w.as("super").post(`/admin/trims/${ID}`, { from: 300, to: 1780 });
  const at = (m: string) => db.prepare("SELECT cells, pct, pos_sec AS pos, seconds, done_at AS done FROM watch WHERE member_id = ? AND play_id = ?").get(m, play) as { cells: string; pct: number; pos: number; seconds: number; done: string | null };
  // 看到 930 秒＝新的第 630 秒，佔 1480 秒的四成二左右
  assert.deepEqual([at("t-half").pos, at("t-half").seconds], [600, 930]);
  assert.ok(Math.abs(at("t-half").pct - 43) <= 1, String(at("t-half").pct));
  assert.equal(countCells(at("t-half").cells), at("t-half").pct);
  assert.deepEqual([at("t-all").pct, at("t-all").pos, at("t-all").done], [100, 1480, "2026-12-02"]);
  assert.deepEqual([at("t-front").pct, at("t-front").pos], [0, 0]);
});
