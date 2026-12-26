/** 會員刪除帳號滿三個星期：封存的舊會員中心資料庫、舊的每週備份也要跟著清掉（別人的不可以動）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FakeD1 } from "../../../packages/devkit/src/index.ts";
import { dropOldWeekly, goneFromOld, OLD_STEPS } from "../src/backup/old.ts";
import { minutes } from "./backup-help.ts";
import { NO_OLD } from "./old.ts";
import { oldMembers } from "./old-members.ts";
import { as, partner, rowsOf, world } from "./world.ts";

const tablesOf = (db: FakeD1) => rowsOf<{ name: string }>(db, "SELECT name FROM sqlite_master WHERE type = 'table' AND name NOT LIKE 'sqlite%'").map((x) => x.name);
/** 整個舊資料庫，一筆一行。 */
const all = (db: FakeD1) => tablesOf(db).flatMap((t) => rowsOf<object>(db, `SELECT * FROM ${t}`).map((r) => `${t} ${JSON.stringify(r)}`));

test("舊資料庫：每一張寫著「哪一位會員」的表都有登記；刪掉的人什麼都不剩，別人的一筆都沒少", { skip: NO_OLD }, async () => {
  const old = await oldMembers();
  const { lin, wang, ho } = old.people;
  const run = (sql: string, ...v: (string | number | null)[]) => old.db.raw.prepare(sql).run(...v);
  const at = "2026-12-02T10:00:00.000+08:00";
  // 他還有：夫妻名單、人名簿併進來的一筆、別人併進來的帳號、通知、紀錄、配偶綁定
  run("INSERT INTO couples (id, a_name, a_member_id, b_name, b_member_id, first, display, search, source, created_at, updated_at) VALUES ('cp1', '林示範', ?, '陳配偶', NULL, 'a', '林示範&陳配偶', '林示範陳配偶', 'manual', ?, ?)", lin.id, at, at);
  run("INSERT INTO couple_keys (key, couple_id, kind) VALUES ('n:林示範', 'cp1', 'name')");
  run("INSERT INTO people (id, display_name, aliases, non_amway, merged_into, created_at, updated_at) VALUES ('p-lin', '林示範老師', '[]', 0, ?, ?, ?)", lin.id, at, at);
  run("INSERT INTO people_keys (key, person_id, kind) VALUES ('林示範老師', 'p-lin', 'name')");
  run("INSERT INTO spouse_bindings (id, initiator_id, partner_id, created_at) VALUES ('sb1', ?, ?, ?)", lin.id, ho.id, at);
  for (const m of [lin.id, ho.id]) run("INSERT INTO spouse_members (member_id, binding_id) VALUES (?, 'sb1')", m);
  run("INSERT INTO audit_log (id, occurred_at, actor_type, actor_id, action, target_type, target_id, result, detail) VALUES ('au1', ?, 'member', ?, 'people.edit', 'member', ?, 'success', '{\"name\":\"林示範\"}')", at, lin.id, lin.id);
  const w = await old.move();
  Object.assign(w.env, { OLD_ID: old.db });
  w.roster.raw.prepare("INSERT OR IGNORE INTO roles (member_id, role, unit, at) VALUES (?, 'super_admin', '', ?)").run(ho.id, at);
  const before = all(old.db);
  const me = await as(w, lin.id);
  await me.ok("me/delete", { ok: "ok" });
  await w.exec.drain();
  // 三個星期內都還在
  assert.equal(await goneFromOld(w.ctx()), 0);
  w.clock.tick(21 * 86_400 + 60);
  assert.equal(await goneFromOld(w.ctx()), 2, "本人，和人名簿上併進來的那一筆");
  assert.equal(await goneFromOld(w.ctx()), 0, "做過就記下來，不會再做");
  const after = all(old.db);
  // 別人自己填的上手名字（和從那裡收集來的詞庫）是別人的；其他地方不可以再有他的名字、信箱、編號、登入帳號
  const left = after.filter((x) => !x.startsWith("vocab_terms ") && /林示範|lin@example|google-lin|小林暱稱|1000001|今天也要加油|a\/lin/.test(x));
  assert.deepEqual(left.map((x) => [x.split(" ")[0], x.includes(lin.id), /"field_key":"upline_/.test(x)]).filter(([, his, typed]) => his || !typed), []);
  const his = after.filter((x) => x.includes(lin.id)).map((x) => x.split(" ")[0]!);
  assert.deepEqual([...new Set(his)].filter((t) => !["members", "consent_records", "deletion_requests", "member_merges", "audit_log", "amway_review_requests"].includes(t)), []);
  const lost = before.filter((x) => !after.includes(x) && !x.includes(lin.id));
  assert.deepEqual(lost.filter((x) => !/^(couple_keys|people_keys|spouse_members) /.test(x)), [], "別人的一筆都沒少（配偶關係是兩個人的，一起拿掉）");
  assert.ok(after.some((x) => x.startsWith("members") && x.includes(wang.id) && x.includes("active")));
  // 每一張有會員編號的表：清單裡有，或是刻意留著的
  const keep = ["consent_records", "deletion_requests"];
  const named = tablesOf(old.db).filter((t) => rowsOf<{ name: string }>(old.db, `SELECT name FROM pragma_table_info('${t}')`).some((c) => /(^|_)member_id$/.test(c.name)));
  assert.deepEqual(named.filter((t) => !keep.includes(t) && !OLD_STEPS.some((s) => s.includes(`DELETE FROM ${t} `))), []);
  old.end();
});

test("排程：滿三個星期自己做；晚一點才綁上舊資料庫，會補做；沒綁就什麼都不做", async () => {
  const w = await world();
  partner(w);
  await (await as(w, "partner2")).ok("me/delete", { ok: "ok" });
  await w.exec.drain();
  await minutes(w, 3);
  w.clock.tick(22 * 86_400);
  await minutes(w, 4);
  const done = () => rowsOf<{ scrubbed_at: string | null; old_at: string | null }>(w.vault, "SELECT scrubbed_at, old_at FROM deletions")[0]!;
  assert.ok(done().scrubbed_at);
  assert.equal(done().old_at, null);
  // 綁上去的隔天：補做（這裡用一個假的舊資料庫，只看有沒有真的送出去）
  const sent: string[] = [];
  const fake = { prepare: (sql: string) => ({ bind: (...v: unknown[]) => (sent.push(`${sql} ${JSON.stringify(v)}`), {}) }), batch: async (list: unknown[]) => list.map(() => ({ results: [] })) };
  Object.assign(w.env, { OLD_ID: fake });
  w.clock.tick(86_400);
  await minutes(w, 4);
  assert.equal(sent.length, OLD_STEPS.length);
  assert.ok(sent.every((x) => x.includes("partner2")));
  assert.ok(done().old_at);
});

test("舊的每週備份：滿 35 天就清掉，新的備份不會動到", async () => {
  const w = await world();
  const f = w.env.FILES!;
  for (const k of ["backups/2026-11-01/members.ndjson", "backups/2026-11-19/README.txt", "backups/2026-12-20/members.ndjson", "backup/2026-01-01/x.gz", "avatars/x"]) await f.put(k, "x");
  assert.equal(await dropOldWeekly(w.ctx()), 2);
  assert.deepEqual((await f.list({ prefix: "" })).objects.map((o) => o.key).filter((k) => !k.startsWith("badges/")).sort(), ["avatars/x", "backup/2026-01-01/x.gz", "backups/2026-12-20/members.ndjson"]);
});
