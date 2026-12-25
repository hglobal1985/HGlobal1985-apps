/** 儲存空間：每一個檔案都算得到是哪一類、是誰的；圖片畫質：和繳作業共用同一份、可以復原。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { domains } from "../src/domains/index.ts";
import { FILE_TABLES, countFiles } from "../src/domains/ops/storage.ts";
import { Job } from "../src/kernel/jobs.ts";
import type { PicturesPage, StoragePage } from "../src/shared.ts";
import { world } from "./world.ts";

test("每一張存檔案的表，儲存空間都算得到", () => {
  const all = domains.flatMap((d) => Object.entries(d.tables).filter(([, r]) => r.files?.length).map(([t]) => t));
  assert.deepEqual(all.filter((t) => !FILE_TABLES[t]), [], "這幾張表有檔案，要在 domains/ops/storage.ts 的 FILE_TABLES 加一行");
});

test("數一次檔案：分得出哪一類、哪個中心、哪些沒有人在用", async () => {
  const w = await world();
  const db = w.env.DB.raw;
  const course = db.prepare("SELECT c.id, c.title, h.unit_id FROM courses c JOIN course_hosts h ON h.course_id = c.id AND h.pos = 0 WHERE h.unit_id IS NOT NULL LIMIT 1").get() as { id: string; title: string; unit_id: string };
  const lesson = db.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 1").get(course.id) as { id: string };
  db.prepare("INSERT INTO attachments (id, lesson_id, name, kind, type, file_key, created_at) VALUES ('a-big', ?, '大簡報.pdf', 'file', 'pdf', 'blob/up/big.pdf', '2026-01-01')").run(lesson.id);
  db.prepare("INSERT INTO blobs (hash, key, thumb_key, bytes, type, created_at) VALUES ('h1', 'blob/up/big.pdf', 'blob/t/big.jpg', 5000, 'application/pdf', '2026-01-01')").run();
  db.prepare("INSERT INTO locker_files (id, owner_id, kind, name, file_key, code, by_id, created_at, updated_at) VALUES ('f1', 'partner', 'video', '只有我知道.mp4', 'blob/up/mine.mp4', '2026-abc', 'partner', '2026-01-01', '2026-01-01')").run();
  db.prepare("INSERT INTO file_trash (key, at, purge_at) VALUES ('cover/x/old.jpg', '2026-12-01', '2026-12-31')").run();
  const put = (key: string, size: number) => w.env.MEDIA.put(key, new Uint8Array(size));
  await put("blob/up/big.pdf", 5000);
  await put("blob/t/big.jpg", 100);
  await put("blob/up/mine.mp4", 9000);
  await put("cover/x/old.jpg", 300);
  await put("thumbs/cover/x/a.jpg/480.webp", 50);
  await put("yt-audio/abc.m4a", 20000);
  await put("backup/d1/x.gz", 700);
  await put("cover/x/lost.jpg", 40);
  const page = () => w.as("super").get<StoragePage>("/admin/storage");
  const before = await page();
  assert.equal(before.status, 200);
  assert.equal(before.body.at, null, "還沒數過");
  assert.equal((await w.as("super").post("/admin/storage", {})).status, 200);
  assert.equal((await page()).body.busy, true, "正在數");
  await w.drain(true);
  const p = (await page()).body;
  assert.equal(p.busy, false);
  const role = (k: string) => p.roles.find((r) => r.key === k);
  assert.equal(role("material")?.bytes, 5100, "教材檔案連它自己的縮圖一起算");
  assert.deepEqual(role("material")?.types.map((t) => t.type), ["file", "photo"]);
  assert.equal(role("cloud")?.bytes, 9000);
  assert.equal(role("trash")?.bytes, 300);
  assert.equal(role("voice")?.bytes, 20000);
  assert.equal(role("backup")?.bytes, 700);
  assert.equal(role("small")?.bytes, 50);
  assert.equal(role("fresh")?.bytes, 40, "剛傳上來、還沒有人用的");
  assert.equal(p.bytes, p.roles.reduce((a, r) => a + r.bytes, 0));
  assert.equal(p.owners.find((o) => o.key === `u:${course.unit_id}`)?.bytes, 5100);
  const names = p.big.map((b) => b.name);
  assert.ok(names.includes("大簡報.pdf"));
  assert.ok(!JSON.stringify(p).includes("只有我知道"), "會員自己的檔案不列名稱");
  assert.ok(p.big.some((b) => b.role === "cloud" && b.name.endsWith("的影片")));
  // 只有超級管理員看得到。
  assert.equal((await w.as("president").get("/admin/storage")).status, 403);
  // 隔天再數：前一天只留總數。
  const j = new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  Object.defineProperty(j, "ms", { value: Date.now() + 86_400_000 });
  await countFiles(j);
  const rows = w.env.EVENTS.raw.prepare("SELECT info_json FROM file_days ORDER BY day").all() as { info_json: string }[];
  assert.equal(rows.length, 2);
  assert.equal(rows[0]!.info_json, "{}");
});

test("圖片畫質：課程那一份和繳作業共用、雲端檔案另外一份、可以復原、別人先改過會擋", async () => {
  const w = await world();
  const me = w.as("super");
  const a = (await me.get<PicturesPage>("/admin/pictures")).body;
  assert.equal(a.value.course.imageMaxSide, 1024);
  const r = await me.put<PicturesPage & { undo: { id: string } }>("/admin/pictures", { value: { course: { ...a.value.course, imageMaxSide: 1600, imageQuality: 90 }, cloud: { ...a.value.cloud, quality: 80, maxSide: 8192 } }, ver: a.ver });
  assert.equal(r.status, 200);
  const kv = JSON.parse((await w.env.SHARED.get("upload"))!) as { imageMaxSide: number };
  assert.equal(kv.imageMaxSide, 1600, "繳作業讀的是同一份");
  assert.equal((await w.one<{ v: string }>("SELECT json_extract(value_json, '$.photo.maxSide') v FROM settings WHERE key = 'locker'"))?.v, 8192);
  assert.equal((await me.put("/admin/pictures", { value: a.value, ver: a.ver })).status, 409, "打開以後有人改過");
  const log = await w.all<{ text: string }>("SELECT detail AS text FROM audit WHERE action = 'pictures'");
  assert.equal(log.length, 1);
  assert.equal(log[0]!.text, "課程封面、教材的圖：最清楚；雲端檔案的照片：最清楚");
  assert.equal((await me.post(`/undo/${r.body.undo.id}`, {})).status, 200);
  const back = (await me.get<PicturesPage>("/admin/pictures")).body;
  assert.deepEqual(back.value, a.value);
  assert.equal((await w.as("president").get("/admin/pictures")).status, 403);
});
