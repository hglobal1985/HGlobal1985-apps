import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { GARDEN_CELL, gardenLayout, type GardenView } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { orderByScore, positionsFor } from "../src/garden.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

test("排名排序：總分高在前、同分先加入在前、結果固定", () => {
  const list = [
    { id: "c", total: 5, joinedAt: "2026-12-02T01" },
    { id: "a", total: 10, joinedAt: "2026-12-02T03" },
    { id: "b", total: 10, joinedAt: "2026-12-02T02" },
  ];
  assert.deepEqual(orderByScore(list), ["b", "a", "c"]);
  assert.deepEqual(orderByScore([...list].reverse()), ["b", "a", "c"]);
});

test("每天結算：有今天的紀錄就照它，當天新加入的接在最後，退出的補位", () => {
  const list = [
    { id: "a", total: 1, joinedAt: "1" },
    { id: "b", total: 99, joinedAt: "2" },
    { id: "n", total: 500, joinedAt: "9" },
  ];
  // 沒有紀錄：現在結算（高分在前）
  const first = positionsFor(list, null);
  assert.equal(first.fresh, true);
  assert.equal(first.pos.get("n"), 1);
  // 有今天的紀錄（a、b、x）：分數再怎麼變，位置不動；x 退出後補位；n 是新加入的排在最後
  const snap = new Map([["a", 1], ["b", 2], ["x", 3]]);
  const r = positionsFor(list, snap);
  assert.equal(r.fresh, false);
  assert.deepEqual([...r.pos.entries()].sort((p, q) => p[1] - q[1]), [["a", 1], ["b", 2], ["n", 3]]);
});

test("花園地圖排版：一圈一圈往外，位置不重疊", () => {
  const pts = gardenLayout(60);
  assert.equal(pts.length, 60);
  assert.equal(pts[0].ring, 1);
  assert.ok(Math.max(...pts.map((p) => p.ring)) >= 3, "60 座至少三圈");
  for (let i = 0; i < pts.length; i += 1) for (let j = i + 1; j < pts.length; j += 1) assert.ok(Math.hypot(pts[i].x - pts[j].x, pts[i].y - pts[j].y) >= GARDEN_CELL * 0.8, `第 ${i + 1} 與 ${j + 1} 座太近`);
  const rs = pts.map((p) => Math.hypot(p.x, p.y));
  assert.ok(rs[0] < rs[59], "第 1 名最靠近中央");
});

test("後花園：位置公開、分數有限制、優秀作品有記號、當天不亂跳", async () => {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂" })).data.id;
  const i1 = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] })).data.id;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open", joinApproval: false });
  for (const s of ["amy", "bob", "cat"]) await call(s, "POST", `/join/${code}`);
  // amy 交作業、被評分，老師把它選為優秀作品
  await call("amy", "POST", `/items/${i1}/entries`, { kind: "text", body: "我的心得" });
  assert.equal((await call("amy", "POST", `/items/${i1}/submit`, {})).status, 200);
  const sub = (await call<{ submission: { id: string } }[]>("admin1", "GET", `/activities/${id}/queue`)).data[0].submission.id;
  assert.equal((await call("admin1", "POST", `/submissions/${sub}/grade`, { comment: "很棒" })).status, 200);
  assert.equal((await call("admin1", "POST", `/submissions/${sub}/showcase`, {})).status, 200);
  const r0 = await call<GardenView>("amy", "GET", `/activities/${id}/garden`);
  assert.equal(r0.status, 200);
  assert.equal(r0.data.members.length, 3);
  assert.deepEqual(r0.data.members.map((m) => m.pos), [1, 2, 3]);
  assert.equal(r0.data.members[0].memberId, "amy");
  const me = r0.data.members.find((m) => m.mine)!;
  assert.equal(me.memberId, "amy");
  assert.equal(me.pos, 1, "有分數的 amy 排第一");
  assert.equal(me.picks.length, 1, "優秀作品有記號");
  assert.equal(me.picks[0].submissionId, sub);
  assert.equal(me.crops, "g");
  assert.equal(me.country, null, "沒有國家資料時為 null");
  assert.equal(r0.data.members.find((m) => m.memberId === "bob")!.total, null, "別人的分數不給（作業沒開同組互看分數）");
  assert.notEqual(me.total, null, "自己的分數給");
  assert.equal((await call<GardenView>("admin1", "GET", `/activities/${id}/garden`)).data.members.every((m) => m.total !== null), true, "老師看得到分數");
  assert.equal((await call("nobody", "GET", `/activities/${id}/garden`)).status, 403, "沒加入的人不能看");
  // 當天結算過了：再問一次，位置不變
  const r1 = await call<GardenView>("bob", "GET", `/activities/${id}/garden`);
  assert.deepEqual(r1.data.members.map((m) => m.memberId), r0.data.members.map((m) => m.memberId));
  assert.equal(r1.data.members[0].prevPos, null, "第一天沒有前一天的紀錄");
  assert.equal(r1.data.lessons[0].items, 1);
  assert.equal(me.crops.length, 1);
});
