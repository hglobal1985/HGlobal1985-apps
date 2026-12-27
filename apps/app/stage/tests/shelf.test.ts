/** 每一類記得看到哪一支；隔壁先準備好的放太久不用。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { demoFeed } from "../demo/data.ts";
import { STALE_MS } from "../run/memory.ts";
import { READY_MS, shelf } from "../run/shelf.ts";

test("看過的記得第幾支、第幾秒，四小時內有效；先準備好的只放十分鐘", () => {
  let t = 1000;
  const s = shelf(() => t);
  s.put("for", { feed: demoFeed("for", 0), i: 3, sec: 12, seen: true });
  s.put("food", { feed: demoFeed("food", 0), i: 0, sec: 0, seen: false });
  t += READY_MS + 1;
  assert.equal(s.get("food"), null, "放太久要重新抓");
  const k = s.take("for");
  assert.deepEqual([k?.i, k?.sec], [3, 12]);
  assert.equal(s.get("for"), null, "拿走就沒有了");
  s.put("for", { feed: demoFeed("for", 0), i: 3, sec: 12, seen: true });
  t += STALE_MS + 1;
  assert.equal(s.take("for"), null);
});
test("收著的每一支都改得到（按讚、訂閱要一起變），穿插頁不算；換了人全部清掉", () => {
  const s = shelf();
  const feed = demoFeed("biz", 0);
  s.put("biz", { feed, i: 0, sec: 0, seen: true });
  let n = 0;
  s.each((r) => (n++, (r.liked = true)));
  assert.equal(n, feed.items.filter((e) => !("insert" in e)).length);
  s.drop("cook");
  assert.ok(s.get("biz"));
  s.drop();
  assert.equal(s.get("biz"), null);
});
