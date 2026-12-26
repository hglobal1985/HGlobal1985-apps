/** 每天整理和錯誤週報：到期的才清、有上限、該留的一筆都不能少。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeCtx, fakeR2 } from "../../../packages/devkit/src/stores.ts";
import { clean } from "../src/jobs/clean.ts";
import { errorWeek, keepReports } from "../src/jobs/errors.ts";
import { runJobs } from "../src/jobs/index.ts";
import { as, bigScans, rowsOf, world, type World } from "./world.ts";

const DAY = 86_400_000;
const setTime = (w: World, iso: string): void => w.clock.tick((Date.parse(iso) - w.clock.now.getTime()) / 1000);
const ago = (w: World, days: number): string => new Date(w.clock.now.getTime() - days * DAY).toISOString();
const n = (w: World, db: "roster" | "vault", sql: string): number => rowsOf<{ n: number }>(w[db], `SELECT COUNT(*) AS n FROM ${sql}`)[0]!.n;

test("到期的清掉，沒到期的、還在登入的、同意紀錄都留著；沒有整張表掃過去", async () => {
  const w = await world();
  const me = await as(w, "partner");
  await as(w, "newbie");
  w.vault.raw.prepare("UPDATE logins SET ended_at = ?, ended_why = 'logout' WHERE member_id = 'newbie'").run(ago(w, 31));
  const code = w.vault.raw.prepare("INSERT INTO codes (hash, kind, data_json, created_at, expires_at) VALUES (?, 'pass', '{}', ?, ?)");
  code.run("old", ago(w, 3), ago(w, 2));
  code.run("new", ago(w, 0), ago(w, -1));
  const seen = w.vault.raw.prepare("INSERT INTO access_log (member_id, what, why, at) VALUES ('partner', 'phone', 'test', ?)");
  for (const d of [91, 89]) seen.run(ago(w, d));
  const changed = w.roster.raw.prepare("INSERT INTO changes (batch, what, member_id, tbl, at) VALUES (?, 'me.save', 'partner', 'persons', ?)");
  for (const d of [100, 91, 89]) changed.run(`b${d}`, ago(w, d));
  w.vault.raw.prepare("INSERT INTO consents (id, member_id, doc, ver, what, at) VALUES ('c1', 'partner', 'privacy', '1', 'seen', ?)").run(ago(w, 900));
  bigScans(w.roster, w.vault);
  const r = (await clean(w.ctx())) as { cleaned: Record<string, number> };
  assert.deepEqual(r.cleaned, { codes: 1, logins: 1, access_log: 1, changes: 2 });
  assert.equal(n(w, "vault", "consents"), 1);
  assert.equal((await me.ask("me/profile")).status, 200, "還登入著的不受影響");
  // 照編號從最舊的看起、最多兩千筆；service_uses 一款 App 一天才一筆
  assert.deepEqual(bigScans(w.roster, w.vault).filter((x) => !/LIMIT 2000\) AND at <|service_uses/.test(x)), []);
  assert.deepEqual(((await clean(w.ctx())) as { cleaned: object }).cleaned, {}, "再做一次沒有事");
});
test("改成非安麗會員滿一年：安麗的資料拿掉、編號留著、不寫進紀錄；配偶的獎銜不動；沒滿一年的不動", async () => {
  const w = await world();
  for (const m of ["partner", "newbie", "reviewer"]) w.roster.raw.prepare("UPDATE persons SET identity = 'non_amway', updated_at = ? WHERE id = ?").run(ago(w, m === "reviewer" ? 364 : 366), m);
  const before = n(w, "roster", "changes");
  assert.equal(((await clean(w.ctx())) as { left?: number }).left, 2);
  const one = (id: string) => rowsOf<Record<string, unknown>>(w.roster, `SELECT p.system, p.unit, p.since, p.titles_json, d.rank, (SELECT COUNT(*) FROM uplines WHERE member_id = p.id) AS ups, (SELECT COUNT(*) FROM dist_numbers WHERE dist = p.dist) AS numbers FROM persons p JOIN dists d ON d.id = p.dist WHERE p.id = '${id}'`)[0]!;
  assert.deepEqual([one("newbie").unit, one("newbie").system, one("newbie").rank, one("newbie").ups], [null, null, null, 0]);
  assert.equal(one("partner").rank, "Platinum", "配偶還在用");
  assert.ok(Number(one("newbie").numbers) > 0, "會員編號留著");
  assert.ok(one("reviewer").unit);
  assert.equal(n(w, "roster", "changes"), before);
  assert.equal(((await clean(w.ctx())) as { left?: number }).left, undefined, "做過的不會每天重做");
});
test("舊頭像檔：沒有人在用、三個月以上的才刪；名冊是空的就一個都不刪", async () => {
  const w = await world();
  const files = fakeR2();
  const c = { ...w.ctx(), env: { ...w.env, FILES: files } };
  for (const k of ["avatars/partner/now", "avatars/partner/old", "avatars/partner/recent", "badges/x.png"]) await files.put(k, new Uint8Array([1]));
  w.roster.raw.exec("UPDATE persons SET avatar_key = 'avatars/partner/now' WHERE id = 'partner'");
  w.roster.raw.prepare("INSERT INTO changes (batch, what, member_id, tbl, old_json, at) VALUES ('a', 'me.avatar', 'partner', 'persons', '{\"avatar_key\":\"avatars/partner/recent\"}', ?)").run(ago(w, -99));
  await clean(c);
  assert.equal(files.keys().length, 4, "剛放上去的不動");
  setTime(w, new Date(Date.now() + 100 * DAY).toISOString());
  await clean({ ...w.ctx(), env: c.env });
  assert.deepEqual(files.keys().sort(), ["avatars/partner/now", "avatars/partner/recent", "badges/x.png"]);
});
test("每天只做一次，時間是台灣凌晨三點", async () => {
  const w = await world();
  const go = async (iso: string) => (setTime(w, iso), await runJobs({ ...w.env, ENVIRONMENT: "test" }, fakeCtx(), w.deps), rowsOf<{ slot: string; state: string }>(w.vault, "SELECT slot, state FROM job_runs WHERE name = 'clean'"));
  assert.deepEqual(await go("2026-12-27T18:59:00.000Z"), []);
  assert.deepEqual(await go("2026-12-27T19:01:00.000Z"), [{ slot: "2026-12-28", state: "ok" }]);
  assert.equal((await go("2026-12-27T19:05:00.000Z")).length, 1);
});
test("錯誤週報：星期一整理前七天，一款一行、放三天、不寄信；沒有錯誤、不參加的就沒有", async () => {
  const w = await world();
  const at = (iso: string) => (setTime(w, iso), w.ctx());
  const report = { kind: "render", page: "/a", version: "1.0.0", n: 3 };
  await keepReports(at("2026-12-20T03:00:00.000Z"), "homework", [report]); // 上星期日：算在這一次
  await keepReports(at("2026-12-22T03:00:00.000Z"), "hglobal-join", [{ ...report, kind: "api", n: 1 }]);
  assert.deepEqual((await errorWeek(at("2026-12-20T03:00:00.000Z"))), [], "星期日還沒到");
  const monday = await errorWeek(at("2026-12-21T03:00:00.000Z"));
  assert.deepEqual(monday.map((x) => x.k), ["homework:2026-12-21"]);
  assert.match(monday[0]!.label, / 3 次，最多的是「畫面顯示錯誤」$/);
  assert.deepEqual(await errorWeek(at("2026-12-23T03:00:00.000Z")), monday, "三天內是同一件，不會再提醒一次");
  assert.deepEqual(await errorWeek(at("2026-12-24T03:00:00.000Z")), []);
  assert.deepEqual((await errorWeek(at("2026-12-28T03:00:00.000Z"))).map((x) => x.k), ["hglobal-join:2026-12-28"]);
  await (await as(w, "super")).ok("features/save", { key: "error_digest", app: "hglobal-join", joined: false });
  assert.deepEqual(await errorWeek(w.ctx()), []);
});
