/** 名冊用戶端：合併重複的問、記 60 秒、最多等 0.8 秒、壞掉時怎麼辦；單位編號每次都一樣。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Binding, type Card, RosterDown, rosterCache, rosterClient, unitId } from "../src/index.ts";

const card = (id: string): Card => ({ id, code: null, name: `假名${id}`, avatar: null, kind: "partner", rank: null, rankName: null, rankLevel: 0, badge: null, center: null, system: null, titles: [], roles: [], founder: false, spouse: null, since: null, registered: true, state: "ok", ver: 1 });
function window_() {
  const calls: { name: string; body: { ids?: string[] } }[] = [];
  const mode = { down: false, slow: 0 };
  const binding: Binding = {
    fetch: async (url, init) => {
      const name = new URL(url).pathname.slice(1);
      const body = JSON.parse(String(init!.body)) as { ids?: string[] };
      calls.push({ name, body });
      if (mode.slow) await new Promise((r) => setTimeout(r, mode.slow));
      if (mode.down) return new Response("壞了", { status: 503 });
      if (name === "cards") return Response.json({ cards: body.ids!.filter((x) => !x.startsWith("no")).map(card) });
      if (name === "units") return Response.json({ units: [{ id: "c-1", kind: "center", name: "示範一中心", parent: null, pos: 0, active: true }] });
      return Response.json(null);
    },
  };
  return { calls, mode, binding };
}

test("同一時間好幾個地方要名片，只問一次；超過 100 位自動分批", async () => {
  const w = window_();
  const r = rosterClient(w.binding, { app: "learn", cache: rosterCache() });
  const [a, b, c] = await Promise.all([r.cards(["1", "2"]), r.cards(["2", "3"]), r.card("1")]);
  assert.equal(w.calls.length, 1);
  assert.deepEqual(w.calls[0]!.body.ids, ["1", "2", "3"]);
  assert.equal(a.get("2")!.name, "假名2");
  assert.equal(b.size, 2);
  assert.equal(c!.id, "1");
  await r.cards(Array.from({ length: 230 }, (_, i) => `x${i}`));
  assert.deepEqual(w.calls.slice(1).map((x) => x.body.ids!.length), [100, 100, 30]);
});
test("60 秒內不再問；過了才再問", async () => {
  const w = window_();
  let t = 1000;
  const cache = rosterCache();
  const r = () => rosterClient(w.binding, { app: "learn", cache, now: () => t });
  await r().cards(["1"]);
  t += 59_000;
  await r().cards(["1"]);
  assert.equal(w.calls.length, 1);
  t += 2_000;
  await r().cards(["1"]);
  assert.equal(w.calls.length, 2);
});
test("找不到的人不在結果裡，而且不會記成「沒有這個人」", async () => {
  const w = window_();
  const r = rosterClient(w.binding, { app: "learn", cache: rosterCache() });
  assert.equal((await r.cards(["no1"])).size, 0);
  await r.cards(["no1"]);
  assert.equal(w.calls.length, 2, "下次還會再問");
});
test("最多等 0.8 秒；沒看過的丟 RosterDown，看過的先用舊的", async () => {
  const w = window_();
  let t = 0;
  const cache = rosterCache();
  const r = rosterClient(w.binding, { app: "learn", cache, wait: 40, now: () => t });
  await r.cards(["1"]);
  assert.equal((await r.units())[0]!.id, "c-1");
  t += 100_000;
  w.mode.slow = 200;
  const from = Date.now();
  await assert.rejects(r.cards(["1", "2"]), RosterDown);
  assert.ok(Date.now() - from < 150, "不會一直等");
  assert.equal((await r.cards(["1"])).get("1")!.name, "假名1", "舊的先用");
  assert.equal((await r.units())[0]!.id, "c-1");
  w.mode.slow = 0;
  w.mode.down = true;
  await assert.rejects(r.viewer("1"), RosterDown);
});
test("同一個請求裡問兩次我是誰，只問一次", async () => {
  const w = window_();
  const r = rosterClient(w.binding, { app: "learn", cache: rosterCache() });
  await Promise.all([r.viewer("1"), r.viewer("1")]);
  assert.equal(w.calls.length, 1);
});
test("單位編號：同一個名字每次都一樣，空白和全形不影響；不同種類不會撞在一起", () => {
  assert.equal(unitId("hq", "寰宇總部"), "hq");
  assert.equal(unitId("center", "示範一中心"), unitId("center", " 示範 一中心 "));
  assert.equal(unitId("center", "ＡＢＣ中心"), unitId("center", "abc中心"));
  assert.notEqual(unitId("center", "示範一中心"), unitId("center", "示範二中心"));
  assert.notEqual(unitId("center", "示範"), unitId("system", "示範"));
  assert.match(unitId("center", "示範一中心"), /^c-[0-9a-z]{11}$/);
  // 這一行是存檔用的：公式一改，全部搬過去的編號都會對不上，所以不可以改。
  assert.equal(unitId("center", "示範一中心"), "c-02i82nh5msg");
  assert.throws(() => unitId("center", "　"));
});
