import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { ExploreCard, ExploreView, RankView } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

const setup = () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  return { env, call };
};

test("公開探索：所有人看得到課程、項目與獎勵；草稿看不到；名單成績不外露", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星", summary: "說明" })).data;
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
  const r = await call("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"], rewardCash: 100, rewardGift: "保溫杯", rewardSticker: "小花貼紙" });
  assert.equal(r.status, 200);
  // 還是草稿：外人看不到
  assert.equal((await call<ExploreCard[]>("zoe", "GET", "/explore")).data.length, 0);
  assert.equal((await call("zoe", "GET", `/explore/${id}`)).status, 404);
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  const list = (await call<ExploreCard[]>("zoe", "GET", "/explore")).data;
  assert.equal(list.length, 1);
  assert.equal(list[0].joined, false);
  assert.equal(list[0].hasPassword, false);
  const v = (await call<ExploreView>("zoe", "GET", `/explore/${id}`)).data;
  assert.equal(v.lessonsDetail[0].items[0].name, "心得");
  assert.deepEqual(v.lessonsDetail[0].items[0].reward, { cash: 100, gift: "保溫杯", sticker: "小花貼紙" });
  assert.ok(!JSON.stringify(v).includes("joinPassword") && !JSON.stringify(v).includes("zoe"), "公開內容沒有密碼與名單");
  // 沒加入還是不能看課程內容
  assert.equal((await call("zoe", "GET", `/activities/${id}`)).status, 403);
});

test("加入密碼：3～12 位數字；沒設不能從清單加入；連結加入不用密碼；已加入的人看得到密碼", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  // 沒設密碼：不能從清單加入
  assert.equal((await call("amy", "POST", `/explore/${id}/join`, { password: "123" })).status, 403);
  // 密碼格式
  for (const bad of ["12", "1234567890123", "12ab", "１２３"]) assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { joinPassword: bad })).status, 400, bad);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { joinPassword: "2468" })).status, 200);
  assert.equal((await call<ExploreCard[]>("amy", "GET", "/explore")).data[0].hasPassword, true);
  // 錯誤密碼
  assert.equal((await call("amy", "POST", `/explore/${id}/join`, { password: "1111" })).status, 400);
  assert.equal((await call("amy", "GET", `/activities/${id}`)).status, 403);
  // 正確密碼：成為學員
  assert.equal((await call("amy", "POST", `/explore/${id}/join`, { password: "2468" })).status, 200);
  const mine = (await call<{ role: string; activity: { joinPassword: string | null; joinCode: string } }>("amy", "GET", `/activities/${id}`)).data;
  assert.equal(mine.role, "student");
  assert.equal(mine.activity.joinPassword, "2468", "已加入的人看得到密碼");
  assert.equal(mine.activity.joinCode, "", "學員看不到加入連結代碼");
  assert.equal((await call<ExploreCard[]>("amy", "GET", "/explore")).data[0].joined, true);
  // 用連結加入不用密碼
  assert.equal((await call("bob", "POST", `/join/${(await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode}`)).status, 200);
  // 取消密碼
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { joinPassword: "" })).status, 200);
  assert.equal((await call<ExploreCard[]>("amy", "GET", "/explore")).data[0].hasPassword, false);
});

test("實體獎勵：獎金金額檢查、可清除；組別獎勵依整組平均分數排名、給每位成員，老師才看得到名單", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
  assert.equal((await call("admin1", "POST", `/lessons/${l1}/items`, { name: "x", mode: "fixed", points: 5, kinds: ["text"], rewardCash: -5 })).status, 400);
  assert.equal((await call("admin1", "POST", `/lessons/${l1}/items`, { name: "x", mode: "fixed", points: 5, kinds: ["text"], rewardCash: 9999999 })).status, 400);
  const iid = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"], rewardCash: 50 })).data.id;
  assert.equal((await call("admin1", "PATCH", `/items/${iid}`, { rewardCash: null, rewardGift: "筆記本" })).status, 200);
  const lessons = (await call<{ lessons: { items: { reward: { cash: number | null; gift: string } }[] }[] }>("admin1", "GET", `/activities/${id}`)).data.lessons;
  assert.deepEqual(lessons[0].items[0].reward, { cash: null, gift: "筆記本", sticker: "" });
  // 兩組：A 組 2 人、B 組 1 人
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  const ga = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, { name: "A 組" })).data.id;
  const gb = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, { name: "B 組" })).data.id;
  for (const s of ["amy", "bob", "cat"]) await call(s, "POST", `/join/${code}`);
  for (const [s, g] of [["amy", ga], ["bob", ga], ["cat", gb]] as const) await call("admin1", "POST", `/activities/${id}/people/${s}`, { action: "group", groupId: g });
  // 沒有分數時全部 0 分：先只驗證設定與回傳格式
  assert.equal((await call("amy", "PUT", `/activities/${id}/group-rewards`, { rewards: [] })).status, 403, "學員不能設定");
  assert.equal((await call("admin1", "PUT", `/activities/${id}/group-rewards`, { rewards: [{ rank: 1, cash: 300, gift: "", sticker: "金色貼紙" }, { rank: 2, gift: "鉛筆" }, { rank: 1, cash: 1 }] })).status, 400, "名次不能重複");
  assert.equal((await call("admin1", "PUT", `/activities/${id}/group-rewards`, { rewards: [{ rank: 1, cash: 300, sticker: "金色貼紙" }, { rank: 2, gift: "鉛筆" }, { rank: 3 }] })).status, 200);
  const rk = (await call<RankView>("admin1", "GET", `/activities/${id}/ranking`)).data;
  assert.equal(rk.groupRewards.length, 2, "沒有任何獎勵內容的名次不會存");
  // 全部 0 分：一律不顯示（杜杜龍 2026-12-03），隱藏數＝2 組
  assert.equal(rk.houses.length, 0);
  assert.equal(rk.hidden, 2);
});

test("班主任與助教權限一樣：都能設定課程、項目、組別獎勵；學員不行", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  const t = (await call<{ code: string }>("admin1", "POST", `/activities/${id}/invites`, { role: "teacher" })).data.code;
  assert.equal((await call("tina", "POST", `/invite/${encodeURIComponent(t)}`)).status, 200);
  const v = (await call<{ role: string }>("tina", "GET", `/activities/${id}`)).data;
  assert.equal(v.role, "teacher", "保留實際身分給畫面顯示「班主任」");
  const l = await call<{ id: string }>("tina", "POST", `/activities/${id}/lessons`, { title: "第一堂" });
  assert.equal(l.status, 200, "班主任也能新增堂");
  assert.equal((await call("tina", "PATCH", `/activities/${id}`, { joinPassword: "1357" })).status, 200);
  assert.equal((await call("tina", "PUT", `/activities/${id}/group-rewards`, { rewards: [{ rank: 1, gift: "筆" }] })).status, 200);
  assert.equal((await call("amy", "POST", `/explore/${id}/join`, { password: "1357" })).status, 200);
  assert.equal((await call("amy", "PATCH", `/activities/${id}`, { joinPassword: "9" })).status, 403, "學員不能改");
});

test("金幣：每次繳交 +1（每項只算一次）、超級管理員可調整、證書總成績＝本課程獲得金幣", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "金幣課" })).data;
  const l = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
  const it = (await call<{ id: string }>("admin1", "POST", `/lessons/${l}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] })).data.id;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  await call("amy", "POST", `/join/${code}`);
  await call("amy", "POST", `/items/${it}/entries`, { kind: "text", body: "心得" });
  await call("amy", "POST", `/items/${it}/submit`, {});
  await call("amy", "POST", `/items/${it}/unsubmit`);
  await call("amy", "POST", `/items/${it}/submit`, {});
  let farm = (await call<{ coins: number; earned: number; submitCoin: number }>("amy", "GET", `/activities/${id}/farm`)).data;
  assert.equal(farm.coins, 1, "重複送出只算一次");
  assert.equal(farm.earned, 1);
  assert.equal((await call("amy", "PUT", "/admin/coin-rules", { submit: 9 })).status, 403, "只有超級管理員可以改");
  assert.equal((await call("admin1", "PUT", "/admin/coin-rules", { submit: 5, tasks: { first_submit: 12 } })).status, 200);
  farm = (await call("amy", "GET", `/activities/${id}/farm`)).data as typeof farm;
  assert.equal(farm.submitCoin, 5);
  const tasks = (await call<{ tasks: { id: string; reward: number }[] }>("amy", "GET", `/activities/${id}/farm`)).data.tasks;
  assert.equal(tasks.find((x) => x.id === "first_submit")?.reward, 12);
  assert.ok(tasks.length >= 10, "任務變多了");
  assert.equal((await call("amy", "POST", `/activities/${id}/tasks/first_submit/claim`)).status, 200);
  const cert = (await call<{ total: number }>("amy", "GET", `/activities/${id}/certificate`)).data;
  assert.equal(cert.total, 13, "證書總成績＝1＋12");
});

test("截止提醒：截止前 24 小時、2 小時各提醒沒交的人一次；老師能看到沒交名單", async () => {
  const { env, call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open", autoRemind: true });
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂", dueAt: new Date(Date.now() + 20 * 3600_000).toISOString() })).data.id;
  await call("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] });
  await call("amy", "POST", `/join/${code}`);
  const notices = async () => ((await call<{ title: string }[]>("amy", "GET", "/notices")).data as unknown as { notices?: { title: string }[] }).notices ?? (await call<{ title: string }[]>("amy", "GET", "/notices")).data;
  const { scheduled } = await import("../src/api.ts");
  await scheduled(env);
  await scheduled(env); // 同一階段不會重複提醒
  const t1 = JSON.stringify(await notices());
  assert.equal(t1.split("作業 24 小時內截止").length - 1, 1);
  // 改成 1.5 小時後截止：再提醒一次「2 小時」
  await call("admin1", "PATCH", `/lessons/${l1}`, { dueAt: new Date(Date.now() + 90 * 60_000).toISOString() });
  await scheduled(env);
  assert.ok(JSON.stringify(await notices()).includes("作業 2 小時後截止"));
  const nr = (await call<{ people: { name: string }[] }>("admin1", "GET", `/lessons/${l1}/not-submitted`)).data;
  assert.equal(nr.people.length, 1);
  assert.equal((await call("amy", "GET", `/lessons/${l1}/not-submitted`)).status, 403, "學員看不到名單");
});
