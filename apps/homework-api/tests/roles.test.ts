import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { GardenView, PeopleView } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("簡易數字代碼、副組長、後花園老師與組長標示、日期驗證", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = unknown>(who: string, method: string, path: string, body?: unknown) => {
    const r = await handleApi(new Request("https://x/api" + path, { method, headers: { authorization: `Bearer dev:${who}`, "content-type": "application/json" }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: r.status, data: (await r.json().catch(() => null)) as T };
  };
  const id = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "課" })).data.id;
  // 加入碼＝4 位數數字
  const a = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity;
  assert.match(a.joinCode, /^[1-9]\d{3}$/);
  const gid = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, { name: "第 1 組" })).data.id;
  const inv = (await call<{ code: string }>("admin1", "POST", `/activities/${id}/invites`, { role: "leader", groupId: gid })).data.code;
  assert.match(inv, /^[1-9]\d{3}$/);
  // 日期驗證
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { startsOn: "2027/1/1" })).status, 400);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { startsOn: "2027-08-01", endsOn: "2027-01-01" })).status, 400, "結束不能早於開始");
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { startsOn: "2027-01-01", endsOn: "2027-08-01" })).status, 200);
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  // 三位學員加入並分組；amy 當組長、bob 當副組長
  for (const s of ["amy", "bob", "cat"]) {
    await call(s, "POST", `/join/${a.joinCode}`);
    await call("admin1", "POST", `/activities/${id}/people/${s}`, { action: "approve" });
  }
  await call("admin1", "POST", `/activities/${id}/people/amy`, { action: "group", groupId: gid });
  await call("admin1", "POST", `/activities/${id}/people/bob`, { action: "group", groupId: gid });
  await call("admin1", "POST", `/activities/${id}/people/amy`, { action: "leader" });
  assert.equal((await call("cat", "POST", `/activities/${id}/people/bob`, { action: "vice", on: true })).status, 403, "學員不能指定副組長");
  assert.equal((await call("amy", "POST", `/activities/${id}/people/bob`, { action: "vice", on: true })).status, 200, "組長可以指定");
  assert.equal((await call("amy", "POST", `/activities/${id}/people/amy`, { action: "vice", on: true })).status, 400, "組長本人不能同時是副組長");
  const ppl = (await call<PeopleView>("admin1", "GET", `/activities/${id}/people`)).data;
  assert.equal(ppl.groups[0]!.members.find((m) => m.memberId === "bob")?.isVice, true);
  // 副組長有組長的批改權限（看得到批改佇列）
  assert.equal((await call("bob", "GET", `/activities/${id}/queue`)).status, 200);
  // 後花園：組長標示、老師出現在 teachers
  const g = (await call<GardenView>("amy", "GET", `/activities/${id}/garden`)).data;
  assert.equal(g.members.find((m) => m.memberId === "amy")?.isLeader, true);
  assert.equal(g.members.find((m) => m.memberId === "bob")?.isVice, true);
  assert.ok(g.teachers.some((t) => t.memberId === "admin1"));
  assert.ok(!g.members.some((m) => m.memberId === "admin1"), "老師不排名");
});
