/** 徽章用點選的組條件（features/admin/badges/verbs.ts）、成就頁的排法（features/achieve/badges.ts）、三件小事的一句話（features/admin/tasks/say.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AdminBadge, BADGE_KINDS, type BadgeKind, badgeLine, FEATURES, type MyBadge } from "../../../packages/shared/src/walk/badge.ts";
import { ANYONE, EVERY_DAY, type Task, type TaskWhen, type TaskWho } from "../../../packages/shared/src/walk/task.ts";
import { byLevel, closest } from "../src/features/achieve/badges.ts";
import { blank, bodyOf, change, type Form, formOf, kindOf, reachOf, recipe, sentence, VERBS, whyNot } from "../src/features/admin/badges/verbs.ts";
import { taskSay, whenSay, whoSay } from "../src/features/admin/tasks/say.ts";

const badge = (kind: BadgeKind, more: Partial<AdminBadge> = {}): AdminBadge => ({ id: "b1", title: "名稱", about: "", icon: "✅", kind, goal: 5, unit: BADGE_KINDS[kind].unit, target: "", level: 1, active: true, got: 0, targetName: "", ...more });

test("每一種條件都有一句看得懂的話，沒有留下「幾」或空白", () => {
  for (const kind of Object.keys(BADGE_KINDS) as BadgeKind[]) {
    const line = badgeLine({ kind, goal: 3, unit: "" }, "示範");
    assert.ok(line.length > 3 && !/幾|undefined| {2}/.test(line), `${kind}：${line}`);
  }
  assert.equal(badgeLine({ kind: "streak", goal: 3, unit: "" }), "連續學習 3 天");
  assert.equal(badgeLine({ kind: "lessons", goal: 10, unit: "堂" }), "累計完成 10 堂教材");
  assert.equal(badgeLine({ kind: "lesson", goal: 1, unit: "" }, "開場"), "看完教材「開場」");
  assert.equal(badgeLine({ kind: "series_done", goal: 2, unit: "" }, "領導力"), "學完「領導力」裡的 2 門課");
  assert.equal(badgeLine({ kind: "feature", goal: 1, unit: "次" }, FEATURES.share.label), "使用「分享給朋友」");
});

test("每一種條件都點選得出來，存好再打開是同一種", () => {
  for (const kind of Object.keys(BADGE_KINDS) as BadgeKind[]) {
    const target = kind === "feature" ? "search" : "t1";
    const r = recipe({ kind, target });
    assert.ok(r, `${kind} 沒有放進動詞表`);
    assert.equal(kindOf(r), kind);
    const back = bodyOf(formOf(badge(kind, { target, targetName: "示範" })));
    assert.equal(back.kind, kind);
    assert.equal(back.target, target);
    assert.equal(back.goal, 5);
  }
  // 「分享給朋友」「分享我的收藏」有自己的動詞，不會變成「使用某個功能」
  assert.equal(VERBS[recipe({ kind: "feature", target: "list_share" })!.v]!.verb, "分享");
  assert.equal(VERBS[recipe({ kind: "feature", target: "search" })!.v]!.verb, "使用");
});

test("換動詞：指定的東西清掉、只能一次的改成 1、圖案和名稱跟著換；自己改過的不動", () => {
  const at = (verb: string) => VERBS.findIndex((x) => x.verb === verb);
  let f: Form = blank();
  assert.equal(f.title, "累計完成 5 堂教材");
  f = change(f, { time: "night" });
  assert.equal(kindOf(f), "night");
  f = change(f, { v: at("指定學習") });
  assert.deepEqual([f.goal, f.time, f.icon, whyNot(f)], [1, "any", "🎯", "先選要指定的教材"]);
  f = change(f, { target: "l1", targetName: "開場" });
  assert.deepEqual([sentence(f), whyNot(f)], ["看完教材「開場」", undefined]);
  f = change(f, { title: "我取的名字" });
  f = change(f, { v: at("連續學習"), o: 0 });
  assert.deepEqual([f.title, f.target, f.icon], ["我取的名字", "", "🔥"]);
  f = change(f, { title: "" });
  assert.equal(change(f, { goal: 7 }).title, "連續學習 7 天");
  assert.equal(whyNot(change(blank(), { v: at("使用") })), "先選哪一個功能");
});

test("快拿到的三枚：做了一半以上、差最少的；同一種只挑最近的；拿到的不算", () => {
  const mine = (id: string, kind: BadgeKind, now: number, goal: number, at: string | null = null): MyBadge => ({ id, title: id, about: "", icon: "", kind, goal, unit: "", target: "", level: 1, group: BADGE_KINDS[kind].group, now, at, path: null });
  const list = [mine("a", "lessons", 9, 10), mine("b", "lessons", 9, 20), mine("c", "days", 5, 10), mine("d", "days", 4, 10), mine("e", "comments", 1, 1, "2026-12-01"), mine("f", "courses", 3, 4), mine("g", "minutes", 60, 100), mine("h", "joined", 0, 1)];
  assert.deepEqual(closest(list).map((b) => b.id), ["a", "f", "g"]);
  assert.deepEqual(closest(list, 9).map((b) => b.id), ["a", "f", "g", "c"]);
  assert.deepEqual(byLevel([list[1]!, list[0]!, list[2]!]).map((b) => b.id), ["c", "a", "b"]);
});

test("會員完成度分四級，沒有會員也不會算錯", () => {
  assert.deepEqual([reachOf(0, 100), reachOf(5, 100), reachOf(20, 100), reachOf(60, 100), reachOf(1, 0)], ["none", "low", "mid", "high", "low"]);
});

test("三件小事：給誰看、什麼時候出現，用一句話說清楚", () => {
  const o = { ranks: [{ code: "R1", name: "銅章", level: 1 }, { code: "R9", name: "鑽石", level: 9 }], units: [{ id: "u1", name: "示範中心" }, { id: "u2", name: "第二中心" }, { id: "u3", name: "第三中心" }] };
  const who = (x: Partial<TaskWho> = {}): TaskWho => ({ ...ANYONE, ...x });
  assert.equal(whoSay(who(), o), "每一位會員");
  assert.equal(whoSay(who({ kinds: ["partner"], min: "R1" }), o), "安麗事業經營者・銅章以上");
  assert.equal(whoSay(who({ min: "R1", max: "R9", units: ["u1", "u2"] }), o), "銅章到鑽石・示範中心、第二中心");
  assert.equal(whoSay(who({ min: "R9", max: "R9", units: ["u1", "u2", "u3"] }), o), "鑽石・3 個中心");
  assert.equal(whoSay(who({ units: ["gone"] }), o), "（已停用的中心）");
  const when = (x: Partial<TaskWhen> = {}): TaskWhen => ({ ...EVERY_DAY, before: 0, ...x });
  assert.equal(whenSay(when({ on: "week", days: [1, 3] })), "每星期一、三");
  assert.equal(whenSay(when({ on: "week", days: [0, 1, 2, 3, 4, 5, 6] })), "每天");
  assert.equal(whenSay(when({ on: "event", before: 3 })), "活動前 3 天");
  assert.equal(whenSay(when({ on: "event" })), "活動當天");
  assert.match(whenSay(when({ on: "range", from: "2026-12-01", to: "2026-12-31" })), /～/);
  const t: Task = { id: "t", on: true, do: "lesson", target: "", n: 1, text: "", who: who(), when: when(), pin: true };
  assert.equal(taskSay(t, o), "每一位會員・每天・固定出現");
});
