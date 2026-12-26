/** 後台「溝通」那幾頁的純計算：什麼時候響、課表提醒的說法、LINE 回覆的記號、容量的算法、頻道的配法。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { CHANNEL_TUNE, LOCKER_MENU, LOCKER_MENU_TEXT, type LockerStat } from "@shared/locker.ts";
import { LINE_REPLY_DEFS } from "@shared/line.ts";
import { MIX, moves, PRESETS, presetOf } from "@/features/admin/channel/say.ts";
import { lostMarks, REPLY_GROUPS, replyDef, withReply, wrongMarks } from "@/features/admin/line/say.ts";
import { fullCost, joinGb, sorted, splitGb, tierRows, withBonus, withTier } from "@/features/admin/locker/say.ts";
import { hourCells, ruleOf, withRule } from "@/features/admin/notices/say.ts";
import { hourSay, remindSay } from "@/features/admin/schedule-remind/say.ts";
import { shiftMonth } from "@shared/time.ts";

test("通知：改回預設就不存；固定不響的改不了；時間表和伺服器同一套", () => {
  const book = { push: {}, mail: {} };
  assert.deepEqual(ruleOf(book, "order"), { push: "ring", mail: "now", fixed: false });
  const a = withRule(book, "order", { push: "quiet" });
  assert.deepEqual(a, { push: { order: "quiet" }, mail: {} });
  assert.deepEqual(withRule(a, "order", { push: "ring" }), book, "改回預設＝不用存");
  assert.deepEqual(ruleOf({ push: { badge: "ring" }, mail: {} }, "badge").push, "none", "學習徽章固定不響");
  const cells = hourCells({ quietFrom: 20, quietTo: 8, nightFrom: 22 });
  assert.deepEqual([cells[7], cells[8], cells[19], cells[20], cells[21], cells[22]], ["none", "all", "all", "ring", "ring", "none"]);
  assert.ok(hourCells({ quietFrom: 8, quietTo: 8, nightFrom: 22 }).every((x) => x === "all"), "一樣的時間＝整天都響");
});

test("課表提醒：幾號幾點、隔幾天說得清楚；月份跨年", () => {
  assert.deepEqual([0, 9, 12, 15, 20].map(hourSay), ["凌晨 12 點", "早上 9 點", "中午 12 點", "下午 3 點", "晚上 8 點"]);
  assert.equal(remindSay({ on: true, target: "next", startDay: 20, everyDays: 3, hour: 10 }), "每個月 20 號早上 10 點，提醒還沒上傳下個月課表的中心；之後每 3 天再提醒一次，到上傳為止。");
  assert.match(remindSay({ on: true, target: "this", startDay: 1, everyDays: 0, hour: 10 }), /一個月只提醒一次/);
  assert.match(remindSay({ on: false, target: "this", startDay: 1, everyDays: 0, hour: 10 }), /不會自己提醒/);
  assert.deepEqual([shiftMonth("2026-12", 1), shiftMonth("2026-01", -1)], ["2027-01", "2025-12"]);
});

test("LINE 回覆：每一段都有人管；寫錯的記號、拿掉綁定連結會擋下來；改回原文就不存", () => {
  assert.deepEqual(REPLY_GROUPS.flatMap((g) => g.keys).sort(), LINE_REPLY_DEFS.map((d) => d.key).sort());
  const d = replyDef("unbound");
  assert.deepEqual(wrongMarks("請點 {綁定鏈結} 或 {綁定連結}", d), ["綁定鏈結"]);
  assert.deepEqual([lostMarks("你好", d), lostMarks(d.def, d), lostMarks("你好", replyDef("botOnly"))], [["綁定連結"], [], []]);
  const own = withReply({}, "botOnly", "請傳照片給我 ");
  assert.deepEqual(own, { botOnly: "請傳照片給我" });
  assert.deepEqual([withReply(own, "botOnly", replyDef("botOnly").def), withReply(own, "botOnly", "  ")], [{}, {}]);
});

test("容量：單位換算、照獎銜排、年資加送、用滿多少錢", () => {
  assert.deepEqual([splitGb(0.48828125), splitGb(10), splitGb(1022976)], [{ n: 500, unit: "MB" }, { n: 10, unit: "GB" }, { n: 999, unit: "TB" }]);
  assert.deepEqual([joinGb("512", "MB"), joinGb("1,024", "GB"), joinGb("2", "TB"), joinGb("0", "GB"), joinGb("abc", "GB")], [0.5, 1024, 2048, null, null]);
  const ranks = [{ code: "P", name: "白金", level: 9 }, { code: "S", name: "銀牌", level: 7 }];
  assert.deepEqual(tierRows([{ rank: "P", gb: 30 }, { rank: "S", gb: 10 }, { rank: "沒有了", gb: 5 }], ranks).map((x) => x.name), ["銀牌", "白金"]);
  assert.deepEqual(withTier([{ rank: "P", gb: 30 }], "P", 50), [{ rank: "P", gb: 50 }]);
  assert.deepEqual(withTier([{ rank: "P", gb: 30 }], "P", null), []);
  const b = withBonus([1, 1, 1], 2, 3, 5);
  assert.deepEqual([b.slice(0, 4), b.length], [[1, 5, 5, 0], 60]);
  assert.match(fullCost(100), /^用滿一個月約 \d+ 元$/);
  assert.equal(fullCost(0.5), "用滿一個月不到 1 元");
  assert.equal(fullCost(0), "", "不限的不寫");
});

test("誰用了多少：四種排法；不限的排在「快滿的」最後", () => {
  const row = (id: string, bytes: number, gb: number | null, n: number, last: string | null) => ({ person: { id }, bytes, quota: { gb }, n, last }) as unknown as LockerStat;
  const G = 1024 ** 3;
  const list = [row("a", 9 * G, 10, 5, "2026-12-01"), row("b", 20 * G, 0, 1, "2026-12-20"), row("c", 1 * G, 1, 9, null)];
  const ids = (by: Parameters<typeof sorted>[1]) => sorted(list, by).map((x) => x.person.id).join("");
  assert.deepEqual([ids("bytes"), ids("full"), ids("n"), ids("last")], ["bac", "cab", "cab", "bac"]);
});

test("頻道：現成的配法認得出來；往前往後算得對；檔案選單每一項都有名字", () => {
  assert.equal(presetOf(CHANNEL_TUNE), "even");
  assert.deepEqual(PRESETS.map((p) => presetOf({ ...CHANNEL_TUNE, ...p.set })), PRESETS.map((p) => p.key));
  assert.equal(presetOf({ ...CHANNEL_TUNE, wPop: 9 }), null);
  assert.deepEqual(moves(["a", "b", "c"], ["c", "a", "x"]), [2, -1, null]);
  assert.equal(MIX.find((f) => f.key === "seenHours")!.say!(48), "2 天");
  assert.ok(LOCKER_MENU.every((k) => LOCKER_MENU_TEXT[k]));
});
