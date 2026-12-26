/** 封面庫、沒有人在用的檔案、回收桶。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { countFiles } from "../src/domains/ops/storage.ts";
import { purgeTrash } from "../src/domains/media/store.ts";
import { Job } from "../src/kernel/jobs.ts";
import type { CoverPage, LooseDone, LoosePage } from "../src/shared.ts";
import { world } from "./world.ts";

const PIC = "cover/c-night/old.jpg";
const FILE = "blob/up/old.pdf";
const job = (w: Awaited<ReturnType<typeof world>>) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
async function ready() {
  const w = await world();
  const put = (k: string, n: number) => w.env.MEDIA.put(k, new Uint8Array(n), { httpMetadata: { contentType: k.endsWith("pdf") ? "application/pdf" : "image/jpeg" } });
  for (const [k, n] of [[PIC, 300], [FILE, 900], ["cover/c-night/now.jpg", 100], ["yt-audio/abc.m4a", 50], ["thumbs/cover/c-night/old.jpg/480.webp", 10]] as const) await put(k, n);
  w.env.DB.raw.exec("UPDATE courses SET cover_key = 'cover/c-night/now.jpg' WHERE id = 'c-night'");
  // 剛傳的不算沒人在用：當作八天以後再數。
  const later = job(w);
  Object.defineProperty(later, "ms", { value: later.ms + 8 * 86_400_000 });
  await countFiles(later);
  return w;
}
const list = async (w: Awaited<ReturnType<typeof ready>>, tab: string) => (await w.as("super").get(`/api/v3/admin/loose?tab=${tab}`)).body as LoosePage;

test("沒有人在用的：數完就列出來，正在用的、YouTube 聲音檔、縮圖不會在裡面", async () => {
  const w = await ready();
  const pics = await list(w, "pic");
  assert.deepEqual(pics.items.map((x) => [x.key, x.name]), [[PIC, "課程封面"]]);
  assert.deepEqual((await list(w, "file")).items.map((x) => [x.key, x.type, x.pic]), [[FILE, "file", null]]);
  assert.equal(pics.sums.file.bytes, 900);
  assert.ok(pics.at);
  assert.equal((await w.as("president").get("/api/v3/admin/loose?tab=pic")).status, 403);
});

test("丟進回收桶、五秒內復原、救回來、真的刪掉", async () => {
  const w = await ready();
  const me = w.as("super");
  const one = (await me.post("/api/v3/admin/loose/drop?tab=pic", { keys: [PIC] })).body as LooseDone & { undo: { id: string } };
  assert.deepEqual([one.done, one.left], [1, 0]);
  assert.equal((await list(w, "trash")).items[0]!.key, PIC);
  assert.equal((await me.post(`/api/v3/undo/${one.undo.id}`)).status, 200);
  assert.equal((await list(w, "pic")).items.length, 1);
  // 全部
  const all = (await me.post("/api/v3/admin/loose/drop?tab=file", {})).body as LooseDone;
  assert.equal(all.done, 1);
  assert.equal(((await me.post("/api/v3/admin/trash/keep", { keys: [FILE] })).body as LooseDone).done, 1);
  assert.equal((await list(w, "file")).items[0]!.key, FILE);
  await me.post("/api/v3/admin/loose/drop?tab=pic", {});
  const gone = (await me.post("/api/v3/admin/trash/erase", {})).body as LooseDone;
  assert.deepEqual([gone.done, gone.left], [1, 0]);
  assert.equal(await w.env.MEDIA.head(PIC), null);
  assert.equal(await w.env.MEDIA.head("thumbs/cover/c-night/old.jpg/480.webp"), null, "縮圖一起刪");
  assert.ok(await w.env.MEDIA.head("yt-audio/abc.m4a"));
});

test("名單是半夜的，按下去才發現又有人在用：不動它", async () => {
  const w = await ready();
  w.env.DB.raw.exec(`UPDATE courses SET edm_key = '${PIC}' WHERE id = 'c-new'`);
  const r = (await w.as("super").post("/api/v3/admin/loose/drop?tab=pic", {})).body as LooseDone;
  assert.deepEqual([r.done, r.kept, r.left], [0, 1, 0]);
  assert.equal((await list(w, "trash")).items.length, 0);
  // 已經在回收桶、又被拿去用的：刪的時候也不刪。
  w.env.DB.raw.exec(`INSERT INTO file_trash (key, bytes, at, purge_at) VALUES ('${PIC}', 300, '2026-01-01', '2026-01-31')`);
  assert.equal(((await w.as("super").post("/api/v3/admin/trash/erase", { keys: [PIC] })).body as LooseDone).kept, 1);
  assert.ok(await w.env.MEDIA.head(PIC));
  await purgeTrash(job(w));
  assert.ok(await w.env.MEDIA.head(PIC));
});

test("正在用的封面：分五種、可以打字找", async () => {
  const w = await ready();
  const r = (await w.as("super").get("/api/v3/admin/covers?kind=list")).body as CoverPage;
  const night = r.items.find((x) => x.id === "c-night")!;
  assert.match(night.pic, /now\.jpg/);
  assert.equal(night.path, "/night/2026");
  const none = (await w.as("super").get(`/api/v3/admin/covers?kind=list&q=${encodeURIComponent("找不到的字")}`)).body as CoverPage;
  assert.deepEqual([none.items.length, none.counts.list], [0, 0]);
  // 沒有指定哪一種：給第一種有東西的，打開才不會是空的。
  const first = (await w.as("super").get("/api/v3/admin/covers")).body as CoverPage;
  assert.ok(first.items.length && first.counts[first.kind] >= first.items.length, JSON.stringify(first.counts));
});
