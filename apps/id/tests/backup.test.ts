/** 每天的備份、每月演練、失敗寄信、給行動大學看的那一支。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeR2 } from "../../../packages/devkit/src/index.ts";
import type { BackupTable, MembersBackup } from "../../../packages/shared/src/backup.ts";
import { unpack } from "../../../packages/shared/src/backup-io.ts";
import { backedUp, isEmpty } from "../src/backup/make.ts";
import { TABLES } from "../src/tables.ts";
import { backupRow, DAY, minutes, short, step } from "./backup-help.ts";
import { partner, rowsOf, world, type World } from "./world.ts";

const list = async (w: World, prefix = "") => (await w.env.FILES!.list({ prefix, limit: 1000 })).objects.map((o) => o.key);

test("備份：該留的每一張表、每一筆都在檔案裡；一天一份，放在自己的資料夾", async () => {
  const w = await world();
  partner(w);
  await w.env.FILES!.put("backups/2026-12-20/members.ndjson", "舊會員中心的");
  await step(w);
  const b = backupRow(w)!;
  assert.ok(b.done_at);
  const tables = JSON.parse(b.state_json) as BackupTable[];
  assert.deepEqual(tables.map((t) => `${t.db}.${t.t}`), backedUp().map((x) => `${x.db}.${x.t}`));
  for (const t of tables) {
    assert.ok(t.done && !t.after, t.t);
    const n = rowsOf<{ n: number }>(t.db === "vault" ? w.vault : w.roster, `SELECT COUNT(*) n FROM ${t.t}`)[0]!.n;
    assert.equal(t.files.reduce((a, f) => a + f.n, 0), n, t.t);
  }
  assert.equal(b.rows, tables.flatMap((t) => t.files).reduce((a, f) => a + f.n, 0));
  const file = await unpack(await (await w.env.FILES!.get(`backup/${DAY}/roster.persons.1.gz`))!.arrayBuffer());
  assert.equal(file.t, "persons");
  assert.equal(file.rows.length, rowsOf(w.roster, "SELECT 1 FROM persons").length);
  const manifest = JSON.parse(await (await w.env.FILES!.get(`backup/${DAY}/manifest.json`))!.text()) as { id: string; tables: BackupTable[] };
  assert.deepEqual([manifest.id, manifest.tables.length], [DAY, tables.length]);
  // 舊會員中心的備份一個都沒有動到
  assert.deepEqual(await list(w, "backups/"), ["backups/2026-12-20/members.ndjson"]);
  // 今天做過了就不再做；明天 03:40 以前也不做
  const puts = (await list(w, "backup/")).length;
  await minutes(w, 3);
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM backups").length, 1);
  w.clock.tick(15 * 3600 + 30 * 60); // 台灣時間 03:33
  await step(w);
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM backups").length, 1);
  w.clock.tick(600);
  await step(w);
  assert.ok(backupRow(w, "2026-12-26")!.done_at);
  assert.equal((await list(w, "backup/")).length, puts * 2);
});

test("備份：一輪做不完，下一分鐘接著做；同時叫兩次也只有一個在做", async () => {
  const w = await world();
  partner(w);
  await step(w, short(7)());
  assert.equal(backupRow(w)!.done_at, null);
  const half = (JSON.parse(backupRow(w)!.state_json) as BackupTable[]).length;
  assert.ok(half > 2 && half < 12, String(half));
  // 正在做的那一輪還沒結束：別輪不會插進來
  w.vault.raw.prepare("UPDATE backups SET busy = ?").run(new Date(w.clock.now.getTime() + 60_000).toISOString());
  await step(w);
  assert.equal((JSON.parse(backupRow(w)!.state_json) as BackupTable[]).length, half);
  w.clock.tick(120);
  await minutes(w, 20, short(7));
  const b = backupRow(w)!;
  assert.ok(b.done_at);
  const tables = JSON.parse(b.state_json) as BackupTable[];
  assert.equal(tables.length, backedUp().length);
  for (const t of tables) assert.equal(t.files.reduce((a, f) => a + f.n, 0), rowsOf(t.db === "vault" ? w.vault : w.roster, `SELECT 1 FROM ${t.t}`).length, t.t);
});

test("備份：很多人的時候一段一段讀，一筆都不會漏", async () => {
  const w = await world();
  const add = w.roster.raw.prepare("INSERT INTO persons (id, registered, state, name, dist, source, created_at, updated_at) VALUES (?, 1, 'ok', ?, ?, 'test', '2026-01-01', '2026-01-01')");
  for (let i = 0; i < 900; i++) add.run(`many-${i}`, `示範${i}`, `many-${i}`);
  await step(w);
  const t = (JSON.parse(backupRow(w)!.state_json) as BackupTable[]).find((x) => x.t === "persons")!;
  assert.ok(t.files.length > 2);
  const ids = new Set<string>();
  for (const f of t.files) for (const r of (await unpack(await (await w.env.FILES!.get(`backup/${DAY}/${f.f}`))!.arrayBuffer())).rows) ids.add(String(r[0]));
  assert.equal(ids.size, rowsOf(w.roster, "SELECT 1 FROM persons").length);
});

test("備份：失敗會再試，第三次寄一封信給超級管理員，一天最多一封；隔天重新開始", async () => {
  const w = await world();
  const mails: { subject: string; text: string; to: string }[] = [];
  w.vault.raw.prepare("INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('super', 'contact_email', 'boss@example.com', '2026-01-01')").run();
  const bad = { ...fakeR2(), put: () => Promise.reject(new Error("檔案桶壞了")) };
  const env = { FILES: bad, EMAIL_FROM: "noreply@example.com", EMAIL: { send: async (m: object) => void mails.push(m as (typeof mails)[0]) } } as unknown as Partial<World["env"]>;
  for (let i = 0; i < 60; i++) {
    await step(w, undefined, env);
    w.clock.tick(60);
  }
  assert.equal(backupRow(w)!.tries, 6);
  assert.match(backupRow(w)!.note, /檔案桶壞了/);
  assert.equal(mails.length, 1);
  assert.match(mails[0]!.subject, /備份沒有做成/);
  assert.doesNotMatch(mails[0]!.text, /示範|範例/);
  const seen = (await w.call<MembersBackup>("backup/last")).data;
  assert.equal(seen.last, null);
  assert.match(seen.bad, /檔案桶壞了/);
  w.clock.tick(86_400);
  await step(w);
  assert.ok(backupRow(w, "2026-12-26")!.done_at);
  assert.equal((await w.call<MembersBackup>("backup/last")).data.bad, "");
});

test("備份：資料庫是空的不備份；紀錄不見了、檔案還在，認回來而不是蓋掉", async () => {
  const w = await world();
  await step(w);
  const was = await (await w.env.FILES!.get(`backup/${DAY}/roster.persons.1.gz`))!.arrayBuffer();
  // 資料庫整個重建：什麼都沒有
  const fresh = await world([]);
  Object.assign(fresh.env, { FILES: w.env.FILES });
  assert.ok(await isEmpty(fresh.ctx()));
  await step(fresh);
  assert.ok(backupRow(fresh)!.done_at);
  assert.deepEqual(await (await w.env.FILES!.get(`backup/${DAY}/roster.persons.1.gz`))!.arrayBuffer(), was);
  // 隔天還沒放回來：不可以存下一份空的
  fresh.clock.tick(86_400);
  await minutes(fresh, 2);
  assert.equal(backupRow(fresh, "2026-12-26")!.done_at, null);
  assert.match(backupRow(fresh, "2026-12-26")!.note, /名冊是空的/);
});

test("備份：過期的自己清掉；人突然少了很多會講一聲", async () => {
  const w = await world();
  const mails: string[] = [];
  const env = { EMAIL_FROM: "noreply@example.com", EMAIL: { send: async (m: { subject: string }) => void mails.push(m.subject) } } as unknown as Partial<World["env"]>;
  w.vault.raw.prepare("INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('super', 'contact_email', 'boss@example.com', '2026-01-01')").run();
  for (let day = 0; day < 40; day++) {
    if (day === 39) w.roster.raw.exec("DELETE FROM persons WHERE id NOT IN ('super', 'partner')");
    // 一輪備份、下一輪演練（每個月一次）
    for (const _ of [1, 2]) {
      await step(w, undefined, env);
      w.clock.tick(60);
    }
    w.clock.tick(86_280);
  }
  const ids = rowsOf<{ id: string }>(w.vault, "SELECT id FROM backups ORDER BY id").map((x) => x.id);
  // 14 天每天一份，再往前每個星期、每個月一份
  assert.ok(ids.length >= 16 && ids.length <= 20, ids.join());
  assert.equal(new Set((await list(w, "backup/2")).map((k) => k.split("/")[1])).size, ids.length);
  assert.deepEqual(mails, ["會員資料突然變少了"]);
});

test("每月演練：真的放回去一次、每一筆都對；檔案壞掉會說出來並寄信；正式的資料沒有動到", async () => {
  const w = await world();
  partner(w);
  await minutes(w, 30, short(9));
  const d = (await w.call<MembersBackup>("backup/last")).data;
  assert.equal(d.last!.id, DAY);
  assert.equal(d.drill?.ok, true, d.drill?.note ?? "沒有演練");
  assert.match(d.drill!.note, /每一筆都還原得回來/);
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM sqlite_master WHERE name LIKE 'drill%'").length, 0);
  // 下個月再演練一次：這次檔案少了幾筆
  const mails: string[] = [];
  const env = { EMAIL_FROM: "noreply@example.com", EMAIL: { send: async (m: { subject: string }) => void mails.push(m.subject) } } as unknown as Partial<World["env"]>;
  w.vault.raw.prepare("INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('super', 'contact_email', 'boss@example.com', '2026-01-01')").run();
  w.clock.tick(10 * 86_400);
  await step(w, undefined, env);
  await w.env.FILES!.put("backup/2027-01-04/roster.persons.1.gz", await (await w.env.FILES!.get("backup/2027-01-04/roster.units.1.gz"))!.arrayBuffer());
  w.clock.tick(60);
  await step(w, undefined, env);
  const bad = (await w.call<MembersBackup>("backup/last")).data.drill!;
  assert.equal(bad.ok, false);
  assert.match(bad.note, new RegExp(TABLES.roster.persons!.what.slice(0, 1)));
  assert.deepEqual(mails, ["會員資料的還原演練沒有成功"]);
});
