/** AI 出題：每一堂至少幾題、開關沒開不花錢、給會員看的照哪一堂分好；後台找、改、加、刪、再出幾題。AI 是假的。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ASK_STARTS, type AskBoard, type AskQHome, type AskQPerson } from "../src/shared.ts";
import { makeStarts } from "../src/domains/ask/starts.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { talk } from "./ask-world.ts";
import { speechWorld } from "./speech-world.ts";

const NUM = "一二三四五六七八九十";
/** 假的 AI：每次回 n 題，題目每次都不一樣。 */
const many = (n: number, tag: string) => JSON.stringify({ list: Array.from({ length: n }, (_, i) => ({ q: `${tag}第${NUM[i]}步要怎麼做？`, at: [[1, 12 - i]] })) });
async function world() {
  const real = net.fetch;
  const ai = { say: (_: string): string => "看不懂", n: 0, last: "" };
  const w = await speechWorld({ claude: (p) => (ai.n++, (ai.last = p), ai.say(p)) });
  await talk(w, "l-n1", 31);
  await w.renew();
  const go = async (days = 0) => {
    const ms = Date.now() + days * 86_400_000;
    await makeStarts(Object.assign(new Job({ ...w.env }, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5), { ms, now: new Date(ms).toISOString() }));
    await w.renew();
  };
  const set = async (change: object) => {
    assert.equal((await w.as("super").put("/admin/settings/ask", { change })).status, 200);
    await w.renew();
  };
  const board = async (who: "partner2" | "guest" | "super" = "partner2") => (await w.as(who).get<AskBoard>("/ask/person/p1")).body;
  const qs = async (who: "partner2" | "guest" | "super" = "partner2") => (await board(who)).bag!.list.map((x) => x.q);
  return { w, ai, go, set, board, qs, end: () => void (net.fetch = real) };
}

test("AI 出題：開關沒開不花錢；打開以後一堂出到夠為止、夠了不再出；出不成功的隔一陣子再試，最多三次", async () => {
  const { w, ai, go, set, qs, end } = await world();
  try {
    await go();
    assert.equal(ai.n, 0, "沒打開不可以花錢");
    const home = async () => (await w.as("super").get<AskQHome>("/admin/ask/qs")).body;
    const before = await home();
    assert.deepEqual([before.lack.talks, before.lack.qs, before.all.qs], [before.all.talks, before.all.talks * 10, 0]);
    assert.ok(before.usd > 0 && before.usd < before.all.talks * 0.05, `估計 ${before.usd}`);
    assert.equal((await w.as("partner2").get("/admin/ask/qs")).status, 403);
    // 一直回看不懂的：剛試過的先不試，三次就停。
    await set({ makes: true });
    await go();
    await go();
    assert.deepEqual([ai.n, await qs()], [1, [...ASK_STARTS.person]], "還沒有自己的題目，用一般的補到三題");
    for (const d of [2, 4, 6, 8]) await go(d);
    assert.equal(ai.n, 3);
    assert.equal((await home()).lack.done, 1);
    // 第一次只出 6 題（太短的、重複的、會犯規的、編號不存在的都不算），還不夠就再出一次；夠了就停。
    w.env.DB.raw.exec("DELETE FROM ask_made");
    ai.say = () => JSON.stringify({ list: [...JSON.parse(many(6, "约人")).list, { q: "產品能治療糖尿病嗎？", at: [[1, 20]] }, { q: "根本沒有講的事？", at: [[900, 999]] }, { q: "短？", at: [[1, 20]] }, { q: 5 }] });
    await go(20);
    assert.equal((await qs()).length, 6);
    assert.match((await qs())[0]!, /^約人第一步/, "簡體換成繁體、講得多的在前面");
    ai.say = () => many(6, "名單");
    await go(21);
    assert.match(ai.last, /約人第一步/, "已經有的要告訴 AI，不要再寫一樣的");
    assert.equal((await qs()).length, 12);
    const was = ai.n;
    await go(25);
    assert.equal(ai.n, was, "夠了就不再出");
    // 最少的題數調高：不夠的再出。
    await set({ least: 15 });
    ai.say = () => many(5, "跟進");
    await go(26);
    assert.equal((await qs()).length, 17);
    assert.equal((await w.as("super").put("/admin/settings/ask", { change: { least: 999 } })).status, 200);
    assert.equal((await w.as("super").get<{ value: { least: number } }>("/admin/settings/ask")).body.value.least, 30, "太多的調回上限");
  } finally {
    end();
  }
});

test("給會員看的題目：照哪一堂分好、問過的拿掉、打不開的那一堂不給、碰到敏感話題的不給", async () => {
  const { w, ai, go, set, board, qs, end } = await world();
  try {
    await set({ makes: true });
    ai.say = () => many(10, "約人");
    await go();
    const b = await board();
    assert.deepEqual([b.bag!.groups.length, b.bag!.list.length, b.starts.length], [1, 10, 5]);
    assert.ok(b.bag!.groups[0]!.title && b.bag!.groups[0]!.sub);
    assert.equal((await w.as("partner2").get<AskBoard>("/ask/person/p1?after=2020-01-01")).body.bag, undefined, "看更早的不用再給一次");
    assert.equal((await w.as("partner2").get<AskBoard>("/ask/lesson/l-n1")).body.bag, undefined);
    // 沒回答成功的不算問過；別人問的不影響我。
    const put = w.env.DB.raw.prepare("INSERT INTO asks (id, kind, target_id, member_id, question, state, at) VALUES (?, 'person', 'p1', ?, ?, ?, ?)");
    put.run("s1", "partner2", "約人第一步要怎麼做", "done", "2026-12-01T00:00:00Z");
    put.run("s2", "partner2", "約人第二步要怎麼做？", "failed", "2026-12-01T00:00:01Z");
    put.run("s3", "newbie", "約人第三步要怎麼做？", "done", "2026-12-01T00:00:02Z");
    assert.deepEqual([(await qs()).length, (await qs())[0]], [9, "約人第二步要怎麼做？"]);
    assert.equal((await qs("guest")).length, 10, "不能看的也讀：題目每個人一樣");
    await set({ all: false });
    assert.deepEqual(await qs("guest"), [], "後台改成「排除」：他打不開的那一場講的不給");
    await set({ all: true, words: ["第五步"] });
    assert.ok(!(await qs()).some((q) => q.includes("第五步")));
  } finally {
    end();
  }
});

test("後台：找得到每一位的題目，自己加、改、刪都可以復原；刪掉的 AI 不會再出；再出幾題自己按", async () => {
  const { w, ai, go, set, qs, end } = await world();
  try {
    await set({ makes: true });
    ai.say = () => many(10, "約人");
    await go();
    const boss = w.as("super");
    const page = async () => (await boss.get<AskQPerson>("/admin/ask/qs/person/p1")).body;
    const undo = async (x: { body: { undo?: { id: string } } }) => {
      assert.equal((await boss.post(`/undo/${x.body.undo!.id}`, {})).status, 200);
      await w.renew();
    };
    const p = await page();
    const mine = p.talks.find((x) => x.qs === 10)!;
    assert.deepEqual([p.items.length, p.items.every((x) => x.ai), mine.state], [10, true, "ok"]);
    // 加：不分哪一堂的排最前面；重複、太短、太長、敏感的不收。
    assert.equal((await boss.post("/admin/ask/qs/person/p1", { q: "第一次分享緊張怎麼辦？" })).status, 200);
    assert.equal((await qs())[0], "第一次分享緊張怎麼辦？");
    for (const [q, status] of [["第一次分享緊張怎麼辦", 409], ["嗨？", 400], ["字".repeat(41), 400], ["收入多少才算穩定？", 400]] as const) assert.equal((await boss.post("/admin/ask/qs/person/p1", { q })).status, status, q);
    assert.equal((await boss.post("/admin/ask/qs/person/p1", { q: "放在別人那一堂的？", play: "沒有這一堂" })).status, 400);
    // 改、復原。
    const it = p.items[0]!;
    const did = await boss.put(`/admin/ask/qs/${it.id}`, { q: "怎麼開口約老同學？" });
    assert.ok((await qs()).includes("怎麼開口約老同學？") && !(await qs()).includes(it.q));
    assert.equal((await page()).items.find((x) => x.id === it.id)!.ai, false, "改過的看得出來");
    await undo(did);
    assert.ok((await qs()).includes(it.q));
    // 刪：馬上看不到；AI 又出一樣的也不會回來；可以復原；自己打一樣的也加得回來。
    const gone = await boss.del(`/admin/ask/qs/${it.id}`);
    assert.ok(!(await qs()).includes(it.q));
    assert.equal((await boss.post("/admin/ask/qs/make", { person: "p1", play: mine.id })).status, 409, "一題都沒多");
    assert.match(ai.last, new RegExp(it.q));
    await undo(gone);
    assert.ok((await qs()).includes(it.q));
    await boss.del(`/admin/ask/qs/${it.id}`);
    const back = await boss.post("/admin/ask/qs/person/p1", { q: it.q });
    assert.ok((await qs()).includes(it.q));
    await undo(back);
    assert.ok(!(await qs()).includes(it.q));
    // 再出幾題：自己按的，總開關沒開也可以。
    await set({ makes: false });
    ai.say = () => many(4, "名單");
    const more = await boss.post<{ n: number }>("/admin/ask/qs/make", { person: "p1", play: mine.id });
    assert.deepEqual([more.status, more.body.n], [200, 4]);
    for (const at of ["/admin/ask/qs", "/admin/ask/qs/person/p1"]) assert.equal((await w.as("partner").get(at)).status, 403);
    assert.equal((await w.as("partner").post("/admin/ask/qs/person/p1", { q: "我也想加一題？" })).status, 403);
  } finally {
    end();
  }
});

test("以前整理好的建議問題搬到新的表，不用再出一次", async () => {
  const w = await speechWorld({});
  w.env.DB.raw.exec("DELETE FROM ask_qs");
  w.env.DB.raw.prepare("INSERT INTO ask_starts (person_id, said, list_json, tries, at) VALUES ('p1', 'x', ?, 0, '2026-12-28')").run(JSON.stringify([{ q: "怎麼開口約朋友？", play: "a" }, { q: "名單要寫幾個？", play: "b" }]));
  const sql = readFileSync(new URL("../migrations/0418_ask_qs.sql", import.meta.url), "utf8");
  w.env.DB.raw.exec(sql.slice(sql.indexOf("INSERT OR IGNORE")));
  assert.deepEqual(w.all("SELECT play, q, word, ai FROM ask_qs ORDER BY size DESC").map((x) => Object.values(x)), [["a", "怎麼開口約朋友？", "怎麼開口約朋友", 1], ["b", "名單要寫幾個？", "名單要寫幾個", 1]]);
});
