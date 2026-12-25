import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeKV, fakeQueue, fakeR2, openD1 } from "../src/index.ts";

test("假 D1：讀寫、整批退回、抓得到掃整張表的查詢", async () => {
  const db = openD1();
  db.raw.exec("CREATE TABLE t (id TEXT PRIMARY KEY, a INTEGER, b TEXT); CREATE INDEX t_a ON t(a)");
  await db.batch([db.prepare("INSERT INTO t VALUES (?, ?, ?)").bind("x", 1, "一"), db.prepare("INSERT INTO t VALUES (?, ?, ?)").bind("y", 2, null)]);
  assert.equal((await db.prepare("SELECT b FROM t WHERE id = ?").bind("x").first<{ b: string }>())?.b, "一");
  await assert.rejects(db.batch([db.prepare("DELETE FROM t"), db.prepare("INSERT INTO t VALUES ('z', 1, 'a')"), db.prepare("INSERT INTO t VALUES ('z', 1, 'a')")]));
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM t WHERE a > 0").first<{ n: number }>())?.n, 2);
  assert.equal(db.scans.size, 0);
  await db.prepare("SELECT * FROM t WHERE b = ?").bind("一").all();
  assert.deepEqual([...db.scans.values()], [["t"]]);
  await assert.rejects(async () => db.prepare("SELECT 1").bind(...Array(101).fill(1)).all());
});
test("假 R2：分段上傳、讀一段、列出來", async () => {
  const r2 = fakeR2();
  const up = await r2.createMultipartUpload("a/b", { httpMetadata: { contentType: "text/plain" } });
  const parts = [await up.uploadPart(1, new TextEncoder().encode("你好")), await up.uploadPart(2, new TextEncoder().encode("abc"))];
  await up.complete(parts);
  const got = await r2.get("a/b", { range: { offset: 6, length: 2 } });
  assert.equal(await got!.text(), "ab");
  assert.equal(got!.httpMetadata?.contentType, "text/plain");
  assert.deepEqual((await r2.list({ prefix: "a/" })).objects.map((o) => o.key), ["a/b"]);
  await r2.delete(["a/b"]);
  assert.equal(await r2.head("a/b"), null);
});
test("假 KV 與佇列", async () => {
  const kv = fakeKV();
  await kv.put("k", JSON.stringify({ a: 1 }));
  assert.deepEqual(await kv.get<{ a: number }>("k", "json"), { a: 1 });
  const q = fakeQueue<{ id: number }>();
  await q.send({ id: 1 });
  assert.deepEqual(q.sent, [{ id: 1 }]);
});
