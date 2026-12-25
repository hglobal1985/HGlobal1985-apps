/** 每天備份、和現在比對、放回去、每月演練。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { unpack } from "../../../packages/shared/src/backup-io.ts";
import { drillJob, startDrill } from "../src/domains/ops/backup/drill.ts";
import { makeBackup } from "../src/domains/ops/backup/make.ts";
import { backupCheck, backupLate, drillCheck } from "../src/domains/ops/backup/page.ts";
import { isPublic } from "../src/domains/media/keys.ts";
import { Job } from "../src/kernel/jobs.ts";
import { allTables } from "../src/kernel/tables.ts";
import { addDays, type BackupDiff, type BackupTable, twDay } from "../src/shared.ts";
import { type Reply, type World, world } from "./world.ts";

const DAY = "2026-12-24";
const jobOf = (w: World, minutes = 12) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, minutes);
const backup = async (w: World, id = DAY) => {
  const out = await makeBackup(jobOf(w), { id });
  assert.ok(!out?.again);
  return JSON.parse((w.one("SELECT state_json s FROM backups WHERE id = ?", id) as { s: string }).s) as BackupTable[];
};
const count = (w: World, sql: string, ...v: string[]) => (w.one(sql, ...v) as { n: number }).n;
/** 整類比完：畫面就是這樣一份一份接著問。 */
async function diffAll(w: World, part: string, id = DAY) {
  const sum = { missing: 0, changed: 0, examples: [] as BackupDiff["examples"] };
  for (let at: number | null = 0; at !== null; ) {
    const r: Reply<BackupDiff> = await w.as("super").get<BackupDiff>(`/admin/backups/${id}/diff?part=${part}&at=${at}`);
    assert.equal(r.status, 200, JSON.stringify(r.body));
    sum.missing += r.body.missing;
    sum.changed += r.body.changed;
    sum.examples.push(...r.body.examples);
    at = r.body.next;
  }
  return sum;
}
const putBack = async (w: World, body: object, id = DAY) => {
  const r = await w.as("super").post(`/admin/backups/${id}/restore`, { ok: "ok", ...body });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await w.drain(true);
  return w.one("SELECT ok, n, note FROM restores WHERE id = ?", r.body.id) as { ok: number | null; n: number; note: string };
};

test("備份：該留的每一張表、每一筆都在檔案裡，打開看得懂", async () => {
  const w = await world();
  const list = await backup(w);
  const want = Object.entries(allTables()).filter(([, r]) => r.backup === true);
  assert.deepEqual(list.map((t) => t.t).sort(), want.map(([t]) => t).sort());
  for (const t of list) {
    assert.ok(t.done && !t.after, t.t);
    const db = { db: w.env.DB, watch: w.env.WATCH, events: w.env.EVENTS, chat: w.env.CHAT }[t.db as "db"];
    const n = (db.raw.prepare(`SELECT COUNT(*) n FROM "${t.t}"`).get() as { n: number }).n;
    assert.equal(t.files.reduce((a, f) => a + f.n, 0), n, t.t);
  }
  const lessons = list.find((t) => t.t === "lessons")!;
  const file = await unpack(await (await w.env.MEDIA.get(`backup/${DAY}/${lessons.files[0]!.f}`))!.arrayBuffer());
  assert.equal(file.t, "lessons");
  assert.deepEqual(file.cols, lessons.cols);
  assert.equal(file.rows.length, lessons.files[0]!.n);
  const page = await w.as("super").get("/admin/backups");
  assert.equal(page.body.list[0].tables, list.length);
  const one = await w.as("super").get(`/admin/backups/${DAY}`);
  assert.ok(one.body.parts.find((p: { key: string }) => p.key === "course").rows > 0);
  assert.equal((await w.as("secretary").get("/admin/backups")).status, 403);
  // 備份檔不可以從公開的圖片網址讀到。
  assert.equal(isPublic(`backup/${DAY}/lessons.1.gz`), false);
  assert.equal((await w.as("guest").raw(`/api/v2/media/pub?k=${encodeURIComponent(`backup/${DAY}/lessons.1.gz`)}`)).status, 404);
});
test("時間不夠：做到一半記下來，下一輪接著做，資料不多也不少", async () => {
  const w = await world();
  let rounds = 0;
  for (; rounds < 500; rounds++) if (!(await makeBackup(jobOf(w, 0.5), { id: DAY }))?.again) break;
  assert.ok(rounds > 10);
  const list = JSON.parse((w.one("SELECT state_json s FROM backups WHERE id = ?", DAY) as { s: string }).s) as BackupTable[];
  assert.equal(list.find((t) => t.t === "lessons")!.files.reduce((a, f) => a + f.n, 0), count(w, "SELECT COUNT(*) n FROM lessons"));
});
test("比對和放回去：不見的補回來；改過的，選了才換回；之後新增的不動；做之前先存一份現在的", async () => {
  const w = await world();
  await backup(w);
  const course = w.one("SELECT c.id, c.title, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) n FROM courses c WHERE n > 0 ORDER BY n DESC LIMIT 1") as { id: string; title: string; n: number };
  const other = w.one("SELECT id, title FROM courses WHERE id <> ? LIMIT 1", course.id) as { id: string; title: string };
  const before = count(w, "SELECT COUNT(*) n FROM lessons");
  w.env.DB.raw.exec("PRAGMA foreign_keys = ON");
  w.env.DB.raw.prepare("DELETE FROM courses WHERE id = ?").run(course.id);
  w.env.DB.raw.prepare("UPDATE courses SET title = '改壞的名字' WHERE id = ?").run(other.id);
  w.env.DB.raw.exec("INSERT INTO brands (id, name, created_at) VALUES ('b-new', '後來加的品牌', '2026-12-25')");
  assert.ok(count(w, "SELECT COUNT(*) n FROM lessons") < before);

  const d = await diffAll(w, "course");
  assert.ok(d.missing >= 1 + course.n);
  assert.equal(d.changed, 1);
  assert.ok(d.examples.some((x) => x.missing && x.title === course.title && x.t === "courses"));
  assert.ok(d.examples.some((x) => !x.missing && x.title === other.title));

  const a = await putBack(w, { part: "course", mode: "missing" });
  assert.equal(a.ok, 1, a.note);
  assert.equal(count(w, "SELECT COUNT(*) n FROM lessons"), before);
  assert.equal((w.one("SELECT title FROM courses WHERE id = ?", other.id) as { title: string }).title, "改壞的名字");
  assert.equal((await diffAll(w, "course")).missing, 0);

  const b = await putBack(w, { part: "course", mode: "all" });
  assert.match(b.note, /換回 1 筆/);
  assert.equal((w.one("SELECT title FROM courses WHERE id = ?", other.id) as { title: string }).title, other.title);
  assert.equal(count(w, "SELECT COUNT(*) n FROM brands WHERE id = 'b-new'"), 1);
  // 還原前的樣子也留著，可以再換回去。
  const kept = (await w.as("super").get("/admin/backups")).body.list as { id: string; keep: string }[];
  assert.equal(kept.filter((x) => x.id.startsWith("before-") && x.keep === "before").length, 2);
  assert.equal(count(w, "SELECT COUNT(*) n FROM audit WHERE action = 'backup.restore'"), 2);
});
test("只選一種、它所屬的課程又不在：跳過不放，不會卡住；要打 ok；登入紀錄不能放回去", async () => {
  const w = await world();
  await backup(w);
  const course = w.one("SELECT course_id id, COUNT(*) n FROM lessons GROUP BY course_id ORDER BY n DESC LIMIT 1") as { id: string; n: number };
  w.env.DB.raw.exec("PRAGMA foreign_keys = ON");
  w.env.DB.raw.prepare("DELETE FROM courses WHERE id = ?").run(course.id);
  const r = await putBack(w, { part: "course", only: ["lessons"], mode: "all" });
  assert.equal(r.ok, 1, r.note);
  assert.equal(count(w, "SELECT COUNT(*) n FROM lessons WHERE course_id = ?", course.id), 0);
  assert.ok(r.note.includes(`${course.n} 筆放不回去`), r.note);
  assert.equal((await w.as("super").post(`/admin/backups/${DAY}/restore`, { part: "course", mode: "all" })).status, 400);
  assert.equal((await w.as("super").post(`/admin/backups/${DAY}/restore`, { part: "other", only: ["sessions"], ok: "ok" })).status, 400);
});
test("備份之後才刪除的帳號：放回去也會照樣再刪一次；合併過的照樣合併", async () => {
  const at = new Date(Date.now() + 1000).toISOString();
  const events = [{ seq: 5, kind: "deleted" as const, member: "partner", other: null, at }, { seq: 6, kind: "merged" as const, member: "newbie", other: "partner2", at }, { seq: 7, kind: "merged" as const, member: "consumer", other: "partner2", at }, { seq: 8, kind: "split" as const, member: "consumer", other: "partner2", at }];
  const w = await world({ roster: { events } as never });
  const put = w.env.DB.raw.prepare("INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES (?, 'center', 'u1', '2026-12-01')");
  for (const m of ["partner", "newbie", "consumer"]) put.run(m);
  await backup(w);
  w.env.DB.raw.exec("DELETE FROM follows");
  const r = await putBack(w, { part: "social", mode: "missing" });
  assert.equal(r.ok, 1, r.note);
  const left = (w.all("SELECT member_id m FROM follows WHERE target_id = 'u1' AND member_id IN ('partner', 'newbie', 'partner2', 'consumer')") as { m: string }[]).map((x) => x.m).sort();
  assert.deepEqual(left, ["consumer", "partner2"]);
});
test("每月演練：真的還原一次、每一筆核對、暫時的表都清掉、通知一次；檔案壞掉會說是哪一種", async () => {
  const w = await world();
  await backup(w);
  await startDrill(jobOf(w), "drill-2026-12");
  await w.drain(true);
  const ok = w.one("SELECT ok, n, note FROM restores WHERE id = 'drill-2026-12'") as { ok: number; n: number; note: string };
  assert.equal(ok.ok, 1, ok.note);
  assert.equal(ok.n, count(w, "SELECT rows n FROM backups WHERE id = ?", DAY));
  assert.equal((w.env.EVENTS.raw.prepare("SELECT COUNT(*) n FROM sqlite_master WHERE name LIKE 'drill%'").get() as { n: number }).n, 0);
  assert.equal(count(w, "SELECT COUNT(*) n FROM notices WHERE type = 'drill' AND member_id = 'super'"), 1);
  assert.equal((await drillCheck(jobOf(w))).state, "ok");

  // 換成別張表的檔案：一定要抓得到。
  const files = JSON.parse((w.one("SELECT state_json s FROM backups WHERE id = ?", DAY) as { s: string }).s) as BackupTable[];
  const f = (t: string) => `backup/${DAY}/${files.find((x) => x.t === t)!.files[0]!.f}`;
  await w.env.MEDIA.put(f("lessons"), await (await w.env.MEDIA.get(f("blocks")))!.arrayBuffer());
  await startDrill(jobOf(w), "drill-2027-01");
  for (let i = 0; i < 5; i++) if (!(await drillJob(jobOf(w), { id: "drill-2027-01" }))?.again) break;
  const bad = w.one("SELECT ok, note FROM restores WHERE id = 'drill-2027-01'") as { ok: number; note: string };
  assert.equal(bad.ok, 0);
  assert.match(bad.note, /教材/);
});
test("過期的備份連檔案一起刪；健康看板的燈說得出上次什麼時候備份", async () => {
  const w = await world();
  assert.equal((await backupCheck(jobOf(w))).state, "unknown");
  for (const back of [200, 40, 3]) {
    const id = addDays(twDay(), -back);
    await w.env.MEDIA.put(`backup/${id}/x.gz`, "x");
    w.env.DB.raw.prepare("INSERT INTO backups (id, at, done_at) VALUES (?, ?, ?)").run(id, `${id}T00:00:00Z`, `${id}T00:01:00Z`);
  }
  await backup(w, twDay());
  const left = (w.all("SELECT id FROM backups ORDER BY id") as { id: string }[]).map((x) => x.id);
  assert.equal(left.includes(addDays(twDay(), -200)), false);
  assert.equal(await w.env.MEDIA.head(`backup/${addDays(twDay(), -200)}/x.gz`), null);
  assert.ok(await w.env.MEDIA.head(`backup/${addDays(twDay(), -3)}/x.gz`));
  assert.equal((await backupCheck(jobOf(w))).state, "ok");
  assert.deepEqual(await backupLate(jobOf(w)), []);
  // 兩天沒備份：提醒一次，同一次一直都是同一個代號。
  w.env.DB.raw.prepare("UPDATE backups SET done_at = ? WHERE id = ?").run(new Date(Date.now() - 52 * 3600_000).toISOString(), twDay());
  assert.equal((await backupCheck(jobOf(w))).state, "bad");
  assert.deepEqual((await backupLate(jobOf(w))).map((x) => x.k), [twDay()]);
});
