/** 對外窗口（別的雲端帳號的 App）：用 packages/member-kit 的 outside() 真的接一次；鑰匙、停用、上限、沒登記的欄位都要擋得住。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { idClient, IdError, outside, rosterCache, rosterClient, RosterDown } from "../../../packages/member-kit/src/index.ts";
import { forgetApps } from "../src/apps.ts";
import { publicFetch } from "../src/app.ts";
import { forget } from "../src/roster/handler.ts";
import { as, rowsOf, world, type World } from "./world.ts";

const APP = { id: "farapp", name: "外面的 App", kind: "outside", url: "https://far.example", callback: "https://far.example/callback", fields: ["display_name", "education_center"] };
/** 登記一款外面的 App、發一把鑰匙，照說明書接起來。 */
async function far(w: World, fields = APP.fields, dayLimit = 100, id = APP.id) {
  const boss = await as(w, "super");
  await boss.ok("apps/save", { ...APP, id, fields, dayLimit, create: true });
  w.vault.raw.prepare("UPDATE logins SET stepup_at = ? WHERE member_id = 'super'").run(w.clock.now.toISOString());
  const { key } = await boss.ok<{ key: string }>("apps/key", { id });
  renew(w); // 新登記的 App 半分鐘內會生效，測試不等
  const go = (async (input: string, init?: RequestInit) => publicFetch(new Request(input, init), w.env, w.exec, w.deps)) as typeof fetch;
  const hg = outside({ url: "https://id.example/", key, fetch: go });
  return { boss, key, go, hg, id: idClient(hg, { app: id }), roster: () => rosterClient(hg, { app: id, cache: rosterCache() }), used: (m: string) => w.roster.raw.prepare("INSERT OR IGNORE INTO app_members (member_id, app, first_at, last_at) VALUES (?, ?, '2026-12-01', '2026-12-01')").run(m, id) };
}
const renew = (w: World) => (forgetApps(w.roster), forget(w.roster));
const refused = (status: number, code: string) => (e: unknown) => e instanceof IdError && e.status === status && e.code === code;

test("用說明書上的寫法接：名片只有登記過的欄位、只有用過這款 App 的人", async () => {
  const w = await world();
  const x = await far(w);
  x.used("partner");
  const got = await x.roster().cards(["partner", "reviewer"]);
  assert.deepEqual([...got.keys()], ["partner"], "沒用過這款 App 的人查不到");
  const card = got.get("partner")!;
  assert.deepEqual([card.name, card.center?.name], ["林示範", "示範一中心"]);
  assert.deepEqual([card.rank, card.rankName, card.rankLevel, card.badge, card.avatar, card.code, card.spouse, card.since, card.system, card.roles, card.titles], [null, null, 0, null, null, null, null, null, null, [], []]);
  const me = (await x.roster().viewer("partner"))!;
  assert.deepEqual([me.card.name, me.card.rank, me.badgeSet], ["林示範", null, null]);
  assert.equal(await x.roster().viewer("reviewer"), null);
  assert.ok((await x.roster().units()).length > 0);
  assert.deepEqual(rowsOf(w.vault, "SELECT app, n FROM service_uses"), [{ app: "farapp", n: 2 }], "查一位算一位；單位清單不算");
});
test("名片上沒有的欄位：登記過才給；電話、生日、信箱登記了也不給", async () => {
  const w = await world();
  const x = await far(w, ["display_name", "motto"]);
  x.used("partner");
  assert.deepEqual(await x.id.call("fields", {}).catch((e: IdError) => e.status), 404, "只在名冊那一邊");
  const ask = async (fields: string[]) => (await x.hg.fetch("https://roster/fields", { method: "POST", body: JSON.stringify({ ids: ["partner"], fields }) })).json() as Promise<{ members?: { member_id: string; fields: object }[]; error?: { code: string; message: string } }>;
  assert.deepEqual(Object.keys((await ask(["display_name", "motto"])).members![0]!.fields), ["display_name", "motto"]);
  assert.equal((await ask(["rank"])).error!.code, "field_not_allowed");
  w.roster.raw.prepare("UPDATE apps SET fields_json = '[\"phone\",\"display_name\"]' WHERE id = 'farapp'").run();
  renew(w);
  const no = (await ask(["phone"])).error!;
  assert.equal(no.code, "field_not_allowed");
  assert.match(no.message, /後台/);
});
test("登入：鑰匙認出來是哪一款；回答裡的名片也只留登記過的；請求自己說是別款沒有用", async () => {
  const w = await world();
  const x = await far(w);
  const { token } = await as(w, "partner", "farapp");
  const r = await idClient(x.hg, { app: "learn" }).call<{ ok: boolean; answer: { card: { name: string; rank: string | null } } }>("session/check", {}, token);
  assert.deepEqual([r.ok, r.answer.card.name, r.answer.card.rank], [true, "林示範", null]);
  assert.equal((await x.roster().viewer("partner"))!.card.name, "林示範", "剛登入、「用過」還沒記好，也不可以當成登出");
  await assert.rejects(x.id.call("people/list", {}, token), refused(404, "not_found"));
  await assert.rejects(x.id.call("me/save", {}, token), refused(404, "not_found"));
});
test("鑰匙：沒帶、亂打、舊接法的、停掉的都不行；而且不可以是 401（會被當成登出）", async () => {
  const w = await world();
  const x = await far(w);
  const call = (key: string) => idClient(outside({ url: "https://id.example", key, fetch: x.go }), { app: "farapp" }).call("session/check", {});
  await assert.rejects(call(""), refused(403, "bad_key"));
  await assert.rejects(call(`hgo_${"x".repeat(43)}`), refused(403, "bad_key"));
  const { key: old } = await x.boss.ok<{ key: string }>("apps/key", { id: "homework" });
  await assert.rejects(call(old), refused(403, "bad_key"));
  await x.boss.ok("apps/stop", { key: rowsOf<{ id: string }>(w.vault, "SELECT id FROM service_keys WHERE app = 'farapp'")[0]!.id });
  await assert.rejects(call(x.key), refused(403, "bad_key"));
});
test("兩款外面的 App：各用各的鑰匙，看不到別款的會員和欄位", async () => {
  const w = await world();
  const a = await far(w);
  const b = await far(w, ["rank"], 100, "farother");
  a.used("partner");
  assert.equal((await b.roster().cards(["partner"])).size, 0);
  b.used("partner");
  const card = (await b.roster().cards(["partner"])).get("partner")!;
  assert.deepEqual([card.name, card.rankName], ["", "白金"]);
});
test("停用、暫停：馬上查不到，說得出原因", async () => {
  const w = await world();
  const x = await far(w);
  x.used("partner");
  await x.boss.ok("apps/state", { id: "farapp", state: "paused", why: "正在搬家" });
  await assert.rejects(x.id.call("session/check", {}), (e: unknown) => e instanceof IdError && e.status === 403 && /正在搬家/.test(e.message));
  await x.boss.ok("apps/state", { id: "farapp", state: "off" });
  await assert.rejects(x.id.call("session/check", {}), refused(403, "app_off"));
  await assert.rejects(x.roster().viewer("partner"), RosterDown, "查不到＝暫時不知道，不可以變成登出");
});
test("一天的上限：到了回 429；登入不受影響；隔天恢復", async () => {
  const w = await world();
  const x = await far(w, ["display_name"], 2);
  for (const m of ["partner", "reviewer", "consumer"]) x.used(m);
  const ask = async (fn: string, body: object) => x.hg.fetch(`https://roster/${fn}`, { method: "POST", body: JSON.stringify(body) });
  assert.equal((await ask("cards", { ids: ["partner", "reviewer", "consumer"] })).status, 429, "一次要的比剩下的多");
  assert.equal((await ask("cards", { ids: ["partner", "reviewer"] })).status, 200);
  const no = await ask("viewer", { id: "consumer" });
  assert.equal(no.status, 429);
  assert.match(((await no.json()) as { error: { message: string } }).error.message, /明天/);
  assert.equal((await ask("events", { after: 0 })).status, 200, "登出、刪除的通知照給");
  assert.deepEqual(await x.id.call("session/check", {}), { ok: false });
  w.clock.tick(86_400);
  renew(w);
  assert.equal((await ask("viewer", { id: "consumer" })).status, 200);
});
