/** 管理中心：今天、三種身分看得到什麼、設定的修改紀錄與還原。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { Domain } from "../src/kernel/domain.ts";
import { enqueue } from "../src/kernel/jobs.ts";
import { Job } from "../src/kernel/jobs.ts";
import { type World, world } from "./world.ts";

const todo = (id: string, title: string) => ({ id: `t:${id}`, kind: "t", title, at: "2026-12-25T00:00:00Z", buttons: [{ label: "通過", path: `/x/${id}`, tone: "main" as const }] });
const demo: Domain = {
  name: "demo", tables: {},
  todos: [
    { kind: "t", label: "報名待審核", unit: "筆", mine: async (c) => (c.me.roles.length ? { n: 2, items: [todo("1", "林示範 想報名《新人第一課》"), todo("2", "王範例 想報名《夜間班》")] } : { n: 0, items: [] }), waiting: async () => [] },
    { kind: "bad", label: "留言檢舉", unit: "則", mine: async () => Promise.reject(new Error("壞掉了")), waiting: async () => [] },
  ],
  watches: [{ kind: "disk", group: "quota", label: "空間快滿了", desc: "用了八成", link: "/admin/storage", title: () => "空間快滿了", run: async () => [{ k: "now", label: "已用 82%" }] }],
  jobs: {
    "demo.slow": { label: "影片轉文字", lane: "heavy", maxTries: 1, run: async (_j, p: { again?: boolean }) => (p?.again ? { again: 60, note: "做到第 3 分鐘" } : undefined) },
    "demo.fast": { label: "發通知", lane: "fast", maxTries: 1, run: async () => undefined },
  },
};
const jobOf = (w: World) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);

test("今天：要決定的事、壞掉的那一種只少那一段、主動提醒、正在幫你做的事做到幾分之幾", async () => {
  const w = await world({ more: [demo] });
  for (let i = 0; i < 4; i++) await enqueue(jobOf(w), { kind: "demo.slow", key: `slow${i}`, payload: { again: i === 3 } });
  await enqueue(jobOf(w), { kind: "demo.fast", key: "fast", delay: 600 });
  await w.drain(true);
  await w.as("super").post("/admin/watches");
  const r = await w.as("super").get("/admin/today");
  assert.equal(r.status, 200);
  assert.deepEqual([r.body.n, r.body.groups[0].items[0].title, r.body.down], [3, "林示範 想報名《新人第一課》", ["留言檢舉"]], "第三件是還沒上傳的課表，不急的排後面");
  assert.deepEqual(r.body.alerts.map((x: any) => [x.kind, x.note]), [["disk", "已用 82%"]]);
  assert.deepEqual(r.body.doing.map((x: any) => [x.label, x.done, x.total, x.note]), [["影片轉文字", 3, 4, "做到第 3 分鐘"]], "發通知這種幾秒就好的不列");
  assert.deepEqual([r.body.site.openSec, typeof r.body.site.errors], [null, "number"]);
  // 會長看得到自己要處理的，看不到主動提醒和網站狀態；一般會員不能進來
  const p = await w.as("president").get("/admin/today");
  assert.deepEqual([p.body.n, p.body.alerts, p.body.site], [2, [], null]);
  for (const who of ["partner", "outsider", "guest"]) assert.notEqual((await w.as(who).get("/admin/today")).status, 200, who);
  w.down();
  assert.equal((await w.as("super").get("/admin/today")).status, 503, "會員中心沒回答時是「暫時不知道」，不是沒有權限");
});

test("四種身分：打開就有整份目錄，存了全站生效；別人先改過會擋；修改紀錄看得到改了什麼、還原得回去", async () => {
  const w = await world();
  const me = w.as("super");
  const a = (await me.get("/admin/audience")).body;
  assert.ok(a.book.courses.length && a.book.lessons.length && a.book.bands.length && a.book.tags.length);
  assert.ok(a.book.lessons.every((l: any) => a.book.courses[l.c]), "每一筆教材都找得到自己的課");
  const band = a.book.bands.find((b: any) => b.key.startsWith("series:") && b.n);
  const next = structuredClone(a.audience);
  next.consumer.bands[band.key] = true;
  next.consumer.topics["不存在的種類"] = false;
  const saved = await me.put("/admin/audience", { audience: next, topics: a.topics, ver: a.ver });
  assert.equal(saved.status, 200);
  assert.ok(saved.body.impact.consumer.more >= 1);
  assert.deepEqual([saved.body.impact.partner, saved.body.impact.outsider], [{ more: 0, less: 0 }, { more: 0, less: 0 }]);
  const now = (await me.get("/admin/audience")).body;
  assert.deepEqual([now.audience.consumer.bands[band.key], now.audience.consumer.topics], [true, {}], "已經沒有的內容種類不留著");
  assert.equal((await me.put("/admin/audience", { audience: next, topics: a.topics, ver: a.ver })).status, 409, "拿舊的版本來存會擋");
  const log = (await me.get("/admin/settings/audience/log")).body.items;
  assert.deepEqual(log.map((x: any) => [x.text, x.now]), [[`安麗會員消費者：看得到「${band.title}」`, true], ["原本的設定", false]]);
  assert.equal((await me.post("/admin/settings/audience/back", { id: log[1].id })).status, 200);
  assert.equal((await me.get("/admin/audience")).body.audience.consumer.bands[band.key], undefined);
  // 還原本身也可以復原
  const again = (await me.get("/admin/settings/audience/log")).body.items;
  assert.deepEqual([again.length, again[0].text, again[0].now], [3, "還原到原本的設定", true]);
  assert.equal((await w.as("secretary").get("/admin/audience")).status, 403);
  assert.equal((await w.as("secretary").get("/admin/settings/audience/log")).status, 403);
});

test("一般設定：讀、存、復原；別頁的職務進不來；沒登記的項目讀不到", async () => {
  const w = await world();
  const me = w.as("super");
  const s = (await me.get("/admin/settings/share")).body;
  const r = await me.put("/admin/settings/share", { change: { lead: "新的開頭" }, ver: s.ver });
  assert.deepEqual([r.status, r.body.value.lead, r.body.value.line], [200, "新的開頭", s.value.line]);
  assert.equal((await me.post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.equal((await me.get("/admin/settings/share")).body.value.lead, s.value.lead);
  assert.equal((await w.as("president").get("/admin/settings/share")).status, 403);
  assert.equal((await w.as("secretary").get("/admin/settings/quotes")).status, 200);
  assert.equal((await me.get("/admin/settings/notices")).status, 404);
});
test("後台找人：名字、編號都找得到；沒註冊的要另外說才有；不是超級管理員不能用", async () => {
  const w = await world();
  const boss = w.as("super");
  const find = async (q: string) => (await boss.get(`/admin/people?${q}`)).body.items as { id: string; name: string; center: string }[];
  assert.ok((await find("q=" + encodeURIComponent("會長"))).some((x) => x.id === "president" && x.center));
  assert.deepEqual((await find("ids=partner")).map((x) => x.id), ["partner"]);
  assert.deepEqual(await find("q="), []);
  const off = w.cards.find((x) => !x.registered);
  if (off) {
    assert.equal((await find(`ids=${off.id}`)).length, 0);
    assert.equal((await find(`ids=${off.id}&all=1`)).length, 1);
  }
  assert.equal((await w.as("secretary").get("/admin/people?q=a")).status, 403);
});
test("說一句話：常用的說法不花 AI；讀不懂的才問，回來不認得的對象一律丟掉；額度用完說得出原因", async () => {
  let asked = "";
  let answer: unknown = { reply: "非安麗會員的公益改成 20 支", ops: [{ who: ["outsider"], target: "char", do: "set", n: 20 }, { who: ["outsider"], target: "沒有這一色", do: "off" }] };
  const w = await world({ env: { AI: { run: async (_m: string, input: { messages: { content: string }[] }) => ((asked = input.messages.at(-1)!.content), { response: JSON.stringify(answer), usage: { prompt_tokens: 900, completion_tokens: 60 } }) } } as never });
  const page = (await w.as("super").get("/admin/audience")).body;
  const say = (text: string) => w.as("super").post("/admin/audience/say", { text, who: "outsider", audience: page.audience, topics: page.topics, said: ["培訓少一點"] });
  const easy = await say("公益多一點");
  assert.equal(easy.body.ops.length, 1);
  assert.equal(asked, "");
  const hard = await say("想讓剛認識我們的人多看到一些做善事的暖心內容");
  assert.equal(hard.status, 200, JSON.stringify(hard.body));
  assert.deepEqual(hard.body.ops, [{ who: ["outsider"], target: "char", do: { n: 20 } }]);
  assert.match(asked, /前面說過：「培訓少一點」/);
  assert.match(asked, /目前身分：outsider/);
  answer = { reply: "", ops: [] };
  assert.match((await say("嗯嗯啊啊不知道怎麼講才好")).body.reply, /聽不太懂/);
  w.env.DB.raw.exec("INSERT INTO ai_usage (day, neurons, paid) SELECT day, 999999, 0 FROM ai_usage WHERE 1 ON CONFLICT DO UPDATE SET neurons = 999999");
  const full = await say("想讓剛認識我們的人多看到一些做善事的暖心內容");
  assert.equal(full.status, 503);
  assert.match(full.body.error.message, /常用的說法不用 AI/);
  assert.equal((await w.as("secretary").post("/admin/audience/say", { text: "公益多一點", who: "outsider" })).status, 403);
});
