/** 刪除過帳號的人：記進名單、滿三個星期從舊備份拿掉、放回去時不會又跑回來。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { rowsOf, textOf } from "../../../packages/shared/src/backup-io.ts";
import { startDrill } from "../src/domains/ops/backup/drill.ts";
import { fits, gone, goneList, PARENTS, touches, UNDER, withOld, without } from "../src/domains/ops/backup/gone.ts";
import { makeBackup } from "../src/domains/ops/backup/make.ts";
import { scrubJob, startScrub } from "../src/domains/ops/backup/scrub.ts";
import { Job } from "../src/kernel/jobs.ts";
import { allTables } from "../src/kernel/tables.ts";
import { addDays, type BackupTable, twDay } from "../src/shared.ts";
import { type World, world } from "./world.ts";

const jobOf = (w: World, minutes = 12) => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, minutes);
const DBS = (w: World) => ({ db: w.env.DB, watch: w.env.WATCH, events: w.env.EVENTS, chat: w.env.CHAT });
const day = (n: number) => addDays(twDay(), n);
const at = (n: number) => `${day(n)}T01:00:00.000Z`;
/** 備份一份，再把它改成幾天以前做的。 */
async function backup(w: World, ago: number): Promise<string> {
  const id = day(-ago);
  assert.ok(!(await makeBackup(jobOf(w), { id }))?.again);
  w.env.DB.raw.prepare("UPDATE backups SET at = ? WHERE id = ?").run(at(-ago), id);
  return id;
}
const tablesOf = (w: World, id: string) => JSON.parse((w.one("SELECT state_json s FROM backups WHERE id = ?", id) as { s: string }).s) as BackupTable[];
/** 備份檔裡某一張表的每一筆，寫成「欄位 → 值」。 */
async function read(w: World, id: string, t: string): Promise<Record<string, unknown>[]> {
  const out: Record<string, unknown>[] = [];
  for (const f of tablesOf(w, id).find((x) => x.t === t)?.files ?? []) {
    const { cols, rows } = rowsOf(await textOf(await (await w.env.MEDIA.get(`backup/${id}/${f.f}`))!.arrayBuffer()));
    out.push(...rows.map((r) => Object.fromEntries(cols.map((c, i) => [c, r[i]]))));
  }
  return out;
}
/** 三個人各有一點東西：partner（會刪除）、newbie（以前併進 partner）、partner2（別人）。 */
function seed(w: World) {
  const db = w.env.DB.raw;
  for (const m of ["partner", "newbie", "partner2"]) {
    db.prepare("INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES (?, 'center', 'u1', ?)").run(m, at(-60));
    db.prepare("INSERT INTO lists (id, member_id, title, slug, created_at, updated_at) VALUES (?, ?, '要看的課', 'x9', ?, ?)").run(`l-${m}`, m, at(-60), at(-60));
    const lesson = db.prepare("SELECT id, course_id FROM lessons LIMIT 1").get() as { id: string; course_id: string };
    db.prepare("INSERT INTO list_items (id, list_id, kind, ref, at) VALUES (?, ?, 'lesson', ?, ?)").run(`i-${m}`, `l-${m}`, lesson.id, at(-60));
    db.prepare("INSERT OR IGNORE INTO likes (kind, target_id, member_id, at) VALUES ('lesson', ?, ?, ?)").run(lesson.id, m, at(-60));
  }
  // 別人訂閱他的頻道：跟著拿掉；同樣的編號但訂閱的是別種，不可以拿。
  db.prepare("INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES ('sound', 'channel', 'partner', ?)").run(at(-60));
  db.prepare("INSERT OR IGNORE INTO follows (member_id, kind, target_id, at) VALUES ('sound', 'series', 'partner', ?)").run(at(-60));
  db.prepare("INSERT INTO audit (at, by_id, action, kind, target_id, detail) VALUES (?, 'super', 'order.rule', 'member', 'partner', '指定林示範審核')").run(at(-60));
}
const put = (w: World, id: string, ago: number) => w.env.MEDIA.put(`backup/gone/${day(-ago)}_${id}`, id);

test("刪除帳號：記進名單（同一個人只記一次），操作紀錄裡寫到他的字清掉", async () => {
  const w = await world();
  seed(w);
  await gone(jobOf(w), "partner");
  await gone(jobOf(w), "partner");
  assert.deepEqual([...(await goneList(jobOf(w)))], [["partner", twDay()]]);
  assert.equal((w.env.MEDIA as unknown as { keys(): string[] }).keys().filter((k) => k.startsWith("backup/gone/")).length, 1);
  assert.equal((w.one("SELECT detail d FROM audit WHERE target_id = 'partner'") as { d: string }).d, "");
});
test("滿三個星期：從舊備份拿掉他和以前併進他的帳號，掛在底下的一起；別人的、還沒滿的、之後才做的備份都不動", async () => {
  const events = [{ seq: 1, kind: "merged" as const, member: "newbie", other: "partner", at: at(-50) }, { seq: 2, kind: "deleted" as const, member: "partner", other: null, at: at(-25) }];
  const w = await world({ roster: { events } as never });
  seed(w);
  const [old, before, later] = [await backup(w, 40), await backup(w, 26), await backup(w, 5)];
  assert.equal(await startScrub(jobOf(w)), "沒有要拿掉的");
  await put(w, "partner", 25);
  await put(w, "sound", 3);
  const rowsBefore = (w.one("SELECT rows n FROM backups WHERE id = ?", old) as { n: number }).n;
  assert.equal(await startScrub(jobOf(w)), "開始整理舊備份");
  await w.drain(true);
  const r = w.one("SELECT ok, n, note, state_json s FROM restores WHERE kind = 'scrub'") as { ok: number; n: number; note: string; s: string };
  assert.equal(r.ok, 1);
  assert.match(r.note, /^1 個刪除帳號的人，從 2 份舊備份裡拿掉 \d+ 筆$/);
  assert.ok(!r.s.includes("partner"), "做完就不再記著是誰");
  for (const id of [old, before]) {
    assert.deepEqual((await read(w, id, "follows")).filter((x) => x.target_id === "u1" && ["partner", "newbie", "partner2"].includes(String(x.member_id))).map((x) => x.member_id), ["partner2"]);
    assert.deepEqual((await read(w, id, "follows")).filter((x) => x.member_id === "sound" && x.target_id === "partner").map((x) => x.kind), ["series"], "訂閱他的頻道拿掉，別種不動");
    assert.deepEqual((await read(w, id, "lists")).filter((x) => String(x.id).startsWith("l-")).map((x) => x.id), ["l-partner2"]);
    assert.deepEqual((await read(w, id, "list_items")).filter((x) => String(x.list_id).startsWith("l-")).map((x) => x.list_id), ["l-partner2"]);
    assert.equal((await read(w, id, "audit")).find((x) => x.target_id === "partner")!.detail, "");
  }
  assert.equal((await read(w, later, "lists")).filter((x) => x.id === "l-partner").length, 1, "刪除以後才做的備份不用看");
  // 筆數、大小、旁邊那份清單都跟著改：演練照樣對得起來。
  const now = w.one("SELECT rows n FROM backups WHERE id = ?", old) as { n: number };
  assert.ok(now.n < rowsBefore);
  const manifest = JSON.parse(await (await w.env.MEDIA.get(`backup/${old}/manifest.json`))!.text()) as { tables: BackupTable[] };
  assert.deepEqual(manifest.tables, tablesOf(w, old));
  w.env.DB.raw.prepare("DELETE FROM backups WHERE id <> ?").run(old);
  await startDrill(jobOf(w), "drill-after");
  await w.drain(true);
  assert.equal((w.one("SELECT ok, note FROM restores WHERE id = 'drill-after'") as { ok: number }).ok, 1);
  // 做過就不再做；備份頁看得到結果。
  assert.equal(await startScrub(jobOf(w)), "沒有要拿掉的");
  assert.equal((await w.as("super").get("/admin/backups")).body.scrub.note, r.note);
});
test("時間不夠就停、下一輪接著做；存到一半中斷了，底下的表和筆數也不會錯；別的備份工作在做就先讓它", async () => {
  const w = await world({ roster: { events: [{ seq: 2, kind: "deleted" as const, member: "partner", other: null, at: at(-25) }] } as never });
  seed(w);
  const id = await backup(w, 40);
  await put(w, "partner", 25);
  await startScrub(jobOf(w));
  const p = { id: (w.one("SELECT id FROM restores WHERE kind = 'scrub'") as { id: string }).id };
  // 一輪只夠看幾份檔案
  const slow = (files: number) => {
    const j = jobOf(w);
    let n = 0;
    Object.defineProperty(j, "left", { value: () => (n++ < files ? 600_000 : 0) });
    return j;
  };
  w.env.DB.raw.exec("UPDATE jobs SET status = 'done' WHERE kind = 'ops.scrub'");
  w.env.DB.raw.prepare("INSERT INTO jobs (kind, key, lane, payload_json, status, run_at, created_at) VALUES ('ops.restore', 'x', 'heavy', '{}', 'wait', ?, ?)").run(at(0), at(0));
  assert.equal((await scrubJob(slow(5), p))?.again, 300);
  w.env.DB.raw.exec("DELETE FROM jobs WHERE key = 'x'");
  // 存「lists」那一份的時候壞掉：檔案換好了，可是還沒記下來
  const real = w.env.MEDIA.put.bind(w.env.MEDIA);
  let broke = 0;
  w.env.MEDIA.put = async (k, v, o) => {
    const out = await real(k, v, o);
    if (k.includes("/lists.") && !broke++) throw new Error("斷線");
    return out;
  };
  let rounds = 0;
  for (let again = true; again; rounds++) {
    assert.ok(rounds < 100);
    again = await scrubJob(slow(2), p).then((x) => !!x?.again, () => true);
  }
  assert.ok(rounds > 3 && broke > 0, `${rounds} 輪`);
  assert.deepEqual((await read(w, id, "list_items")).filter((x) => x.list_id === "l-partner"), []);
  for (const t of tablesOf(w, id)) assert.equal((await read(w, id, t.t)).length, t.files.reduce((a, f) => a + f.n, 0), t.t);
});
test("放回去：刪除過的人不會又跑回來，讚的數字重新數過", async () => {
  const events = [{ seq: 1, kind: "deleted" as const, member: "partner", other: null, at: at(-2) }];
  const w = await world({ roster: { events } as never });
  seed(w);
  const id = await backup(w, 10);
  const lesson = (w.one("SELECT target_id t FROM likes WHERE member_id = 'partner'") as { t: string }).t;
  w.env.DB.raw.exec("DELETE FROM likes; DELETE FROM follows; DELETE FROM counts");
  const diff = (await w.as("super").get(`/admin/backups/${id}/diff?part=social&only=follows&at=0`)).body;
  const r = (await w.as("super").post(`/admin/backups/${id}/restore`, { ok: "ok", part: "social", mode: "all" })).body;
  await w.drain(true);
  const done = w.one("SELECT ok, note FROM restores WHERE id = ?", r.id) as { ok: number; note: string };
  assert.equal(done.ok, 1, done.note);
  assert.equal(w.all("SELECT 1 FROM likes WHERE member_id = 'partner' UNION ALL SELECT 1 FROM follows WHERE member_id = 'partner'").length, 0);
  assert.equal(diff.missing, w.all("SELECT 1 FROM follows").length, "比對時說不見了幾筆，就真的放回幾筆");
  const real = w.all("SELECT 1 FROM likes WHERE kind = 'lesson' AND target_id = ?", lesson).length;
  assert.ok(real > 0);
  assert.equal((w.one("SELECT likes n FROM counts WHERE kind = 'lesson' AND target_id = ?", lesson) as { n: number }).n, real);
});
test("放回去：清除以後又回來的人，清除以前的不放回來、回來以後的照放；期限內的人放回來也還是藏著", async () => {
  const back = [{ seq: 1, kind: "deleted" as const, member: "partner", other: null, at: at(-8) }, { seq: 2, kind: "on" as const, member: "partner", other: "back", at: at(-6) }];
  const away = [{ seq: 3, kind: "off" as const, member: "partner2", other: "leave", at: at(-1) }];
  for (const [ago, left] of [[10, 0], [4, 1]] as const) {
    const w = await world({ roster: { events: [...back, ...away] } as never });
    seed(w);
    const id = await backup(w, ago);
    w.env.DB.raw.exec("DELETE FROM likes; DELETE FROM follows");
    const r = (await w.as("super").post(`/admin/backups/${id}/restore`, { ok: "ok", part: "social", mode: "all" })).body;
    await w.drain(true);
    const done = w.one("SELECT ok, note FROM restores WHERE id = ?", r.id) as { ok: number; note: string };
    assert.equal(done.ok, 1, done.note);
    assert.equal(w.all("SELECT 1 FROM follows WHERE member_id = 'partner'").length, left, `${ago} 天前的備份`);
    assert.deepEqual(w.all("SELECT member_id AS m FROM away").map((x) => x["m"]), ["partner2"]);
    assert.ok(w.all("SELECT 1 FROM likes WHERE member_id = 'partner2'").length > 0, "期限內的人資料還在");
  }
});
test("每一張有備份的表：刪除帳號要拿掉的，備份檔裡也拿得掉；掛在底下的表都有登記", async () => {
  const w = await world();
  for (const [t, rule] of Object.entries(allTables())) {
    if (rule.backup !== true) continue;
    const db = DBS(w)[rule.db ?? "db"].raw;
    const cols = (db.prepare(`SELECT name FROM pragma_table_info('${t}')`).all() as { name: string }[]).map((c) => c.name);
    for (const [col, m] of Object.entries(rule.members ?? {})) {
      const [, on, op, want] = /^(\w+) (=|<>) '([^']*)'$/.exec(m.when ?? "") ?? [];
      assert.equal(!!m.when, !!on, `${t}.${col} 的條件看不懂：${m.when}`);
      const line = cols.map((c) => (c === col ? "他" : c === on && op === "=" ? want! : "別的"));
      const left = without(t, cols, [line, cols.map(() => "別的")], new Set(["他"]));
      if (m.wipe) assert.deepEqual([left?.rows.length, ...m.wipe.map((x) => left?.rows[0]![cols.indexOf(x)])], [2, ...m.wipe.map(() => "")], `${t}.${col} 要清空`);
      else if (m.gone === "stay") assert.equal(left, null, `${t}.${col} 登記的是留著`);
      else if (m.gone === "delete") assert.equal(left?.rows.length, 1, `${t}.${col}`);
      else assert.deepEqual([left?.rows.length, left?.rows[0]![cols.indexOf(col)]], [2, ""], `${t}.${col}`);
    }
    // 資料庫會跟著一起刪的，UNDER 也要有；只往下一層
    const links = db.prepare(`SELECT "table" AS p, "from" AS f, on_delete AS d FROM pragma_foreign_key_list('${t}')`).all() as { p: string; f: string; d: string }[];
    for (const l of links) if (l.d === "CASCADE" && (touches(l.p) || UNDER[l.p]) && Object.values(allTables()[l.p]!.members ?? {}).some((m) => m.gone === "delete")) assert.deepEqual(UNDER[t], { col: l.f, of: l.p }, `${t} 掛在 ${l.p} 底下，要登記在 UNDER`);
  }
  for (const t of PARENTS) assert.ok(!UNDER[t], "只能有一層");
  assert.equal(fits("kind = 'team'", () => "team"), true);
  assert.equal(fits("kind <> 'team'", () => "team"), false);
  assert.throws(() => fits("kind IN ('a')", () => "a"));
  assert.deepEqual([...withOld(["c"], new Map([["a", { to: "b", at: "" }], ["b", { to: "c", at: "" }], ["x", { to: "y", at: "" }]]))].sort(), ["a", "b", "c"]);
});
