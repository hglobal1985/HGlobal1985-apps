/**
 * 鈴鐺那一頁移除以後（杜杜龍 2026-12-27）：所有的通知都在聊天的三位 AI助理那裡。
 * 每一則在剛好一位那裡、數字加得起來、打開就消、別位的不會跟著變成看過。
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { NOTICE_HELPERS, NOTICE_TYPES, type NoticeTypeDef, helperOf, newsOf, noticeDef } from "../../../packages/shared/src/index.ts";
import { noticeHome } from "../src/domains/notices/helper.ts";
import { fakeOutside } from "../dev/outside.ts";
import { flushPushes } from "../src/domains/notices/push.ts";
import { Job } from "../src/kernel/jobs.ts";
import { world } from "./world.ts";

const TYPES = Object.keys(NOTICE_TYPES);
const SHOWN = TYPES.filter((k) => !(noticeDef(k) as NoticeTypeDef).hidden);
async function start() {
  const o = await fakeOutside();
  const w = await world({ env: o.env as object });
  w.env.DB.raw.prepare("INSERT INTO settings (key, value_json, ver, updated_at) VALUES ('notices', ?, 1, '2026-01-01')").run(JSON.stringify({ quietFrom: 0, quietTo: 0, nightFrom: 0 }));
  const add = w.env.DB.raw.prepare("INSERT INTO notices (id, member_id, type, title, created_at, push_state) VALUES (?, 'partner', ?, ?, ?, ?)");
  let n = 0;
  const put = (type: string, at = new Date(Date.parse("2026-12-20T00:00:00Z") + n * 1000).toISOString(), push = "done") => void add.run(`x${++n}`, type, `${type}・第 ${n} 則`, at, push);
  const me = w.as("partner");
  const page = async (h: string, after = "") => (await me.get(`/notices?helper=${h}&after=${encodeURIComponent(after)}`)).body as { items: { type: string; at: string; title: string }[]; next: string | null; unread: number };
  const pulse = async () => (await me.get("/notices/pulse")).body as { n: number; chat: number; last: { link: string } | null };
  /** 聊天首頁三位旁邊的數字。 */
  const rows = async () => Object.fromEntries(((await me.get("/chat")).body.top.helpers as { key: string; unread: number }[]).map((x) => [x.key, x.unread])) as Record<string, number>;
  return Object.assign(w, { o, put, me, page, pulse, rows });
}

test("每一種通知都在剛好一位那裡看得到，不漏、不重複；沒登記過的舊種類也有人收", async () => {
  const w = await start();
  for (const t of [...TYPES, "以前的種類"]) w.put(t);
  const seen: string[] = [];
  for (const h of NOTICE_HELPERS) {
    const got = (await w.page(h)).items.map((x) => x.type);
    assert.ok(got.every((t) => helperOf(t) === h), `${h} 那裡有別人的`);
    seen.push(...got);
  }
  assert.deepEqual(seen.sort(), [...SHOWN, "以前的種類"].sort());
  assert.ok(!seen.includes("task"), "早上的待辦提醒只負責響，待辦本身就在同一頁");
});

test("三位的數字加起來＝主選單「聊天」＝手機桌面圖示；打開一位只有他的消掉，超過一頁的舊通知也一起消", async () => {
  const w = await start();
  for (let i = 0; i < 35; i++) w.put("order");
  for (const t of ["comment", "comment", "channel_new", "以前的種類", "task"]) w.put(t);
  w.env.DB.raw.prepare("INSERT INTO line_binds (line_id, member_id, created_at) VALUES ('U1', 'partner', '2026-01-01')").run();
  w.env.CHAT.raw.prepare("INSERT INTO chat_line_log (line_user_id, dir, body, at) VALUES ('U1', 'out', '存好了 https://learn.hglobal1985.com/f/2', ?)").run(new Date().toISOString());
  assert.deepEqual(await w.rows(), { comment: 2, task: 36, line: 2 });
  const p = await w.pulse();
  assert.deepEqual([newsOf(p), p.n], [40, 39]);
  const first = await w.page("task");
  assert.deepEqual([first.items.length, first.unread], [30, 36]);
  // 打開「報名與審核」：看得到的最新一則為止都算看過；打開以後才來的不算。
  await w.me.post("/notices/read", { helper: "task", until: first.items[0]!.at });
  w.put("order", "2026-12-21T00:00:00.000Z");
  assert.deepEqual(await w.rows(), { comment: 2, task: 1, line: 2 }, "別位的不可以跟著變成看過");
  assert.equal(newsOf(await w.pulse()), 5);
  await w.me.post("/notices/read", { helper: "line", until: "9" });
  await w.me.get("/chat/line");
  await w.drain();
  assert.deepEqual(await w.rows(), { comment: 2, task: 1, line: 0 });
  assert.equal(newsOf(await w.pulse()), 3);
  // 手機通知帶的數字（主畫面圖示）也是同一個。
  await w.me.post("/push/devices", await w.o.device(1), { "user-agent": "Mozilla/5.0 (Linux; Android 15) Chrome/130" });
  w.put("comment", new Date().toISOString(), "wait");
  w.env.DB.raw.prepare("UPDATE notices SET push_at = created_at WHERE push_state = 'wait'").run();
  await flushPushes(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5));
  assert.deepEqual([w.o.pushes[0]!.unread, w.o.pushes[0]!.link], [newsOf(await w.pulse()), "/chat/comment"]);
});

test("沒有寫要去哪裡的，點了到他那位 AI助理；好幾位的合成一則，就到聊天首頁", async () => {
  assert.deepEqual([noticeHome(["order"]), noticeHome(["comment", "locker_comment"]), noticeHome(["channel_new"]), noticeHome(["order", "comment"]), noticeHome(["以前的種類"])], ["/chat/task", "/chat/comment", "/chat/line", "/chat", "/chat/task"]);
  const w = await start();
  w.put("comment");
  assert.equal((await w.pulse()).last!.link, "/chat/comment");
});

test("標成看過：要說清楚是哪一位、到什麼時候；別人的動不到", async () => {
  const w = await start();
  w.put("order");
  for (const body of [{ helper: "abc", until: "9" }, { helper: "task" }, { helper: "task", until: 1 }]) assert.equal((await w.me.post("/notices/read", body)).status, 400);
  await w.as("consumer").post("/notices/read", { helper: "task", until: "9" });
  assert.equal((await w.pulse()).n, 1);
});

test("2026-12-27 以前的 App 還開著：舊的問法照樣回得到、照樣標得掉", async () => {
  const w = await start();
  for (const t of ["order", "comment", "channel_new"]) w.put(t);
  const types = async (q: string) => ((await w.me.get(`/notices${q}`)).body.items as { type: string }[]).map((x) => x.type);
  assert.deepEqual([await types(""), await types("?group=comment"), await types("?group=others")], [["channel_new", "comment", "order"], ["comment"], ["order"]]);
  assert.equal((await w.me.post("/notices/read", { ids: ["x1"] })).body.unread, 2);
});
