import assert from "node:assert/strict";
import { test } from "node:test";
import { putLockerUploadPart } from "../src/core/locker.ts";
import type { Env } from "../src/d1.ts";

test("儲存櫃分段上傳：只能寫進自己儲存櫃資料夾裡的檔案", async () => {
  const got: string[] = [];
  const env = { MEDIA: { resumeMultipartUpload: (key: string) => ({ uploadPart: async (n: number) => (got.push(key), { partNumber: n, etag: "e" }) }) } } as unknown as Env;
  const data = new ArrayBuffer(10);
  assert.deepEqual(await putLockerUploadPart(env, "u-1", "locker/u-1/abc12345.mp4", "up", 1, data), { partNumber: 1, etag: "e" });
  for (const bad of ["locker/u-2/abc12345.mp4", "locker/u-1/../u-2/abc12345.mp4", "audio/x/abc12345.mp4", "locker/u-1/abc12345.mp4/x"]) await assert.rejects(() => putLockerUploadPart(env, "u-1", bad, "up", 1, data));
  await assert.rejects(() => putLockerUploadPart(env, "u-1", "locker/u-1/abc12345.mp4", "up", 0, data));
  assert.equal(got.length, 1);
});

test("儲存櫃 YouTube 連結：認得各種網址寫法，其他連結不算", async () => {
  const { lockerYoutubeId } = await import("../src/contract/locker.ts");
  const id = (url: string) => lockerYoutubeId({ kind: "link", url });
  assert.equal(id("https://youtu.be/dQw4w9WgXcQ?si=abc"), "dQw4w9WgXcQ");
  assert.equal(id("https://www.youtube.com/watch?v=dQw4w9WgXcQ&t=10s"), "dQw4w9WgXcQ");
  assert.equal(id("https://m.youtube.com/shorts/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(id("https://youtube.com/live/dQw4w9WgXcQ"), "dQw4w9WgXcQ");
  assert.equal(id("https://www.youtube.com/@channel"), null);
  assert.equal(id("https://example.com/watch?v=dQw4w9WgXcQ"), null);
  assert.equal(lockerYoutubeId({ kind: "video", url: "https://youtu.be/dQw4w9WgXcQ" }), null);
});
