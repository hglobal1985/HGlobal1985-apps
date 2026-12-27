/** 刪除帳號的期限：資料先鎖起來，期限內用同一個登入方式回來就和刪除以前一模一樣；過了、或選了立刻永久刪除，才真的清掉。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { purgeDue } from "../src/members/leave.ts";
import { clean } from "../src/jobs/clean.ts";
import { dump, minutes, rebuilt, restore, rewind, short, snapshot, step } from "./backup-help.ts";
import { appLogin, as, noticesOf, oldLogin, partner, rowsOf, U, world, type World } from "./world.ts";
import { unpack } from "../../../packages/shared/src/backup-io.ts";
import { KEEP_DAYS, NO_END } from "../../../packages/shared/src/member.ts";

type Row = Record<string, string | number | null>;
const p = (w: World, id = "partner") => rowsOf<Row>(w.roster, "SELECT * FROM persons WHERE id = ?", id)[0]!;
const held = (w: World) => rowsOf(w.vault, "SELECT 1 FROM held_rows").length;
const login = async (w: World) => {
  const s = await appLogin(w, w.browser());
  return { token: s.token, card: s.answer.card, ask: <T = unknown>(path: string, body: object = {}) => w.call<T>(path, body, s.token) };
};
/** 後台設成 90 天（平常不限天數）。 */
const ninety = (w: World) => w.roster.raw.exec("INSERT OR REPLACE INTO settings (key, value_json, updated_at) VALUES ('keep_days', '90', '')");
/** 林示範：有配偶、職務、電話、座右銘、上手，也有人填他當上手。這一份大多在測「有設天數」的樣子。 */
async function start(w: World, days = true) {
  if (days) ninety(w);
  partner(w);
  w.roster.raw.exec("INSERT OR IGNORE INTO roles (member_id, role, unit, at) VALUES ('partner', 'president', '', '')");
  const me = await login(w);
  await me.ask("me/save", { fields: { phone: "0912345678", motto: "以前的座右銘" } });
  w.clock.tick(60);
  return me;
}
const bye = async (w: World, ask: (path: string, body?: object) => Promise<{ status: number }>, more: object = {}) => {
  assert.equal((await ask("me/delete", { ok: "ok", ...more })).status, 200);
  w.clock.tick(60);
};
const PRIVATE = ["0912345678", "以前的座右銘"];
/** 一定會不一樣的：紀錄、登入、時間、版本；搜尋用的拆字回來時重算（這裡兩個人同一個編號，拆字看先後）。 */
const LOGS = ["person_parts", "changes", "events", "notices", "logins", "deletions", "login_marks", "consents", "signed_out", "access_log", "outbox"];
const bare = (d: Record<string, string[]>) =>
  Object.fromEntries(Object.entries(d).map(([t, list]) => [t, list.map((x) => {
    const r = JSON.parse(x) as Row;
    for (const k of ["ver", "updated_at", "signed_out_before", "last_at", "seen_at", "picture"]) delete r[k];
    if (t === "person_codes") delete r.at;
    return JSON.stringify(r);
  }).sort()]));

test("期限內回來：獎銜、中心、職務、上手、電話、個人資料全部和刪除以前一樣，直接進站；刪除以前的登入一樣作廢", async () => {
  const w = await world();
  const me = await start(w);
  // 先不管夫妻（下一個測試看）
  await (await as(w, "super")).ok("couples/end", { id: "partner" });
  const old = await oldLogin(w, U(1), "app", "partner", { app: "homework" });
  w.clock.tick(60);
  const was = bare(dump(w, LOGS));
  await bye(w, me.ask);
  assert.deepEqual([p(w).state, p(w).display, p(w).unit, p(w).identity], ["gone", "林示範", null, null]);
  assert.ok(!PRIVATE.some((x) => JSON.stringify(rowsOf(w.vault, "SELECT * FROM private_values")).includes(x)));
  assert.ok(held(w) > 0);
  assert.equal((await me.ask("me/profile")).status, 401);
  assert.deepEqual(rowsOf<Row>(w.roster, "SELECT kind, other FROM events WHERE member_id = 'partner' ORDER BY seq DESC LIMIT 1").map((x) => [x.kind, x.other]), [["off", "leave"]], "別的地方只先斷線，不清資料");
  const [d] = rowsOf<Row>(w.vault, "SELECT state, at, due_at FROM deletions");
  assert.deepEqual([d!.state, (Date.parse(String(d!.due_at)) - Date.parse(String(d!.at))) / 86_400_000], ["waiting", 90]);

  w.clock.tick(89 * 86_400);
  assert.deepEqual(await purgeDue(w.ctx()), { purged: 0 });
  const now = await login(w);
  assert.equal(now.card.id, "partner");
  assert.deepEqual(bare(dump(w, LOGS)), was);
  assert.equal(held(w), 0);
  assert.ok(p(w).setup_at, "不用再填一次");
  assert.equal((await me.ask("me/profile")).status, 401, "刪除以前的登入");
  assert.equal((await w.open("/v1/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: old }) })).status, 401);
  assert.deepEqual(rowsOf<Row>(w.vault, "SELECT state, back_at IS NOT NULL AS back FROM deletions").map((x) => [x.state, x.back]), [["cancelled", 1]]);
  assert.deepEqual(rowsOf<Row>(w.roster, "SELECT kind, other FROM events WHERE member_id = 'partner' AND other = 'back'").length, 1);
  // 再刪除、再回來也一樣
  await bye(w, now.ask);
  await login(w);
  assert.deepEqual(bare(dump(w, LOGS)), was);
});

test("夫妻：刪除時解除、通知配偶；回來時配偶還單身就接回去，獎銜和編號照原本；配偶已經和別人綁定就不動", async () => {
  const w = await world();
  const me = await start(w);
  const dist = () => rowsOf<Row>(w.roster, "SELECT d.rank, d.rank_mode, d.first_id, d.label FROM persons p JOIN dists d ON d.id = p.dist WHERE p.id = 'partner'")[0]!;
  const [was, numbers] = [dist(), rowsOf(w.roster, "SELECT number FROM dist_numbers WHERE dist = (SELECT dist FROM persons WHERE id = 'partner') ORDER BY number")];
  assert.equal(p(w).dist, p(w, "partner2").dist);
  await bye(w, me.ask);
  assert.equal(p(w, "partner2").dist, "partner2");
  const now = await login(w);
  assert.equal(p(w).dist, p(w, "partner2").dist);
  assert.deepEqual(dist(), was);
  assert.deepEqual(rowsOf(w.roster, "SELECT number FROM dist_numbers WHERE dist = (SELECT dist FROM persons WHERE id = 'partner') ORDER BY number"), numbers);
  assert.deepEqual(noticesOf(w, "partner2").map((x) => x[0]), ["couple.unbound", "couple.bound"]);

  await bye(w, now.ask);
  await (await as(w, "super")).ok("couples/bind", { a: "partner2", b: "newbie", ok: "ok" });
  await login(w);
  assert.equal(p(w).dist, "partner");
  assert.equal(p(w, "partner2").dist, p(w, "newbie").dist);
});

test("管理員刪掉的人回來：職務不恢復，其他照樣；停用中的還是停用", async () => {
  const w = await world();
  await start(w);
  const boss = await as(w, "super");
  await boss.ok("people/delete", { id: "partner", ok: "ok" });
  w.clock.tick(60);
  assert.deepEqual((await boss.ok<{ list: Row[] }>("people/leaving")).list.map((x) => [x.id, x.name, x.self]), [["partner", "林示範", false]]);
  await login(w);
  assert.deepEqual(rowsOf(w.roster, "SELECT 1 FROM roles WHERE member_id = 'partner'"), []);
  assert.equal(rowsOf<Row>(w.vault, "SELECT value FROM private_values WHERE member_id = 'partner' AND key = 'phone'")[0]!.value, "0912345678");
  await boss.ok("people/off", { id: "partner", why: "測試" });
  await boss.ok("people/delete", { id: "partner", ok: "ok" });
  w.clock.tick(60);
  const b = w.browser();
  assert.equal((await b.back("line", await b.start("line"), { sub: "line-partner", name: "林示範" })).status, 403);
  assert.equal(p(w).state, "off");
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM suspensions WHERE member_id = 'partner' AND ended_at IS NULL").length, 1);
});

test("期限到了：鎖著的整批刪掉、通知用過的 App、頭像檔也刪；只剩名字和登入記號，再回來是新會員、編號一樣", async () => {
  const w = await world();
  const me = await start(w);
  w.roster.raw.exec("UPDATE persons SET avatar_key = 'avatars/partner-1' WHERE id = 'partner'; INSERT OR IGNORE INTO app_members (member_id, app, first_at, last_at) VALUES ('partner', 'homework', '', ''); UPDATE apps SET hook_on = 1 WHERE id = 'homework'");
  await w.env.FILES!.put("avatars/partner-1", "x");
  await bye(w, me.ask);
  const hooks = () => rowsOf(w.roster, "SELECT 1 FROM hooks WHERE member_id = 'partner' AND type = 'member.deleted'").length;
  assert.equal(hooks(), 0);
  w.clock.tick(90 * 86_400);
  // 沒人用的頭像檔會被整理掉：鎖著的不算沒人用
  await clean(w.ctx());
  assert.ok(await w.env.FILES!.get("avatars/partner-1"));
  assert.deepEqual(await purgeDue(w.ctx()), { purged: 1 });
  await w.exec.drain();
  assert.equal(await w.env.FILES!.get("avatars/partner-1"), null);
  assert.deepEqual([held(w), hooks(), p(w).state, p(w).display], [0, 1, "gone", "林示範"]);
  const left = JSON.stringify([dump(w), rowsOf(w.vault, "SELECT * FROM outbox")]);
  for (const x of PRIVATE) assert.ok(!left.includes(x), x);
  assert.deepEqual(rowsOf<Row>(w.roster, "SELECT kind FROM events WHERE member_id = 'partner' ORDER BY seq DESC LIMIT 1").map((x) => x.kind), ["deleted"]);
  assert.deepEqual(await purgeDue(w.ctx()), { purged: 0 });
  const now = await login(w);
  assert.equal(now.card.id, "partner");
  assert.deepEqual([p(w).setup_at, p(w).identity], [null, null]);
});

test("平常不限天數：過了三十年排程也不清，回來照樣全部恢復；他要求清掉時後台按得掉", async () => {
  const w = await world();
  const me = await start(w, false);
  assert.deepEqual((await me.ask("me/leave")).data, { days: KEEP_DAYS.forever });
  await bye(w, me.ask);
  assert.equal(rowsOf<Row>(w.vault, "SELECT due_at FROM deletions")[0]!.due_at, NO_END);
  w.clock.tick(30 * 365 * 86_400);
  assert.deepEqual(await purgeDue(w.ctx()), { purged: 0 });
  assert.ok(held(w) > 0);
  const now = await login(w);
  assert.deepEqual([now.card.id, p(w).state, held(w)], ["partner", "ok", 0]);
  assert.equal(rowsOf<Row>(w.vault, "SELECT value FROM private_values WHERE member_id = 'partner' AND key = 'phone'")[0]!.value, "0912345678");
  await bye(w, now.ask);
  const boss = await as(w, "super");
  assert.deepEqual((await boss.ok<{ list: Row[] }>("people/leaving")).list.map((x) => [x.id, x.until]), [["partner", NO_END]]);
  await boss.ok("people/purge", { id: "partner", ok: "ok" });
  assert.equal(held(w), 0);
});

test("立刻永久刪除、天數設成 0：都不鎖；天數只有超級管理員能改：不限，或 0 到十年", async () => {
  const w = await world();
  const me = await start(w);
  assert.deepEqual((await me.ask("me/leave")).data, { days: 90 });
  await bye(w, me.ask, { now: true });
  assert.equal(held(w), 0);
  assert.equal(rowsOf<Row>(w.vault, "SELECT state FROM deletions")[0]!.state, "done");
  const boss = await as(w, "super");
  await (await as(w, "secretary")).no("settings/save", { key: "keep_days", value: 30 }, "forbidden");
  for (const value of [-2, KEEP_DAYS.most + 1, 1.5, "30"]) await boss.no("settings/save", { key: "keep_days", value }, "invalid_field");
  await boss.ok("settings/save", { key: "keep_days", value: KEEP_DAYS.forever });
  await boss.ok("settings/save", { key: "keep_days", value: 0 });
  const other = await as(w, "newbie");
  assert.deepEqual(await other.ok("me/leave"), { days: 0 });
  assert.equal((await other.ok<{ until: string | null }>("me/delete", { ok: "ok" })).until, null);
  assert.equal(held(w), 0);
});

test("後台馬上永久清除：要打 ok、只有總部；原本是超級管理員的只有超級管理員能清；清過的不能再清", async () => {
  const w = await world();
  const me = await start(w);
  await bye(w, me.ask);
  const [boss, office] = [await as(w, "super"), await as(w, "secretary")];
  await (await as(w, "newbie")).no("people/leaving", {}, "forbidden");
  await office.no("people/purge", { id: "partner" }, "not_sure");
  assert.deepEqual(await office.ok("people/purge", { id: "partner", ok: "ok" }), { list: [] });
  assert.equal(held(w), 0);
  await office.no("people/purge", { id: "partner", ok: "ok" }, "not_waiting");
  w.roster.raw.exec("INSERT INTO roles (member_id, role, unit, at) VALUES ('newbie', 'super_admin', '', '')");
  await boss.ok("people/delete", { id: "newbie", ok: "ok" });
  await office.no("people/purge", { id: "newbie", ok: "ok" }, "forbidden");
  assert.deepEqual(await boss.ok("people/purge", { id: "newbie", ok: "ok" }), { list: [] });
});

const full = (w: World, say: string) => {
  assert.deepEqual([p(w).state, p(w).display, p(w).identity !== null, p(w).setup_at !== null], ["ok", "林示範", true, true], say);
  assert.deepEqual(rowsOf<Row>(w.vault, "SELECT value FROM private_values WHERE member_id = 'partner' AND key = 'phone'").map((x) => x.value), ["0912345678"], say);
};
test("還原備份時他還在期限內：照樣是刪除的，鎖著的還在，回來一樣全部恢復；資料庫整個不見也一樣", async () => {
  for (const mode of ["missing", "all"] as const) {
    const w = await world();
    const me = await start(w);
    await step(w);
    await bye(w, me.ask);
    await w.exec.drain();
    if (mode === "all") {
      const fresh = await rebuilt(w);
      await restore(fresh, {});
      assert.equal(p(fresh).state, "gone");
      assert.ok(held(fresh) > 0);
      assert.equal(rowsOf(fresh.vault, "SELECT 1 FROM private_values WHERE member_id = 'partner'").length, 0);
      assert.deepEqual(rowsOf<Row>(fresh.vault, "SELECT due_at FROM deletions"), rowsOf<Row>(w.vault, "SELECT due_at FROM deletions"), "照原本說好的那一天清除");
      await login(fresh);
      full(fresh, "資料庫不見以後");
    }
    await restore(w, { mode });
    assert.equal(p(w).state, "gone", mode);
    assert.equal(rowsOf(w.vault, "SELECT 1 FROM private_values WHERE member_id = 'partner'").length, 0);
    await login(w);
    full(w, mode);
  }
});

test("期限內回來過的人：從他刪除以前、或鎖著那時候的備份還原，都是他現在的樣子，不會又被刪掉", async () => {
  for (const during of [false, true]) {
    const w = await world();
    const me = await start(w);
    if (!during) await step(w);
    await bye(w, me.ask);
    await w.exec.drain();
    if (during) await step(w);
    await login(w);
    await w.exec.drain();
    w.clock.tick(3600);
    const fresh = await rebuilt(w);
    await restore(fresh, {});
    full(fresh, `資料庫不見 ${during}`);
    assert.equal(held(fresh), 0);
    for (const mode of ["missing", "all"] as const) {
      await restore(w, { mode });
      full(w, `${mode} ${during}`);
      assert.equal(held(w), 0);
    }
  }
});

test("資料庫倒回他刪除以前，再放回先存好的那一份：還是鎖著的，回來一樣恢復", async () => {
  const w = await world();
  const me = await start(w);
  const [T, was] = [w.clock.now.toISOString(), snapshot(w)];
  w.clock.tick(60);
  await bye(w, me.ask);
  w.vault.raw.prepare("INSERT INTO backups (id, at) VALUES ('before-now', ?)").run(w.clock.now.toISOString());
  await minutes(w, 2);
  rewind(was);
  await restore(w, { since: T }, "before-now");
  assert.equal(p(w).state, "gone");
  await login(w);
  full(w, "倒回去以後");
});

test("永久清除以後：從鎖著那時候的備份還原，鎖著的不會又跑回來；舊備份也會清掉他", async () => {
  const w = await world();
  const me = await start(w);
  await bye(w, me.ask);
  await step(w);
  w.clock.tick(3600);
  await (await as(w, "super")).ok("people/purge", { id: "partner", ok: "ok" });
  await w.exec.drain();
  const fresh = await rebuilt(w);
  await restore(fresh, {});
  for (const x of [fresh, w]) {
    if (x === w) await restore(w, { mode: "all" });
    assert.deepEqual([held(x), p(x).state], [0, "gone"]);
    assert.deepEqual(rowsOf<Row>(x.vault, "SELECT state FROM deletions").map((d) => d.state), ["done"]);
  }
  for (let day = 0; day < 23; day++) {
    w.clock.tick(86_400);
    await minutes(w, 2);
  }
  await minutes(w, 40, short(40));
  for (const o of (await w.env.FILES!.list({ prefix: "backup/", limit: 1000 })).objects.filter((x) => x.key.endsWith(".gz"))) {
    const text = JSON.stringify((await unpack(await (await w.env.FILES!.get(o.key))!.arrayBuffer())).rows);
    for (const x of PRIVATE) assert.ok(!text.includes(x), `${o.key} 還有${x}`);
  }
});
