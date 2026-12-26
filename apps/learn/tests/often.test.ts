/** 常用的後台頁：跟著帳號走、只列他能用的、最近常用的在前面。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { OftenPages } from "../src/shared.ts";
import { world } from "./world.ts";

test("只列自己的、現在還能用的頁；一般會員看不到", async () => {
  const w = await world();
  const add = w.env.DB.raw.prepare("INSERT INTO page_uses (member_id, code, n, last_at) VALUES (?, ?, ?, ?)");
  const at = (days: number) => new Date(Date.now() - days * 86_400_000).toISOString();
  for (const [code, n, days] of [["today", 99, 0], ["cost", 4, 0], ["health", 9, 0], ["log", 30, 90], ["gone-page", 50, 0]] as const) add.run("super", code, n, at(days));
  add.run("secretary", "cost", 5, at(0));
  assert.deepEqual((await w.as("super").get<OftenPages>("/admin/often")).body.codes, ["health", "cost", "log"]);
  assert.deepEqual((await w.as("secretary").get<OftenPages>("/admin/often")).body.codes, [], "以前能用、現在不能用的不列");
  assert.equal((await w.as("consumer").get("/admin/often")).status, 403);
});
