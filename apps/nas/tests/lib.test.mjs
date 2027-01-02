import assert from "node:assert/strict";
import { mkdtemp, symlink, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { inside, rangeOf, scan } from "../lib.mjs";

test("只拿一段", () => {
  assert.deepEqual([rangeOf("bytes=5-", 10), rangeOf("bytes=-3", 10), rangeOf("bytes=2-99", 10), rangeOf("bytes=10-", 10), rangeOf("亂寫", 10)], [{ from: 5, to: 9 }, { from: 7, to: 9 }, { from: 2, to: 9 }, "bad", null]);
});
test("資料夾讀不到要說，不可以當成空的；捷徑指到外面的不給；隱藏檔不看", async () => {
  await assert.rejects(scan("/沒有這個資料夾"));
  const [root, out] = [await mkdtemp(join(tmpdir(), "a-")), await mkdtemp(join(tmpdir(), "b-"))];
  await writeFile(join(out, "秘密.mp4"), "x");
  await symlink(join(out, "秘密.mp4"), join(root, "外面.mp4"));
  await writeFile(join(root, ".暫存.mp4"), "x");
  assert.equal(await inside(root, join(root, "外面.mp4")), null);
  assert.equal((await scan(root)).size, 0);
});
