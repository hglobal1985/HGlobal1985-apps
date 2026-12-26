/** 認名字：請 AI 先看會員填的上手是哪一位，只寫建議。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { suggestNames } from "../src/domains/members/names.ts";
import { Job } from "../src/kernel/jobs.ts";
import { world } from "./world.ts";

async function start(answer: string, open = [{ norm: "審合範例", text: "審合範例", options: [{ id: "a", name: "審核範例", sub: "白金" }, { id: "b", name: "審格範例", sub: "" }] }, { norm: "陌生人", text: "陌生人", options: [{ id: "c", name: "陌升人", sub: "" }] }, { norm: "沒回答", text: "沒回答", options: [] }]) {
  const said: unknown[] = [];
  const asked: string[] = [];
  const w = await world({
    id: { "names/open": () => ({ list: open }), "names/suggest": (b) => (said.push(...(b as { list: unknown[] }).list), { ok: true }) },
    env: { AI: { run: async (_m: string, input: { messages: { content: string }[] }) => (asked.push(input.messages.at(-1)!.content), { response: answer }) } } as never,
  });
  return { said, asked, run: () => suggestNames(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5)) };
}
test("AI 挑一位就寫建議和理由；看不出來的也記下來，沒回答到的下次再問", async () => {
  const x = await start('好的：[{"i":1,"pick":1,"why":"只差一個同音字"},{"i":2,"pick":0,"why":"看不出來"},{"i":9,"pick":1}]');
  assert.deepEqual(await x.run(), { note: "看了 3 個名字，1 個有建議" });
  assert.deepEqual(x.said, [{ norm: "審合範例", id: "a", reason: "只差一個同音字" }, { norm: "陌生人", id: null, reason: "看不出來是誰" }]);
  assert.match(x.asked[0]!, /1\. 「審合範例」\n {3}1\) 審核範例（白金）\n {3}2\) 審格範例/);
});
test("沒有要認的名字就不叫 AI；回答看不懂要算失敗，不可以亂記", async () => {
  const none = await start("[]", []);
  assert.equal(await none.run(), undefined);
  assert.equal(none.asked.length, 0);
  const bad = await start("我不知道");
  await assert.rejects(bad.run());
  assert.deepEqual(bad.said, []);
});
test("同一個名字問了四次都沒有答案就不再問：記成看不出來，不會每小時一直花錢", async () => {
  const x = await start('[{"i":1,"pick":1,"why":"同音"},{"i":2,"pick":0}]');
  for (let i = 0; i < 3; i++) await x.run();
  assert.ok(!x.said.some((s) => (s as { norm: string }).norm === "沒回答"), "前三次留著下次再問");
  await x.run();
  assert.deepEqual(x.said.at(-1), { norm: "沒回答", id: null, reason: "看不出來是誰" });
  const bad = await start("我不知道");
  for (let i = 0; i < 4; i++) await assert.rejects(bad.run());
  assert.equal(bad.said.length, 3, "整份回答都看不懂也一樣，第四次就全部記下來");
});
