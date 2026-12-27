/** 從備份還原：資料庫整個不見、弄丟幾筆、整份換回那一天；還原以後，那之後的合併、刪除、停用、登出都還算數。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { fakeCtx } from "../../../packages/devkit/src/index.ts";
import type { BackupTable } from "../../../packages/shared/src/backup.ts";
import { unpack } from "../../../packages/shared/src/backup-io.ts";
import { runJobs } from "../src/jobs/index.ts";
import { backupRow, DAY, dump, minutes, rebuilt, restore, rewind, short, snapshot, step } from "./backup-help.ts";
import { as, noticesOf, partner, rowsOf, world, type World } from "./world.ts";

const one = <T>(w: World, id: string, cols: string) => rowsOf<T>(w.roster, `SELECT ${cols} FROM persons WHERE id = ?`, id)[0]!;
/** 還原本身會留下的（紀錄、通知的編號跳過用過的）不比。 */
const LOGS = ["changes", "notices", "events"];
const alive = async (w: World, token: string) => (await w.call<{ ok: boolean }>("session/check", {}, token)).data.ok;

test("資料庫整個不見：放回去以後每一筆都一樣，登入過的人不用重新登入，後來刪掉的人不會跑回來", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  const [me, bye] = [await as(w, "partner"), await as(w, "consumer")];
  await boss.ok("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  await boss.ok("people/off", { id: "outsider", why: "測試" });
  await me.ok("me/save", { fields: { phone: "0922345678", motto: "每天進步一點點" } });
  w.clock.tick(60);
  await step(w);
  const was = dump(w, LOGS);
  // 備份以後才刪掉的人
  await bye.ok("me/delete", { ok: "ok" });
  await w.exec.drain();

  const fresh = await rebuilt(w);
  fresh.clock.tick(3600);
  const note = await restore(fresh, {}, DAY, short(9));
  assert.match(note, /補回/);
  assert.match(note, /1 個已經刪除的帳號照樣刪掉了/);
  const now = dump(fresh, LOGS);
  for (const [t, list] of Object.entries(was)) {
    const of = (x: string) => /"consumer"/.test(x);
    if (t === "deletions") continue;
    assert.deepEqual(now[t]!.filter((x) => !of(x)), list.filter((x) => !of(x)), t);
  }
  assert.deepEqual(one(fresh, "consumer", "state, legal_name"), { state: "gone", legal_name: "消費者範例" }, "只留名字");
  assert.equal(await alive(fresh, me.token), true);
  assert.equal(await alive(fresh, bye.token), false);
  // 通知的編號往後跳：App 記得的「看到第幾則」才不會蓋過新的
  assert.ok(rowsOf<{ n: number }>(fresh.roster, "SELECT MAX(seq) n FROM notices")[0]!.n > 100_000);
});

test("弄丟幾筆：只補不見的，改過的、後來才有的都不動；做之前先把現在的樣子存一份", async () => {
  const w = await world();
  partner(w);
  const [me, other] = [await as(w, "partner"), await as(w, "partner")];
  await step(w);
  w.clock.tick(3600);
  // 那之後：登出一支手機、改了名字、來了一位新會員，然後有人把上手和代碼弄丟了
  await other.ok("session/end", { which: "this" });
  w.roster.raw.exec("UPDATE persons SET legal_name = '林新名' WHERE id = 'partner'");
  w.roster.raw.exec("INSERT INTO persons (id, registered, state, name, dist, source, created_at, updated_at) VALUES ('later', 1, 'ok', '後來的', 'later', 'test', '2026-12-25', '2026-12-25')");
  const lost = rowsOf(w.roster, "SELECT * FROM uplines").length + rowsOf(w.roster, "SELECT * FROM person_codes").length;
  w.roster.raw.exec("DELETE FROM uplines; DELETE FROM person_codes;");
  const note = await restore(w, { mode: "missing" });
  assert.equal(note, `補回 ${lost} 筆`);
  assert.equal(one<{ legal_name: string }>(w, "partner", "legal_name").legal_name, "林新名");
  assert.equal(one<{ state: string }>(w, "later", "state").state, "ok");
  assert.equal(await alive(w, me.token), true);
  assert.equal(await alive(w, other.token), false);
  // 還原前那一份也是完整的備份：後悔了可以再放回來
  assert.ok(backupRow(w, "before-r1")!.done_at);
  // 只放「獎銜和中心」那一部分
  w.roster.raw.exec("UPDATE ranks SET name = '弄錯了' WHERE code = 'Diamond'; UPDATE persons SET legal_name = '不要動我' WHERE id = 'partner'");
  assert.equal(await restore(w, { mode: "all", part: "org" }), "換回 1 筆");
  assert.equal(one<{ legal_name: string }>(w, "partner", "legal_name").legal_name, "不要動我");
});

test("整份換回那一天：那之後的合併、拆回、刪除、停用、恢復、登出全部照樣，而且不再通知", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  const { merge: before } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  await boss.ok("people/off", { id: "consumer", why: "先停用" });
  const kept = await as(w, "sound");
  w.clock.tick(60);
  await step(w);
  w.clock.tick(3600);

  // 那之後發生的事
  await boss.ok("merge/undo", { id: before });
  await boss.ok("merge/do", { kept: "sound", dropped: "p-guest1", picks: { job_title: "dropped" }, ok: "ok" });
  await boss.ok("people/on", { id: "consumer" });
  await boss.ok("people/off", { id: "reviewer", why: "後停用" });
  const forced = await as(w, "founder");
  await boss.ok("people/signout", { id: "founder" });
  await boss.ok("people/delete", { id: "outsider", ok: "ok" });
  const later = await as(w, "partner2");
  await w.exec.drain();
  w.clock.tick(60);
  const good = dump(w, [...LOGS, "merges", "merge_rows"]);
  const told = ["newbie", "waiting", "sound", "founder", "consumer", "reviewer", "partner"].map((m) => noticesOf(w, m).length);

  // 有人把大家的名字、獎銜弄壞了 → 整份換回
  w.roster.raw.exec("UPDATE persons SET legal_name = '壞掉', state = 'ok', signed_out_before = NULL WHERE id <> 'outsider'; UPDATE dists SET rank = NULL;");
  const note = await restore(w, { mode: "all" });
  assert.match(note, /2 組合併或拆回照樣做好了/);
  assert.match(note, /停用或恢復照樣/);
  const now = dump(w, [...LOGS, "merges", "merge_rows"]);
  // 版本和更新時間本來就會往前走，其他每一筆都和弄壞以前一樣
  const plain = (list: string[]) => list.map((x) => x.replace(/"ver":\d+/, "").replace(/"updated_at":"[^"]*"/, "").replace(/"signed_out_before":"[^"]*"/, "\"signed_out_before\":\"有\"")).sort();
  for (const t of Object.keys(good)) assert.deepEqual(plain(now[t]!), plain(good[t]!), t);
  assert.equal(one<{ state: string }>(w, "reviewer", "state").state, "off");
  assert.equal(one<{ state: string }>(w, "consumer", "state").state, "ok");
  assert.equal(one<{ s: string }>(w, "p-guest1", "merged_into AS s").s, "sound");
  assert.equal(one<{ s: string | null }>(w, "waiting", "merged_into AS s").s, null);
  assert.deepEqual([await alive(w, forced.token), await alive(w, kept.token), await alive(w, later.token), await alive(w, boss.token)], [false, true, true, true]);
  assert.deepEqual(["newbie", "waiting", "sound", "founder", "consumer", "reviewer", "partner"].map((m) => noticesOf(w, m).length), told);
  // 合併的留底也換成新的一份：七天內還是拆得回來
  const list = await boss.ok<{ list: { id: string; dropped: { id: string }; canUndo: boolean; undoneAt: string | null }[] }>("merge/list");
  const again = list.list.find((x) => x.dropped.id === "p-guest1")!;
  assert.equal(again.canUndo, true);
  await boss.ok("merge/undo", { id: again.id });
  assert.equal(one<{ s: string | null }>(w, "p-guest1", "merged_into AS s").s, null);
});

test("只補不見的：那之後拆回過帳號就不做，說明要怎麼辦；那之後才合併的，搬走的資料不會又長回來", async () => {
  const w = await world();
  const boss = await as(w, "super");
  await step(w);
  w.clock.tick(3600);
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  await w.exec.drain();
  const good = dump(w, LOGS);
  assert.match(await restore(w, { mode: "missing" }), /沒有東西要放|補回/);
  const now = dump(w, LOGS);
  for (const t of Object.keys(good)) assert.deepEqual(now[t], good[t], t);
  // 明天的備份裡是合在一起的，後來拆回 → 不能只補不見的
  w.clock.tick(86_400);
  await minutes(w, 3);
  await boss.ok("merge/undo", { id: merge });
  assert.match(await restore(w, { mode: "missing" }, "2026-12-26"), /失敗：那之後拆回過合併的帳號/);
});

test("資料庫用 Time Travel 倒回去：從先存好的那一份，把那之後的新會員、登入、登出、停用、合併補回來", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  const { merge } = await boss.ok<{ merge: string }>("merge/do", { kept: "newbie", dropped: "waiting", picks: {}, ok: "ok" });
  const [phone, quit] = [await as(w, "partner"), await as(w, "partner")];
  const [T, was] = [w.clock.now.toISOString(), snapshot(w)];
  w.clock.tick(600);
  // 倒回的時間以後發生的事
  w.roster.raw.exec("INSERT INTO persons (id, registered, state, name, dist, source, created_at, updated_at) VALUES ('later', 1, 'ok', '後來的', 'later', 'test', '2026-12-25', '2026-12-25')");
  const later = await as(w, "later");
  await quit.ok("session/end", { which: "this" });
  await boss.ok("people/off", { id: "reviewer", why: "停用" });
  await boss.ok("merge/undo", { id: merge });
  await boss.ok("merge/do", { kept: "sound", dropped: "p-guest1", picks: {}, ok: "ok" });
  await w.exec.drain();
  w.clock.tick(60);
  w.vault.raw.prepare("INSERT INTO backups (id, at) VALUES ('before-now', ?)").run(w.clock.now.toISOString());
  await minutes(w, 2);
  assert.ok(backupRow(w, "before-now")!.done_at);
  rewind(was);
  assert.equal(await alive(w, later.token), false);
  assert.equal(await alive(w, quit.token), true);

  assert.match(await restore(w, { since: T }, "before-now"), /2 組合併或拆回照樣做好了/);
  assert.deepEqual([await alive(w, later.token), await alive(w, quit.token), await alive(w, phone.token), await alive(w, boss.token)], [true, false, true, true]);
  assert.equal(one<{ state: string }>(w, "reviewer", "state").state, "off");
  assert.equal(one<{ s: string | null }>(w, "waiting", "merged_into AS s").s, null);
  assert.equal(one<{ s: string }>(w, "p-guest1", "merged_into AS s").s, "sound");
});

test("停機的時候：平常的排程都不做，只有還原可以做", async () => {
  const w = await world();
  await step(w);
  const env = { ...w.env, CLOSED: "1" };
  w.vault.raw.prepare("DELETE FROM backups").run();
  await runJobs(env, fakeCtx(), w.deps);
  assert.equal(backupRow(w), undefined);
  w.roster.raw.exec("DELETE FROM uplines");
  w.vault.raw.prepare("INSERT INTO restores (id, kind, backup_id, at) VALUES ('r1', 'real', ?, ?)").run(DAY, w.clock.now.toISOString());
  await runJobs(env, fakeCtx(), w.deps);
  assert.equal(rowsOf<{ ok: number }>(w.vault, "SELECT ok FROM restores WHERE id = 'r1'")[0]!.ok, 1);
  assert.ok(rowsOf(w.roster, "SELECT 1 FROM uplines").length > 0);
});

test("刪除帳號滿三個星期：還留著的舊備份也拿掉他；從拿掉以後的備份放回來，和真的刪掉以後一樣", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  const me = await as(w, "partner2");
  w.vault.raw.prepare("INSERT INTO private_values (member_id, key, value, updated_at) VALUES ('partner2', 'phone', '0922000111', '2026-01-01')").run();
  await boss.ok("merge/do", { kept: "partner2", dropped: "p-guest1", picks: {}, ok: "ok" });
  w.clock.tick(60);
  await minutes(w, 3);
  await me.ok("me/delete", { ok: "ok", now: true });
  await w.exec.drain();
  const good = dump(w, [...LOGS, "deletions"]);
  const texts = async () => {
    const out: string[] = [];
    for (const o of (await w.env.FILES!.list({ prefix: "backup/", limit: 1000 })).objects.filter((x) => x.key.endsWith(".gz"))) out.push(`${o.key} ${JSON.stringify((await unpack(await (await w.env.FILES!.get(o.key))!.arrayBuffer())).rows)}`);
    return out;
  };
  assert.ok((await texts()).some((x) => x.includes("陳示範")));
  // 二十天內都還在（誤刪救得回來）
  for (let day = 0; day < 20; day++) {
    w.clock.tick(86_400);
    await minutes(w, 2);
  }
  assert.ok((await texts()).some((x) => x.includes("0922000111")));
  w.clock.tick(86_400);
  await minutes(w, 40, short(40));
  w.clock.tick(86_400);
  await minutes(w, 40, short(40));
  // 配偶自己收到的「你和他的夫妻綁定解除了」是配偶的通知，不算；他自己那一筆只剩空殼和名字（聊過的對話要看得出是誰）
  const shell = /\["partner2",1,"gone",null,"陳示範",null,"陳示範",/g;
  assert.ok((await texts()).filter((x) => x.includes("roster.persons.")).every((x) => x.match(shell)?.length === 1), "每一份裡的他都是空殼");
  const left = (await texts()).map((x) => x.replace(shell, "")).filter((x) => /陳示範|0922000111|外部講師範例/.test(x) && !x.includes("roster.notices."));
  assert.deepEqual(left.map((x) => x.slice(0, 90)), []);
  assert.ok(rowsOf(w.vault, "SELECT 1 FROM deletions WHERE scrubbed_at IS NULL").length === 0);
  // 每一份的筆數、說明檔都跟著改，演練照樣過
  const b = backupRow(w)!;
  const tables = JSON.parse(b.state_json) as BackupTable[];
  assert.equal(b.rows, tables.flatMap((t) => t.files).reduce((a, f) => a + f.n, 0));

  const fresh = await rebuilt(w);
  for (const o of (await w.env.FILES!.list({ prefix: "backup/gone/", limit: 100 })).objects) await w.env.FILES!.delete(o.key);
  await restore(fresh, {}, DAY);
  const now = dump(fresh, [...LOGS, "deletions"]);
  // 配偶那幾筆不比：備份那天他們還綁在一起，剩下的那位留在原本的直銷權裡，本來就不一樣
  const plain = (list: string[]) => list.filter((x) => !x.includes('"partner"') && !x.includes("couple1")).map((x) => x.replace(/"ver":\d+/, "").replace(/"updated_at":"[^"]*"/, "")).sort();
  for (const t of ["persons", "person_codes", "person_names", "person_parts", "dists", "dist_numbers", "uplines", "identities", "private_values", "field_values", "merges", "merge_rows", "roles", "social_links"]) assert.deepEqual(plain(now[t]!), plain(good[t]!), t);
});
