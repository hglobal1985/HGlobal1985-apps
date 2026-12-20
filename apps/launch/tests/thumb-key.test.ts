import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOB_KEY_RE, blobThumbKey, freshThumbKey } from "../src/core/file-blobs.ts";

test("換封面用新檔名：網址跟著變、還是合法的檔案庫檔名、不會越接越長", async () => {
  const h = "a".repeat(64);
  const k1 = freshThumbKey(blobThumbKey(h));
  await new Promise((r) => setTimeout(r, 5));
  const k2 = freshThumbKey(k1);
  assert.notEqual(k1, k2);
  assert.ok(BLOB_KEY_RE.test(k1) && BLOB_KEY_RE.test(k2));
  assert.match(k2, new RegExp(`^blob/aa/${h}\\.[0-9a-z]+\\.t\\.jpg$`));
  assert.match(freshThumbKey("locker/u1/abc.t.jpg"), /^locker\/u1\/abc\.[0-9a-z]+\.t\.jpg$/);
});
