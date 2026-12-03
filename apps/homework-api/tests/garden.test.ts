import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { GARDEN_CELL, gardenLayout, type GlobalGardenView, type MemberCourseView } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("花園地圖排版：一圈一圈往外，位置不重疊", () => {
  const pts = gardenLayout(60);
  assert.equal(pts.length, 60);
  assert.equal(pts[0].ring, 1);
  assert.ok(Math.max(...pts.map((p) => p.ring)) >= 3, "60 座至少三圈");
  for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= GARDEN_CELL * 0.8, `第 ${i + 1} 與 ${j + 1} 座太近`);
  const rs = pts.map((p) => Math.hypot(p.x, p.y));
  assert.ok(rs[0] < rs[59], "第 1 名最靠近中央");
});

test("後花園：不分課程、依經驗值由內而外、老師也在裡面、優秀作品綜合所有課程", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const mk = async (title: string) => {
    const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title })).data;
    const l = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
    const it = (await call<{ id: string }>("admin1", "POST", `/lessons/${l}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] })).data.id;
    const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
    await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
    return { id, it, code };
  };
  const A = await mk("美力之星");
  const B = await mk("營養有道");
  for (const s of ["amy", "bob"]) await call(s, "POST", `/join/${A.code}`);
  await call("amy", "POST", `/join/${B.code}`);
  const sub = async (who: string, it: string) => {
    await call(who, "POST", `/items/${it}/entries`, { kind: "text", body: "心得" });
    await call(who, "POST", `/items/${it}/submit`, {});
  };
  await sub("amy", A.it);
  await sub("amy", B.it);
  await sub("bob", A.it);
  let pickId = "";
  for (const aid of [A.id, B.id]) for (const q of (await call<{ submission: { id: string } }[]>("admin1", "GET", `/activities/${aid}/queue`)).data) {
    await call("admin1", "POST", `/submissions/${q.submission.id}/grade`, {});
    if (aid === B.id) pickId = q.submission.id;
  }
  await call("admin1", "POST", `/submissions/${pickId}/showcase`, { on: true });
  const g = (await call<GlobalGardenView>("cat", "GET", "/garden")).data; // 還沒加入任何課程的人也看得到
  assert.deepEqual(g.members.slice(0, 2).map((m) => m.memberId), ["amy", "bob"], "經驗值高的在內圈");
  assert.ok(g.members.some((m) => m.memberId === "admin1" && m.staff), "老師也列在花園裡、有皇冠標記");
  assert.ok(g.members.some((m) => m.memberId === "cat" && m.courses.length === 0), "進入過 App、還沒加入任何課程的人也在花園裡");
  assert.deepEqual(g.members.map((m) => m.pos), g.members.map((_, i) => i + 1));
  assert.equal(g.members[0]!.courses.length, 2);
  assert.ok(g.members[0]!.xp > g.members[1]!.xp);
  // 參觀某位的某門課程：不是這門課的成員不能看
  const v = (await call<MemberCourseView>("cat", "GET", `/garden/amy/course/${B.id}`)).data;
  assert.equal(v.activity.title, "營養有道");
  assert.equal(v.lessons[0]!.items[0]!.status, "graded");
  assert.equal((await call("cat", "GET", `/garden/bob/course/${B.id}`)).status, 404);
  // 優秀作品綜合所有課程顯示在名片，沒加入那門課程的人也能欣賞
  assert.equal(g.members.find((m) => m.memberId === "amy")?.picks[0]?.courseTitle, "營養有道");
  assert.equal((await call("cat", "GET", `/submissions/${pickId}`)).status, 200);
  // 全站任務：沒加入課程的 cat 逛後花園、參觀別人、欣賞優秀作品，都能領金幣（整個 App 只能領一次）
  const gt = async () => (await call<{ tasks: { id: string; progress: number; done: boolean; claimed: boolean }[] }>("cat", "GET", "/farm/tasks")).data.tasks;
  const done = (await gt()).filter((t) => t.done).map((t) => t.id);
  assert.deepEqual(done.sort(), ["g_garden", "g_pick1", "g_visit1"]);
  assert.equal((await call("cat", "POST", "/farm/tasks/g_visit5/claim")).status, 400, "沒達成不能領");
  assert.equal((await call<{ coins: number }>("cat", "POST", "/farm/tasks/g_visit1/claim")).data.coins, 3);
  assert.equal((await call("cat", "POST", "/farm/tasks/g_visit1/claim")).status, 400, "只能領一次");
  assert.equal((await gt()).find((t) => t.id === "g_visit1")?.claimed, true);
});
