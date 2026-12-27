/** 永久清除以後才回來：同一個 LINE／Google／Apple 沿用原本的編號，其他一律從頭來（期限內回來全部恢復的在 leave.test.ts）；還原備份時不會又把他刪掉，以前的個資也不會跟著回來。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { bindTo } from "../../../packages/devkit/src/index.ts";
import { rosterCache, rosterClient } from "../../../packages/member-kit/src/index.ts";
import { unpack } from "../../../packages/shared/src/backup-io.ts";
import { ownerOf, signUp } from "../src/auth/identity.ts";
import { rosterFetch } from "../src/roster/handler.ts";
import { backupRow, DAY, minutes, rebuilt, restore, rewind, short, snapshot, step } from "./backup-help.ts";
import { ISSUER } from "./helpers.ts";
import { appLogin, as, LINE, oldLogin, partner, rowsOf, U, world, type World } from "./world.ts";

type Row = Record<string, string | number | null>;
const p = (w: World, id = "partner") => rowsOf<Row>(w.roster, "SELECT * FROM persons WHERE id = ?", id)[0]!;
const google = { provider: "google" as const, sub: "google-partner", name: "林示範", emailOk: false, relay: false };
const line = { provider: "line" as const, sub: LINE.sub, name: "回來的林示範", emailOk: false, relay: false };
/** 林示範有 LINE、Google 兩種登入，留了電話，然後自己選「立刻永久刪除」。回刪除前的登入。 */
async function leave(w: World) {
  w.logins([{ member: "partner", provider: "line" }, { member: "partner", provider: "google" }]);
  const s = await appLogin(w, w.browser());
  const ask = <T = unknown>(path: string, body: object = {}) => w.call<T>(path, body, s.token);
  await ask("me/save", { fields: { phone: "0912345678", motto: "以前的座右銘" } });
  w.clock.tick(60);
  return { token: s.token, ask, bye: async () => (assert.equal((await ask("me/delete", { ok: "ok", now: true })).status, 200), w.clock.tick(60)) };
}
const back = async (w: World, who = LINE as typeof LINE & { name: string }) => {
  const b = w.browser();
  const s = await appLogin(w, b, "line", who);
  return { s, b };
};

test("刪除再回來：同一個 LINE 直接沿用原本的編號，不用再問來過嗎；名字、獎銜、中心、職務、編號、電話都從頭來；刪除前的登入一樣作廢", async () => {
  const w = await world();
  w.roster.raw.exec("INSERT OR IGNORE INTO roles (member_id, role, unit, at) VALUES ('partner', 'president', '', '')");
  const old = await oldLogin(w, U(1), "app", "partner", { app: "homework" });
  const me = await leave(w);
  const born = p(w).created_at;
  w.vault.raw.prepare("INSERT INTO oauth_subs (id, client, sub, member_id, at) VALUES ('echo.site-1', 'echo', 'site-1', 'partner', '')").run();
  await me.bye();
  assert.deepEqual([p(w).state, p(w).display], ["gone", "林示範"]);
  const marks = rowsOf<Row>(w.vault, "SELECT * FROM login_marks ORDER BY mark");
  assert.deepEqual(marks.map((m) => [m.member_id, m.off, m.used_at]), [["partner", 0, null], ["partner", 0, null]]);
  assert.ok(!/line|google|林示範/.test(JSON.stringify(marks)), "記號看不出是誰");
  w.clock.tick(3600);

  const { s } = await back(w, { ...LINE, name: "回來的林示範" });
  assert.equal(s.answer.card.id, "partner");
  const now = p(w);
  assert.deepEqual([now.state, now.display, now.legal_name, now.dist, now.identity, now.unit, now.rank_own, now.passed, now.setup_at], ["ok", "回來的林示範", null, "partner", null, null, null, 0, null]);
  assert.ok(String(now.created_at) > String(born));
  assert.equal(s.answer.card.rank ?? null, null);
  assert.deepEqual(s.answer.card.roles ?? [], []);
  for (const [db, sql] of [[w.roster, "SELECT 1 FROM roles WHERE member_id = 'partner'"], [w.roster, "SELECT 1 FROM uplines WHERE member_id = 'partner'"], [w.roster, "SELECT 1 FROM dist_numbers WHERE dist = 'partner'"], [w.vault, "SELECT 1 FROM private_values WHERE member_id = 'partner'"]] as const) assert.deepEqual(rowsOf(db, sql), [], sql);
  // 刪除前的登入：新的、舊接法的都不能用
  assert.equal((await me.ask("me/profile")).status, 401);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, me.token)).data.ok, false);
  assert.equal((await w.open("/v1/auth/refresh", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ refresh_token: old }) })).status, 401);
  assert.ok(p(w).signed_out_before, "以前的登入到哪一刻作廢，還記著");
  // 別的地方怎麼知道：照順序寫著刪除、又回來了
  const kinds = rowsOf<Row>(w.roster, "SELECT kind, other FROM events WHERE member_id = 'partner' AND (kind = 'deleted' OR other = 'back') ORDER BY seq").map((x) => [x.kind, x.other]);
  assert.deepEqual(kinds, [["deleted", null], ["on", "back"]]);
  assert.deepEqual(rowsOf<Row>(w.vault, "SELECT sub, member_id FROM oauth_subs WHERE client = 'echo'").map((x) => [x.sub, x.member_id]), [["site-1", "partner"]], "別的網站認得的編號也不變");
  // 另一種登入方式也是他的：自動接上，不會多出一個帳號
  w.clock.tick(60);
  assert.deepEqual(await signUp(w.ctx(), google, "TW", null), { member: "partner", isNew: false });
  assert.equal(await ownerOf(w.ctx(), google), "partner");
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM persons WHERE display = '林示範'").length, 0);
});

test("刪除、回來、再刪除、再回來：每一次都接得上；沒有記號（這次以前刪除的）、或換過鑰匙：照新會員處理", async () => {
  const w = await world();
  await (await leave(w)).bye();
  for (let i = 0; i < 2; i++) {
    const { s } = await back(w);
    assert.equal(s.answer.card.id, "partner");
    w.clock.tick(60);
    assert.equal((await w.call("me/delete", { ok: "ok", now: true }, s.token)).status, 200);
    w.clock.tick(60);
  }
  assert.deepEqual(rowsOf<Row>(w.vault, "SELECT back_at IS NOT NULL AS back FROM deletions WHERE member_id = 'partner' ORDER BY at").map((x) => x.back), [1, 1, 0]);
  const files = async (at: string) => (await w.env.FILES!.list({ prefix: `backup/${at}/`, limit: 100 })).objects.map((o) => o.key.split("/")[2]);
  assert.deepEqual([await files("gone"), await files("back")], [["partner"], []]);
  // 換過鑰匙：舊的記號對不上，當新會員，不會認錯人
  w.env.WEBHOOK_SIGNING_KEY = "another-key";
  assert.equal((await w.browser().signIn("line", LINE)).pathname, "/go/new");
  delete w.env.WEBHOOK_SIGNING_KEY;
  const fresh = await signUp(w.ctx(), line, "TW", null);
  assert.ok(fresh.isNew && fresh.member !== "partner");
});

test("停用中被刪除的人回來一樣是停用；管理員恢復以後才進得來", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  await boss.ok("people/off", { id: "partner", why: "測試" });
  await boss.ok("people/delete", { id: "partner", ok: "ok" });
  w.clock.tick(60);
  const b = w.browser();
  const res = await b.back("line", await b.start("line"), LINE);
  assert.equal(res.status, 403);
  assert.match(await res.text(), /停用中/);
  assert.equal(p(w).state, "off");
  await boss.ok("people/on", { id: "partner" });
  assert.equal((await back(w)).s.answer.card.id, "partner");
});

test("說「我來過」、用以前刪除過的 Google 確認：回到原本的編號，新的 LINE 也接上", async () => {
  const w = await world();
  await (await leave(w)).bye();
  const b = w.browser();
  const other = { sub: "line-second", name: "新的手機" };
  const page = await b.signIn("line", other);
  assert.equal(page.pathname, "/go/new");
  const to = await b.signIn("google", { sub: google.sub, name: "林示範" }, { claim: page.searchParams.get("k")! });
  assert.ok(to.searchParams.get("code"), to.href);
  assert.equal(await ownerOf(w.ctx(), { provider: "line", sub: other.sub }), "partner");
  assert.equal(p(w).state, "ok");
});

test("空殼有名字，但是找人、名單、人數都沒有他；編號查得到名字", async () => {
  const w = await world();
  partner(w);
  const boss = await as(w, "super");
  const total = async () => (await boss.ok<{ members: { total: number } }>("today/overview")).members.total;
  const n = await total();
  await boss.ok("people/delete", { id: "partner", ok: "ok" });
  assert.equal(await total(), n - 1);
  assert.deepEqual((await boss.ok<{ list: { id: string }[] }>("people/suggest", { text: "林示範" })).list.filter((x) => x.id === "partner"), []);
  for (const text of ["", "林示範"]) assert.deepEqual((await boss.ok<{ list: { id: string }[] }>("people/list", { text })).list.filter((x) => x.id === "partner"), []);
  const roster = rosterClient(bindTo((req) => rosterFetch(req, { DB: w.roster, ISSUER })), { app: "learn", cache: rosterCache() });
  assert.deepEqual((await roster.people({ text: "林示範" })).filter((x) => x.id === "partner"), []);
  const card = (await roster.cards(["partner"])).get("partner")!;
  assert.deepEqual([card.name, card.state, card.avatar, card.rank], ["林示範", "gone", null, null]);
});

test("還原備份：回來的人不會又被刪掉，回來以前的電話、獎銜、職務也不會跟著回來（只補不見的、整份換回都一樣）", async () => {
  for (const mode of ["missing", "all"] as const) {
    const w = await world();
    const me = await leave(w);
    await step(w);
    await me.bye();
    const { s } = await back(w, { ...LINE, name: "回來的林示範" });
    w.clock.tick(3600);
    const was = p(w);
    await restore(w, { mode });
    const now = p(w);
    assert.deepEqual([now.state, now.display, now.legal_name, now.identity, now.rank_own], ["ok", "回來的林示範", null, null, null], mode);
    assert.equal(now.created_at, was.created_at);
    for (const [db, sql] of [[w.vault, "SELECT value FROM private_values WHERE member_id = 'partner'"], [w.roster, "SELECT value_json FROM field_values WHERE member_id = 'partner'"], [w.roster, "SELECT 1 FROM dist_numbers WHERE dist = 'partner'"], [w.roster, "SELECT 1 FROM uplines WHERE member_id = 'partner'"]] as const) assert.deepEqual(rowsOf(db, sql), [], `${mode} ${sql}`);
    assert.equal((await w.call<{ ok: boolean }>("session/check", {}, s.token)).data.ok, true, "回來以後的登入照樣有效");
    assert.equal((await w.call<{ ok: boolean }>("session/check", {}, me.token)).data.ok, false);
    assert.deepEqual(rowsOf<Row>(w.vault, "SELECT provider FROM identities WHERE member_id = 'partner'").map((x) => x.provider), ["line"]);
  }
});

test("資料庫整個不見、只剩他刪除以前的備份：照樣刪掉以前的資料，他再登入一次就接回原本的編號；回來以後才做的備份就原樣放回去", async () => {
  const w = await world();
  const me = await leave(w);
  await step(w);
  await me.bye();
  await back(w, { ...LINE, name: "回來的林示範" });
  w.clock.tick(86_400);
  await minutes(w, 3);
  const later = "2026-12-26";
  assert.ok(backupRow(w, later)?.done_at);

  const fresh = await rebuilt(w);
  await restore(fresh, {}, later);
  assert.deepEqual([p(fresh).state, p(fresh).display], ["ok", "回來的林示範"]);

  const older = await rebuilt(w);
  assert.match(await restore(older, {}, DAY), /1 個已經刪除的帳號照樣刪掉了/);
  assert.deepEqual([p(older).state, p(older).display], ["gone", "林示範"]);
  assert.deepEqual(rowsOf(older.vault, "SELECT 1 FROM private_values WHERE member_id = 'partner'"), []);
  assert.deepEqual(await signUp(older.ctx(), line, "TW", null), { member: "partner", isNew: true });
});

test("資料庫倒回他刪除以前：從先存好的那一份放回來，是他回來以後的樣子，以前的資料沒有留下", async () => {
  const w = await world();
  const me = await leave(w);
  const [T, was] = [w.clock.now.toISOString(), snapshot(w)];
  w.clock.tick(60);
  await me.bye();
  const { s } = await back(w, { ...LINE, name: "回來的林示範" });
  w.clock.tick(60);
  w.vault.raw.prepare("INSERT INTO backups (id, at) VALUES ('before-now', ?)").run(w.clock.now.toISOString());
  await minutes(w, 2);
  rewind(was);
  assert.equal(p(w).display, "林示範");
  await restore(w, { since: T }, "before-now");
  assert.deepEqual([p(w).state, p(w).display, p(w).legal_name, p(w).identity], ["ok", "回來的林示範", null, null]);
  assert.deepEqual(rowsOf(w.vault, "SELECT 1 FROM private_values WHERE member_id = 'partner'"), []);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, s.token)).data.ok, true);
  assert.equal((await w.call<{ ok: boolean }>("session/check", {}, me.token)).data.ok, false);
});

test("滿三個星期整理舊備份：回來以前的那幾份拿掉他的個資（名字留著），回來以後的不動", async () => {
  const w = await world();
  const me = await leave(w);
  await step(w);
  await me.bye();
  const { s } = await back(w, { ...LINE, name: "回來的林示範" });
  assert.equal((await w.call("me/save", { fields: { phone: "0987654321" } }, s.token)).status, 200);
  for (let day = 0; day < 23; day++) {
    w.clock.tick(86_400);
    await minutes(w, 2);
  }
  await minutes(w, 40, short(40));
  const texts: string[] = [];
  for (const o of (await w.env.FILES!.list({ prefix: "backup/", limit: 1000 })).objects.filter((x) => x.key.endsWith(".gz"))) texts.push(`${o.key} ${JSON.stringify((await unpack(await (await w.env.FILES!.get(o.key))!.arrayBuffer())).rows)}`);
  assert.deepEqual(texts.filter((x) => x.includes("0912345678") || x.includes("以前的座右銘")).map((x) => x.slice(0, 80)), []);
  assert.ok(texts.some((x) => x.includes("0987654321")), "回來以後的照常備份");
  assert.equal(p(w).display, "回來的林示範");
  assert.equal(rowsOf(w.vault, "SELECT 1 FROM deletions WHERE scrubbed_at IS NULL").length, 0);
});
