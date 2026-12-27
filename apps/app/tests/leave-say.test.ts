import assert from "node:assert/strict";
import { test } from "node:test";
import { KEEP_DAYS, NO_END } from "@shared/member.ts";
import { doneText, optionsOf, stayText } from "@/features/account/login/leave-say.ts";
import { leftLine } from "@/features/admin/members/people/filters.ts";
import { linesOf, putHome, type HomeView } from "@/features/chat/core.ts";

test("刪除帳號：預設不限天數、也一定有「立刻永久刪除」；有設天數就寫幾天；設成 0 只剩立刻永久刪除", () => {
  assert.deepEqual(optionsOf(KEEP_DAYS.normal).map((o) => [o.key, o.title]), [["keep", "刪除，以後回來可以恢復（不限天數）"], ["now", "立刻永久刪除，回來也不能恢復"]]);
  assert.deepEqual(optionsOf(90).map((o) => [o.key, o.title]), [["keep", "刪除，90 天內回來可以恢復"], ["now", "立刻永久刪除，回來也不能恢復"]]);
  assert.deepEqual(optionsOf(0).map((o) => o.key), ["now"]);
  assert.match(stayText, /你的名字/);
});
test("刪除完成：寫清楚哪一天永久清除；不限天數的不寫日期", () => {
  assert.match(doneText(NO_END), /沒有期限.*全部恢復.*立刻永久刪除/);
  assert.doesNotMatch(doneText(NO_END), /9999|月/);
  assert.match(doneText("2027-03-27T02:00:00.000Z"), /3月27日.*永久清除/);
  assert.match(doneText(null), /已經永久清除，不能恢復/);
});
test("後台的已刪除名單：誰刪的、還剩幾天", () => {
  const p = { id: "a", name: "林示範", at: "2026-12-01T02:00:00.000Z", until: "2027-03-01T02:00:00.000Z", self: true };
  const now = Date.parse("2026-12-27T02:00:00.000Z");
  assert.match(leftLine(p, now), /^還剩 64 天\n自己刪除・12月1日$/);
  assert.match(leftLine({ ...p, until: NO_END }, now), /^資料鎖著，不限天數\n自己刪除/);
  assert.match(leftLine({ ...p, self: false, until: "2026-12-27T01:00:00.000Z" }, now), /^今天就會永久清除\n管理員刪除/);
});
test("封存的對話：清單上的即時消息照樣算得出來，不會變成新的一列", () => {
  const peer = { id: "p", name: "林示範", avatar: null, code: null, rankName: null, badge: null, center: null, registered: false, gone: true as const };
  const h: HomeView = { v: "a:1", items: [{ id: 3, peer, text: "示範", mine: false, at: "2026-12-01T00:00:00.000Z", unread: 1, pinned: false, bell: false, auto: [], own: [] }], next: null, pins: [], unread: { all: 1 }, top: null, hidden: 2 };
  const r = putHome(h, { t: "read", c: 3, me: true, seq: 1, u: 0 } as never, { sec: false, live: true });
  assert.deepEqual([r.h.items.length, r.h.items[0]!.unread, r.h.items[0]!.peer.gone, r.h.hidden], [1, 0, true, 2]);
  assert.deepEqual(linesOf([], [], null), []);
});
