import assert from "node:assert/strict";
import { test } from "node:test";
import { moveOwnerNumber, viewPublic } from "../src/my-lists.ts";
import { libOf2 } from "../src/core/library.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("換會員編號：清單與書櫃網址換成新編號，舊網址仍找得到", async () => {
  const db = createTestDb();
  await db.prepare("INSERT INTO my_lists (id, owner_sub, owner_name, number, title, slug, position) VALUES ('l1', 'u1', '甲', 'tw111', '清單', 'abc123', 1)").run();
  await db.prepare("INSERT INTO libraries (member_sub, number) VALUES ('u1', 'tw111')").run();
  await moveOwnerNumber(db, "u1", "0569612");
  const row = await db.prepare("SELECT number FROM my_lists WHERE id = 'l1'").first<{ number: string }>();
  assert.equal(row?.number, "0569612");
  assert.equal((await viewPublic(db, "0569612", "abc123", "", null, "", "")).title, "清單");
  assert.equal((await viewPublic(db, "tw111", "abc123", "", null, "", "")).title, "清單"); // 舊網址
  assert.equal((await libOf2(db, "tw111"))?.member_sub, "u1");
  // 再換一次：最早的舊編號也跟著指到最新的
  await moveOwnerNumber(db, "u1", "999888");
  assert.equal((await viewPublic(db, "tw111", "abc123", "", null, "", "")).title, "清單");
});
