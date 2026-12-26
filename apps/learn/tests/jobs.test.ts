/** 背景工作和排程：不重複排、會重試、會停、做到一半被關掉會接著做。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Every, slotOf } from "../src/kernel/cron.ts";
import type { Domain } from "../src/kernel/domain.ts";
import { type Jobs, enqueue } from "../src/kernel/jobs.ts";
import { get, post } from "../src/kernel/router.ts";
import { type World, world } from "./world.ts";

const log: string[] = [];
let boom = 0;
const jobs: Jobs = {
  "t.ok": { label: "測試", lane: "fast", maxTries: 3, run: async (_j, p: { n: number }) => void log.push(`ok${p.n}`) },
  "t.boom": { label: "會壞的", lane: "heavy", maxTries: 2, run: async () => { boom++; throw new Error("壞了"); } },
  "t.long": { label: "分段做", lane: "heavy", maxTries: 1, run: async (j) => { log.push(`long${j.tries}`); return log.length < 3 ? { again: 1, note: "還沒做完" } : { note: "做完了" }; } },
  "t.guard": { label: "會花錢的", lane: "heavy", maxTries: 1, run: async (j) => { await j.guard(); log.push("花錢"); } },
  "t.guard2": { label: "會花錢的（登記時就寫）", lane: "heavy", maxTries: 1, guard: true, run: async () => void log.push("花錢2") },
};
const probe: Domain = {
  name: "probe", tables: {}, jobs,
  crons: [
    { name: "t.min", label: "每分鐘", every: "1m", run: async () => void log.push("min") },
    { name: "t.day", label: "每天", every: "daily@04:10", run: async () => void log.push("day") },
    { name: "t.bad", label: "壞的", every: "1m", run: async () => { throw new Error("排程壞了"); } },
  ],
  routes: [post("/t/add/:kind/:key", "member", async (c) => (await enqueue(c, { kind: c.params.kind!, key: c.params.key, payload: await c.body() }), { ok: true })), get("/t/x", "open", () => ({}))],
};
const start = async (o = {}) => { log.length = 0; boom = 0; return world({ more: [probe], ...o }); };
const add = (w: World, kind: string, key: string, body = {}) => w.as("partner").post(`/t/add/${kind}/${key}`, body);
/** 假裝時間到了。 */
const due = (w: World) => w.env.DB.raw.exec("UPDATE jobs SET run_at = '2020-01-01T00:00:00.000Z' WHERE status = 'wait'");

test("同一件事不會排兩次，只做最後一次的內容", async () => {
  const w = await start();
  await add(w, "t.ok", "same", { n: 1 });
  await add(w, "t.ok", "same", { n: 2 });
  assert.equal(w.all("SELECT * FROM jobs").length, 1);
  await w.drain(true);
  assert.deepEqual(log, ["ok2"]);
  assert.equal(w.one("SELECT status FROM jobs").status, "done");
});
test("失敗會重試，用完就停在失敗，留下原因", async () => {
  const w = await start();
  await add(w, "t.boom", "b");
  await w.drain(true);
  assert.deepEqual([w.one("SELECT status, tries, note FROM jobs").status, boom], ["wait", 1]);
  due(w);
  await w.app.scheduled(w.env, w.exec);
  await w.drain(true);
  const j = w.one("SELECT status, note FROM jobs");
  assert.deepEqual([j.status, j.note, boom], ["fail", "壞了", 2]);
  due(w);
  await w.app.scheduled(w.env, w.exec);
  await w.drain(true);
  assert.equal(boom, 2, "失敗停住以後不會自己再試");
  assert.equal(w.one("SELECT src FROM errors WHERE src LIKE '工作%'").src, "工作 t.boom");
});
test("分段做：還沒做完就接著做，不算重試", async () => {
  const w = await start();
  await add(w, "t.long", "l");
  for (let i = 0; i < 4; i++) {
    await w.drain(true);
    due(w);
    await w.app.scheduled(w.env, w.exec);
  }
  await w.drain(true);
  assert.deepEqual(log.filter((x) => x.startsWith("long")), ["long1", "long1", "long1"].slice(0, log.filter((x) => x.startsWith("long")).length));
  assert.deepEqual([w.one("SELECT status, note FROM jobs WHERE kind = 't.long'").status, w.one("SELECT note FROM jobs WHERE kind = 't.long'").note], ["done", "做完了"]);
});
test("做到一半程式被關掉：時間到了會接著做", async () => {
  const w = await start();
  await add(w, "t.ok", "x", { n: 7 });
  w.push.sent.length = 0; // 佇列的叫醒也漏掉
  w.env.DB.raw.exec("UPDATE jobs SET status = 'run', locked_until = '2020-01-01T00:00:00.000Z', run_at = '2020-01-01T00:00:00.000Z'");
  await w.app.scheduled(w.env, w.exec);
  await w.drain(true);
  assert.ok(log.includes("ok7"));
});
test("用量保全喊停：會花錢的先放著，不算失敗；恢復後照做", async () => {
  let paused = true;
  const w = await start({ env: { GUARD: { paused: async () => (paused ? { at: 1, reason: "這個月快用完了" } : null) } } });
  await add(w, "t.guard", "g");
  await add(w, "t.guard2", "g2");
  await w.drain(true);
  for (const j of w.all("SELECT status, note, tries FROM jobs")) assert.deepEqual([j.status, j.note, j.tries], ["wait", "先暫停：這個月快用完了", 0]);
  assert.ok(!log.some((x) => x.startsWith("花錢")));
  paused = false;
  w.env.MEMORY!.notes.clear();
  due(w);
  await w.app.scheduled(w.env, w.exec);
  await w.drain(true);
  assert.ok(log.includes("花錢") && log.includes("花錢2"));
});
test("排程：每分鐘的馬上做，每天的等下一個時間；壞掉的不影響別的", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-25T04:00:30Z") }); // 時間停住：不會剛好跨過一分鐘
  const w = await start();
  await w.app.scheduled(w.env, w.exec);
  await w.app.scheduled(w.env, w.exec); // 同一分鐘再叫一次，不會再做
  assert.deepEqual(log.filter((x) => x === "min"), ["min"]);
  assert.ok(!log.includes("day"));
  const bad = w.one("SELECT last_error, last_ok_at, locked_until FROM crons WHERE name = 't.bad'");
  assert.deepEqual([bad.last_error, bad.last_ok_at, bad.locked_until], ["排程壞了", null, null]);
});
test("該做的時間點（台灣時間）", () => {
  const at = (every: Every, now: string) => new Date(slotOf(every, Date.parse(now))).toISOString();
  assert.equal(at("10m", "2026-12-25T03:17:00Z"), "2026-12-25T03:10:00.000Z");
  assert.equal(at("daily@04:10", "2026-12-25T20:09:00Z"), "2026-12-24T20:10:00.000Z");
  assert.equal(at("daily@04:10", "2026-12-25T20:10:00Z"), "2026-12-25T20:10:00.000Z");
  assert.equal(at("weekly@0-03:00", "2026-12-26T19:00:00Z"), "2026-12-26T19:00:00.000Z"); // 台灣星期日凌晨三點
  assert.equal(at("weekly@0-03:00", "2026-12-26T18:59:00Z"), "2026-12-19T19:00:00.000Z");
  assert.equal(at("monthly@1-04:00", "2026-12-25T00:00:00Z"), "2026-11-30T20:00:00.000Z");
  assert.equal(at("monthly@1-04:00", "2026-12-31T19:59:00Z"), "2026-11-30T20:00:00.000Z");
  assert.equal(at("monthly@1-04:00", "2026-12-31T20:00:00Z"), "2026-12-31T20:00:00.000Z");
});
