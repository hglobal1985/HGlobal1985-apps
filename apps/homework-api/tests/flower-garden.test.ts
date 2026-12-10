/** 花園（杜杜龍 2026-12-10）：次數限制、權限、刪除還原、通知與推播次數。可整包移除（見 docs/rules/homework-app.md「花園：移除方法」）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { cleanMessage, flowerStyle, parseBloom, paletteOf, taipeiDay, taipeiWeek, type FlowerCourses, type FlowerDeletedItem, type FlowerExport, type FlowerGardenView, type FlowerPlotDetail, type FlowerSendResult } from "../src/flower-garden/contract.ts";
import type { Env } from "../src/env.ts";
import { HOMEWORK_BACKUP_TABLES } from "../src/weekly-backup.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("花園規則：台北日期與週、花的樣式、那句話長度", () => {
  // 2026-12-13（星期日）台北 23:30 → 那一週的星期一是 12-07；台北 12-14 00:30 是新的一週
  assert.equal(taipeiWeek(Date.parse("2026-12-13T15:30:00Z")), "2026-12-07");
  assert.equal(taipeiWeek(Date.parse("2026-12-13T16:30:00Z")), "2026-12-14");
  assert.equal(taipeiDay(Date.parse("2026-12-13T16:30:00Z")), "2026-12-14");
  for (let i = 0; i < 20; i += 1) {
    const big = parseBloom(flowerStyle("big", "amy", `t${i}`));
    assert.ok(big.species === "sunflower" || big.species === "pea", "大力表揚長向日葵或豌豆藤");
    assert.equal(big.palette, paletteOf("amy"), "花色跟著收花人的花圃");
    assert.ok(["daisy", "tulip"].includes(parseBloom(flowerStyle("thanks", "amy", `t${i}`)).species));
    assert.ok(["rose", "cosmos"].includes(parseBloom(flowerStyle("praise", "amy", `t${i}`)).species));
  }
  assert.equal(parseBloom("s2*").self, true);
  assert.equal(cleanMessage("  謝謝  你 "), "謝謝 你");
  assert.equal(cleanMessage("好".repeat(80))?.length, 80);
  assert.equal(cleanMessage("好".repeat(81)), null);
  assert.equal(cleanMessage("🌻".repeat(80))?.length, 160, "表情符號算 1 個字");
});

test("花園：浮島、次數限制、權限、刪除還原、通知", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const db = env.DB;
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const mk = async (title: string) => {
    const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title })).data;
    await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
    const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
    return { id, code };
  };
  const A = await mk("美力之星");
  const B = await mk("營養有道");
  for (const s of ["amy", "bob", "cat", "dan", "eve", "fay", "guy"]) assert.equal((await call(s, "POST", `/join/${A.code}`)).status, 200);
  await call("zed", "POST", `/join/${B.code}`);
  // 分組：amy、bob 在第一組；其餘沒有分組（「大家」島）；tia 是班主任
  const g1 = (await call<{ id: string }>("admin1", "POST", `/activities/${A.id}/groups`, { name: "第一組" })).data.id;
  await db.prepare("UPDATE members SET group_id = ? WHERE activity_id = ? AND member_id IN ('amy', 'bob')").bind(g1, A.id).run();
  await db.prepare("INSERT INTO members (activity_id, member_id, role, status) VALUES (?, 'tia', 'teacher', 'active')").bind(A.id).run();

  // 課程清單：預設打開自己的課程；沒有課程的人預設最熱鬧的那一門
  assert.equal((await call<FlowerCourses>("amy", "GET", "/flower-garden")).data.defaultId, A.id);
  assert.equal((await call<FlowerCourses>("zed", "GET", "/flower-garden")).data.defaultId, B.id);

  // 浮島：主島（班主任、助教）、分組島、「大家」島
  const v = (await call<FlowerGardenView>("amy", "GET", `/flower-garden/${A.id}`)).data;
  assert.deepEqual(v.islands.map((i) => i.kind), ["main", "group", "all"]);
  assert.deepEqual(v.islands[0]!.plots.map((p) => p.memberId).sort(), ["admin1", "tia"]);
  assert.deepEqual(v.islands[1]!.plots.map((p) => p.memberId), ["amy", "bob"]);
  assert.equal(v.islands[1]!.name, "第一組");
  assert.equal(v.me.inCourse, true);
  assert.equal(v.me.canModerate, false);
  assert.equal(v.me.leftToday, 5);
  assert.equal(v.me.bigLeft, 2);

  // 別的課程的人可以看、不能送
  assert.equal((await call("zed", "GET", `/flower-garden/${A.id}`)).status, 200);
  assert.equal((await call("zed", "POST", `/flower-garden/${A.id}/thanks`, { to: "amy", kind: "thanks" })).status, 403);
  // 只能感謝同一門課程的人
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "zed", kind: "thanks" })).status, 404);
  // 種類與字數
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "hug" })).status, 400);
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "thanks", message: "好".repeat(81) })).status, 400);

  // 感謝別人：發通知（第一則推播）；同一天同一人只能 1 次
  const s1 = await call<FlowerSendResult>("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "thanks", message: "謝謝你幫我錄影" });
  assert.equal(s1.status, 200);
  assert.equal(s1.data.leftToday, 4);
  const again = await call<{ error: { message: string } }>("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "praise" });
  assert.equal(again.status, 409);
  assert.match(again.data.error.message, /今天已經感謝過他/);
  const n1 = (await db.prepare("SELECT title, body, pushed, email, link FROM notices WHERE member_id = 'bob'").all<Record<string, unknown>>()).results;
  assert.equal(n1.length, 1);
  assert.match(String(n1[0]!.title), /謝謝你/);
  assert.match(String(n1[0]!.body), /謝謝你幫我錄影/);
  assert.equal(n1[0]!.email, 0, "不寄 Email");
  assert.equal(n1[0]!.pushed, 0, "今天第一則：要推播");
  assert.match(String(n1[0]!.link), /^\/flower-garden\?c=/);
  // 同一天第二個人感謝 bob：只發站內通知，不再推播
  assert.equal((await call("cat", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "praise", message: "簡報做得超棒" })).status, 200);
  const n2 = (await db.prepare("SELECT pushed FROM notices WHERE member_id = 'bob' ORDER BY rowid").all<{ pushed: number }>()).results;
  assert.deepEqual(n2.map((r) => r.pushed), [0, 1]);

  // 感謝自己：算次數、標示送給自己、不發通知
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "amy", kind: "thanks", message: "今天很努力" })).status, 200);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM notices WHERE member_id = 'amy'").first<{ n: number }>())!.n, 0);
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "amy", kind: "praise" })).status, 409);

  // 學員也能感謝班主任；大力表揚每週 2 次
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "tia", kind: "big" })).status, 200);
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "cat", kind: "big" })).status, 200);
  const big3 = await call<{ error: { message: string } }>("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "dan", kind: "big" });
  assert.equal(big3.status, 429);
  assert.match(big3.data.error.message, /大力表揚每週/);
  // 每天 5 次：已送 bob、amy、tia、cat 共 4 次，第 5 次成功，第 6 次失敗
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "dan", kind: "thanks" })).status, 200);
  const six = await call<{ error: { message: string } }>("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "eve", kind: "thanks" });
  assert.equal(six.status, 429);
  assert.match(six.data.error.message, /每天最多送 5 次/);
  // 跨課程也算同一份次數（每人每天）：amy 參加 B 也不能再送
  await call("amy", "POST", `/join/${B.code}`);
  assert.equal((await call("amy", "POST", `/flower-garden/${B.id}/thanks`, { to: "zed", kind: "thanks" })).status, 429);

  // 花圃：收到幾朵、被幾個人感謝過；送給自己有標示
  const bob = (await call<FlowerPlotDetail>("zed", "GET", `/flower-garden/${A.id}/plots/bob`)).data;
  assert.equal(bob.plot.count, 2);
  assert.equal(bob.plot.thankers, 2);
  assert.deepEqual(bob.flowers.map((f) => f.fromName).sort(), ["amy", "cat"]);
  assert.equal(bob.flowers.every((f) => !f.canDelete), true, "旁觀的人不能刪");
  const amyPlot = (await call<FlowerPlotDetail>("bob", "GET", `/flower-garden/${A.id}/plots/amy`)).data;
  assert.equal(amyPlot.flowers[0]!.self, true);
  assert.equal(amyPlot.plot.thankers, 0, "自己不算「被幾個人感謝過」");
  const view = (await call<FlowerGardenView>("bob", "GET", `/flower-garden/${A.id}`)).data;
  const amyBlooms = view.islands[1]!.plots.find((p) => p.memberId === "amy")!.blooms;
  assert.ok(amyBlooms[0]!.endsWith("*"), "花圃的花標示送給自己");
  assert.equal(view.total, 6);
  assert.equal(view.me.newCount, 2, "bob 有 2 朵新花");
  await call("bob", "POST", `/flower-garden/${A.id}/seen`);
  assert.equal((await call<FlowerGardenView>("bob", "GET", `/flower-garden/${A.id}`)).data.me.newCount, 0);

  // 3D 花園讀全部的花
  const seeds = (await call<{ from: string; to: string; message: string }[]>("zed", "GET", `/flower-garden/${A.id}/seeds`)).data;
  assert.equal(seeds.length, 6);
  assert.ok(seeds.some((x) => x.from === "amy" && x.to === "amy" && x.message === "今天很努力"));
  // 刪除：本人可以刪自己送出的；別人不行；班主任可以移除自己課程裡任何一則；超級管理員全部
  const fromAmy = bob.flowers.find((f) => f.from === "amy")!.id;
  const fromCat = bob.flowers.find((f) => f.from === "cat")!.id;
  assert.equal((await call("bob", "DELETE", `/flower-garden/thanks/${fromAmy}`)).status, 403, "收花的人不能刪");
  assert.equal((await call("zed", "DELETE", `/flower-garden/thanks/${fromAmy}`)).status, 403);
  assert.equal((await call("amy", "DELETE", `/flower-garden/thanks/${fromAmy}`)).status, 200);
  assert.equal((await call("tia", "DELETE", `/flower-garden/thanks/${fromCat}`)).status, 200);
  assert.equal((await call<FlowerPlotDetail>("zed", "GET", `/flower-garden/${A.id}/plots/bob`)).data.plot.count, 0);
  // 最近刪除：本人看自己刪的；班主任看全部；被班主任移除的，送花的人不能自己還原
  const amyTrash = (await call<FlowerDeletedItem[]>("amy", "GET", `/flower-garden/${A.id}/deleted`)).data;
  assert.deepEqual(amyTrash.map((t) => t.id), [fromAmy]);
  assert.equal((await call<FlowerDeletedItem[]>("tia", "GET", `/flower-garden/${A.id}/deleted`)).data.length, 2);
  assert.equal((await call<FlowerDeletedItem[]>("cat", "GET", `/flower-garden/${A.id}/deleted`)).data.length, 0);
  assert.equal((await call("cat", "POST", `/flower-garden/thanks/${fromCat}/restore`)).status, 403);
  assert.equal((await call("amy", "POST", `/flower-garden/thanks/${fromAmy}/restore`)).status, 200);
  assert.equal((await call<FlowerPlotDetail>("zed", "GET", `/flower-garden/${A.id}/plots/bob`)).data.plot.count, 1);
  // 刪除不會把次數還回來：amy 刪掉送 bob 的花，今天仍不能再送 bob
  assert.equal((await call("amy", "DELETE", `/flower-garden/thanks/${fromAmy}`)).status, 200);
  assert.equal((await call("amy", "POST", `/flower-garden/thanks/${fromAmy}/purge`)).status, 200);
  assert.equal((await call("amy", "POST", `/flower-garden/thanks/${fromAmy}/restore`)).status, 404, "永久刪除後就找不到了");
  const stub = await db.prepare("SELECT message, purged_at FROM flower_thanks WHERE id = ?").bind(fromAmy).first<{ message: string; purged_at: string }>();
  assert.equal(stub!.message, "", "永久刪除：那句話立刻清空");
  assert.equal((await call("amy", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "thanks" })).status, 409, "永久刪除後今天仍算送過");
  // 超級管理員：不是成員也能移除與匯出，但不能送
  assert.equal((await call("admin2", "POST", `/flower-garden/${A.id}/thanks`, { to: "bob", kind: "thanks" })).status, 403);
  assert.equal((await call("admin2", "POST", `/flower-garden/thanks/${fromCat}/purge`)).status, 200);
  // 匯出：班主任與超級管理員可以，學員不行
  assert.equal((await call("amy", "GET", `/flower-garden/${A.id}/export`)).status, 403);
  const csv = (await call<FlowerExport>("tia", "GET", `/flower-garden/${A.id}/export`)).data;
  assert.deepEqual(csv.rows[0], ["日期", "時間", "送花的人", "收花的人", "種類", "那句話", "送給自己"]);
  assert.equal(csv.rows.length, 1 + 4, "只匯出沒被刪除的 4 朵");
  assert.ok(csv.rows.some((r) => r[6] === "是" && r[5] === "今天很努力"));

  // 隱藏我的花圃：別人看不到也送不了；本人與班主任看得到（標示已隱藏）
  await call("dan", "POST", `/flower-garden/${A.id}/hide`, { hidden: true });
  const others = (await call<FlowerGardenView>("eve", "GET", `/flower-garden/${A.id}`)).data;
  assert.equal(others.islands.flatMap((i) => i.plots).some((p) => p.memberId === "dan"), false);
  assert.equal((await call("eve", "GET", `/flower-garden/${A.id}/plots/dan`)).status, 404);
  assert.equal((await call("eve", "POST", `/flower-garden/${A.id}/thanks`, { to: "dan", kind: "thanks" })).status, 404);
  const own = (await call<FlowerGardenView>("dan", "GET", `/flower-garden/${A.id}`)).data;
  assert.equal(own.me.hidden, true);
  assert.equal(own.islands.flatMap((i) => i.plots).find((p) => p.memberId === "dan")?.hidden, true);
  assert.ok((await call<FlowerGardenView>("tia", "GET", `/flower-garden/${A.id}`)).data.islands.flatMap((i) => i.plots).some((p) => p.memberId === "dan"));
  await call("dan", "POST", `/flower-garden/${A.id}/hide`, { hidden: false });
  assert.ok((await call<FlowerGardenView>("eve", "GET", `/flower-garden/${A.id}`)).data.islands.flatMap((i) => i.plots).some((p) => p.memberId === "dan"));

  // 草稿課程：學員與其他人看不到
  const D = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "草稿課" })).data.id;
  assert.equal((await call("amy", "GET", `/flower-garden/${D}`)).status, 404);
  assert.equal((await call<FlowerCourses>("amy", "GET", "/flower-garden")).data.courses.some((c) => c.id === D), false);
  assert.equal((await call("admin1", "GET", `/flower-garden/${D}`)).status, 200);
});

test("花園資料表有加進每週備份", () => {
  assert.ok(HOMEWORK_BACKUP_TABLES.flower_thanks?.includes("message"));
  assert.ok(HOMEWORK_BACKUP_TABLES.flower_prefs?.includes("hidden"));
});
