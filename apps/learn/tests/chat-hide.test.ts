/** 隱藏對話：只從自己的清單收起來，訊息都還在；對方再傳來就回到清單，群發不會。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { mergeMember } from "../src/kernel/tables.ts";
import { start } from "./chat-world.ts";

const HOLD = "partner";
async function two() {
  const w = await start();
  await w.as(HOLD).get("/notices/pulse");
  const id = await w.open("president", HOLD);
  await w.say("president", id, "示範：第一則");
  const see = async () => {
    const x = await w.list(HOLD);
    return { ids: x.items.map((r: any) => r.peer.id), all: x.unread.all, team: x.unread.team, hidden: x.hidden };
  };
  const hide = async (who: string, to: string, on = true, more = {}) => {
    const r = await w.as(who).post("/chat/hide", { id: to, on, ...more });
    await w.drain();
    return r;
  };
  return Object.assign(w, { id, see, hide });
}

test("隱藏：清單、分類、未讀、釘選都沒有它；另一頁和搜尋找得到；恢復就回來，對方不受影響", async () => {
  const w = await two();
  await w.as(HOLD).post(`/chat/${w.id}/pin`, { on: true });
  assert.deepEqual((await w.hide(HOLD, "president")).body, { hidden: true });
  assert.deepEqual(await w.see(), { ids: [], all: 0, team: 0, hidden: 1 });
  assert.deepEqual((await w.list(HOLD)).pins, []);
  assert.ok(!(await w.list(HOLD, "?tab=team")).items.some((r: any) => r.peer.id === "president"), "分類裡也沒有");
  const pulse = (await w.as(HOLD).get("/notices/pulse")).body;
  assert.ok(!JSON.stringify(pulse).includes("第一則"));
  const [x] = (await w.as(HOLD).get("/chat/hidden")).body.items;
  assert.deepEqual([x.peer.id, x.hidden, x.unread, x.text], ["president", true, 1, "示範：第一則"]);
  const found = (await w.as(HOLD).get(`/chat/search?q=${encodeURIComponent("會長")}`)).body;
  assert.deepEqual(found.people.map((r: any) => [r.peer.id, r.hidden]), [["president", true]]);
  assert.equal((await w.as(HOLD).get(`/chat/search?q=${encodeURIComponent("第一則")}&msgs=1`)).body.msgs[0].hidden, true);
  assert.equal((await w.as(HOLD).get(`/chat/${w.id}?open`)).body.items.length, 1, "打開照樣看得到");
  assert.ok((await w.list("president")).items.some((r: any) => r.peer.id === HOLD && !r.hidden), "對方不會知道");

  assert.deepEqual((await w.hide(HOLD, "president", false)).body, { hidden: false });
  assert.deepEqual(await w.see(), { ids: ["president"], all: 1, team: 1, hidden: 0 });
});

test("對方再傳來、自己再傳：自動回到清單；群發放進來的不會", async () => {
  const w = await two();
  await w.hide(HOLD, "president");
  assert.equal((await w.as("president").post("/chat/broadcast", { sender: "me", body: "示範：群發", filter: { units: ["u1"] } })).status, 200);
  await w.drain(true);
  w.env.MEMORY!.notes.clear();
  assert.deepEqual(await w.see(), { ids: [], all: 0, team: 0, hidden: 1 });
  assert.equal((await w.as(HOLD).get(`/chat/${w.id}?open`)).body.items.at(-1).body, "示範：群發", "訊息有進去，只是沒有跳回來");
  await w.say("president", w.id, "示範：找你");
  assert.deepEqual((await w.see()).ids, ["president"]);
  await w.hide(HOLD, "president");
  await w.say(HOLD, w.id, "收到");
  assert.deepEqual((await w.see()).ids, ["president"]);
});

test("總部不能隱藏、大家一起看的信箱不能隱藏，都說得出原因；沒聊過的好友也可以隱藏；沒有關係的不行", async () => {
  const w = await two();
  assert.match((await w.hide(HOLD, "@secretary")).body.error.message, /固定在最上面/);
  assert.match((await w.hide("secretary", HOLD, true, { as: "sec" })).body.error.message, /大家一起看/);
  await w.as("newbie").post("/chat/friends", { id: "consumer" });
  assert.equal((await w.hide("newbie", "consumer")).status, 200);
  assert.ok(!(await w.list("newbie")).items.some((r: any) => r.peer.id === "consumer"));
  assert.ok(!(await w.list("newbie", "?tab=friend")).items.some((r: any) => r.peer.id === "consumer"));
  await w.hide("newbie", "consumer", false);
  assert.ok((await w.list("newbie")).items.some((r: any) => r.peer.id === "consumer"));
  assert.equal((await w.hide("consumer", "partner")).status, 403);
});

test("合併帳號：接起來的兩間只要有一間沒有隱藏，就照常列", async () => {
  const w = await two();
  await w.as("newbie").post("/chat/friends", { id: HOLD });
  const other = await w.open("newbie", HOLD);
  await w.say("newbie", other, "示範：另一個帳號");
  await w.hide(HOLD, "president");
  const { merged } = await import("../src/domains/chat/merge.ts");
  const { Job } = await import("../src/kernel/jobs.ts");
  const { allTables } = await import("../src/kernel/tables.ts");
  const j = new Job(w.env, w.exec, { roster: w.roster, id: w.id as never }, "test", 1, 5);
  await mergeMember(w.env, allTables(), "newbie", "president", "k", new Date().toISOString());
  await merged(j, "newbie", "president");
  await w.drain(true);
  assert.deepEqual((await w.see()).ids, ["president"]);
});
