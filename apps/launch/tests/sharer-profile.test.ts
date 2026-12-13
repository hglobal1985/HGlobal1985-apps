import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("點選上台者關連詞自動帶入獎銜職稱：用最近填過的（第 1 位或其他上台者），沒填過回空白", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const token = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token;
  const made = (await call<CourseDetail>("POST", "/admin/courses", token, { title: "帶入測試", hostUnit: "寰宇總部" })).data;
  const l1 = made.lessons[0]!.id;
  assert.equal((await call("PATCH", `/admin/lessons/${l1}`, token, { sharer: "王大明", sharerTitle: "資深講師", extraSharers: [{ name: "林小華", rank: "", title: "主持人" }] })).status, 200);
  const q = async (n: string) => (await call<{ rank: string; title: string }>("GET", `/admin/sharer-profile?name=${encodeURIComponent(n)}`, token)).data;
  assert.equal((await q("王大明")).title, "資深講師");
  assert.equal((await q("林小華")).title, "主持人", "其他上台者也查得到");
  assert.deepEqual(await q("沒這個人"), { rank: "", rankLabel: "", title: "", linked: false, shown: "", latestRank: "", profileTitle: "", avatar: null, avatars: [] });
  // 上台者框改職稱＝改這個人的資料（杜杜龍 2026-12-13）：只有會員中心的超級管理員能改；不是就整個不存。
  const bad = await call<{ error?: { message?: string } }>("PATCH", `/admin/lessons/${l1}`, token, { sharerProfiles: [{ name: "王大明", title: "講師" }], sharerTitle: "" });
  assert.equal(bad.status, 403);
  assert.equal((await q("王大明")).title, "資深講師", "沒存成功，教材上的職稱不動");
  // 勾「同步更新獎銜」也一樣：只有超級管理員，不是就整個不存（杜杜龍 2026-12-13）。
  const bad2 = await call("PATCH", `/admin/lessons/${l1}`, token, { sharerRanks: [{ name: "王大明", rank: "Diamond" }], sharerTitle: "" });
  assert.equal(bad2.status, 403);
  assert.equal((await q("王大明")).title, "資深講師");
  assert.equal((await call("GET", "/admin/sharer-profile?name=x")).status, 401, "沒登入不能查");
});
