import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

const call = (env: Env, who: string, method: string, path: string, body?: BodyInit, type = "application/json") =>
  handleApi(new Request("https://x" + path, { method, headers: { authorization: `Bearer dev:${who}`, "content-type": type }, body }), env);

test("背景音樂：只有超級管理員能新增／刪除，所有人能讀清單與音檔，音檔存 R2", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), FILES: bucket, DEV_LOGIN: "on" };
  const bytes = new Uint8Array([1, 2, 3, 4, 5, 6, 7, 8]);
  // 一般會員不能新增
  assert.equal((await call(env, "amy", "POST", "/api/admin/music?title=x", bytes, "audio/mp4")).status, 403);
  // 超級管理員：格式不對、空檔會被擋
  assert.equal((await call(env, "admin1", "POST", "/api/admin/music?title=x", bytes, "text/html")).status, 400);
  assert.equal((await call(env, "admin1", "POST", "/api/admin/music?title=x", new Uint8Array(), "audio/mp4")).status, 400);
  const ok = await call(env, "admin1", "POST", `/api/admin/music?title=${encodeURIComponent("花園的微風")}`, bytes, "audio/mp4");
  assert.equal(ok.status, 200);
  const { track } = (await ok.json()) as { track: { id: string; title: string; size: number } };
  assert.equal(track.title, "花園的微風");
  assert.deepEqual(bucket.keys(), [`music/${track.id}`]);
  // 一般會員能讀清單、音檔（含分段讀取）
  const list = (await (await call(env, "amy", "GET", "/api/music")).json()) as { tracks: { id: string }[] };
  assert.equal(list.tracks.length, 1);
  const full = await call(env, "amy", "GET", `/api/music/${track.id}/file`);
  assert.equal(full.headers.get("content-type"), "audio/mp4");
  assert.equal((await full.arrayBuffer()).byteLength, 8);
  const part = await handleApi(new Request(`https://x/api/music/${track.id}/file`, { headers: { authorization: "Bearer dev:amy", range: "bytes=2-4" } }), env);
  assert.equal(part.status, 206);
  assert.deepEqual([...new Uint8Array(await part.arrayBuffer())], [3, 4, 5]);
  // 一般會員不能刪；超級管理員刪除後 R2 也清掉
  assert.equal((await call(env, "amy", "DELETE", `/api/admin/music/${track.id}`)).status, 403);
  assert.equal((await call(env, "admin1", "DELETE", `/api/admin/music/${track.id}`)).status, 200);
  assert.equal(bucket.keys().length, 0);
  assert.equal(((await (await call(env, "amy", "GET", "/api/music")).json()) as { tracks: unknown[] }).tracks.length, 0);
});

test("背景音樂：訪客（沒登入）也能讀公開清單與音檔，但不能新增／刪除", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), FILES: bucket, DEV_LOGIN: "on" };
  const bytes = new Uint8Array([9, 8, 7, 6]);
  const ok = await call(env, "admin1", "POST", "/api/admin/music?title=x", bytes, "audio/mp4");
  const { track } = (await ok.json()) as { track: { id: string } };
  const guest = (path: string, init: RequestInit = {}) => handleApi(new Request("https://x" + path, init), env);
  const list = (await (await guest("/api/public/music")).json()) as { tracks: { id: string }[] };
  assert.equal(list.tracks.length, 1);
  const full = await guest(`/api/public/music/${track.id}/file`);
  assert.equal(full.status, 200);
  assert.equal((await full.arrayBuffer()).byteLength, 4);
  const part = await guest(`/api/public/music/${track.id}/file`, { headers: { range: "bytes=1-2" } });
  assert.equal(part.status, 206);
  assert.equal((await guest("/api/public/music/nope/file")).status, 404);
  // 原本需要登入的網址、新增、刪除對訪客仍然是 401
  assert.equal((await guest("/api/music")).status, 401);
  assert.equal((await guest("/api/admin/music?title=x", { method: "POST", body: bytes, headers: { "content-type": "audio/mp4" } })).status, 401);
  assert.equal((await guest(`/api/admin/music/${track.id}`, { method: "DELETE" })).status, 401);
});
