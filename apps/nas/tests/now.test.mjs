import assert from "node:assert/strict";
import { test } from "node:test";
import { tally } from "../now.mjs";
import { repeat, send } from "../server.mjs";

test("今天播幾次：從頭要的才算一次；半夜歸零；同時太多就滿了", () => {
  let now = Date.parse("2027-01-02T10:00:00+08:00");
  const t = tally(() => now);
  const [one, two] = [t.start(true), t.start(false)];
  assert.deepEqual(t.now(), { plays: 1, out: 0, peak: 2, busy: 2 });
  assert.equal(t.full(), false, "沒有設定就不限");
  t.limit(2);
  assert.equal(t.full(), true);
  one(500);
  one(500);
  assert.deepEqual([t.full(), t.now().out, t.now().busy], [false, 500, 1], "送完只算一次");
  now += 14 * 3_600_000;
  assert.deepEqual(t.now(), { plays: 0, out: 0, peak: 1, busy: 1 });
  two(7);
  assert.equal(t.now().out, 7);
});
test("一輪一輪做：按了「馬上同步」不用等；正在做的時候按，做完接著再做一輪", async () => {
  const tick = () => new Promise((r) => setTimeout(r, 5));
  let [n, free, stop] = [0, null, false];
  const { go, wake } = repeat(async () => {
    if (stop) throw new Error("停");
    n++;
    if (n === 2) await new Promise((r) => (free = r));
  }, () => 60_000);
  const end = assert.rejects(go(), /停/);
  await tick();
  assert.equal(n, 1);
  wake();
  await tick();
  assert.equal(n, 2, "不用等一分鐘");
  wake();
  free();
  await tick();
  assert.equal(n, 3, "做到一半按的也算");
  await tick();
  assert.equal(n, 3, "只多做一輪");
  stop = true;
  wake();
  await end;
});

test("正式版還不認得就改問預覽版，認得就只問一次", async () => {
  for (const [first, asked] of [[404, [undefined, "hg_preview=1"]], [200, [undefined]]]) {
    const seen = [];
    const fetcher = async (_url, init) => {
      seen.push(init.headers.cookie);
      return Response.json({ ok: 1 }, { status: seen.length === 1 ? first : 200 });
    };
    await send({ key: "k", site: "https://site.test", fetcher }, "POST", "/api/x", "{}");
    assert.deepEqual(seen, asked);
  }
});
