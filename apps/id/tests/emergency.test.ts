/** 緊急頁：只有超級管理員、確認過本人才能用；別的網頁送來的不算；三件事真的做得到。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Browser, LINE, locationOf, rowsOf, world, type World } from "./world.ts";

async function come(w: World, member: string, confirmed: boolean): Promise<Browser> {
  w.logins([{ member, provider: "line" }]);
  const b = w.browser();
  await b.signIn("line", { ...LINE, sub: `line-${member}` });
  if (confirmed) w.vault.raw.prepare("UPDATE logins SET stepup_at = ? WHERE member_id = ?").run(w.clock.now.toISOString(), member);
  return b;
}
const states = (w: World, id: string) => rowsOf<{ state: string }>(w.roster, "SELECT state FROM persons WHERE id = ?", id)[0]!.state;

test("沒登入先登入、不是超級管理員不行、沒確認過本人先確認", async () => {
  const w = await world();
  assert.equal(locationOf(await w.browser().go("/emergency")).pathname, "/login");
  assert.equal((await (await come(w, "secretary", true)).go("/emergency")).status, 403);
  const b = await come(w, "super", false);
  assert.equal(locationOf(await b.go("/emergency")).pathname, "/keys");
  assert.equal(locationOf(await b.post("/emergency", { do: "off|partner" })).pathname, "/keys", "沒確認過的不會做");
  assert.equal(states(w, "partner"), "ok");
  w.vault.raw.prepare("UPDATE logins SET stepup_at = ? WHERE member_id = 'super'").run(w.clock.now.toISOString());
  assert.equal((await b.go("/emergency")).status, 200);
  w.clock.tick(11 * 60);
  assert.equal(locationOf(await b.go("/emergency")).pathname, "/keys", "過了十分鐘要再確認");
});
test("找人、停用、恢復、登出、補職務；最後一位超級管理員拿不掉", async () => {
  const w = await world();
  const b = await come(w, "super", true);
  const page = async (q: string) => (await b.go(`/emergency?q=${encodeURIComponent(q)}`)).text();
  assert.match(await page("林示範"), /value="off\|partner"/);
  assert.match(await page("1000007"), /value="off\|partner2"/, "用編號找，夫妻兩位都列");
  assert.match(await page("<script>"), /&lt;script&gt;/);
  assert.match(await page("沒有這個人"), /找不到/);
  const act = async (what: string) => locationOf(await b.post("/emergency", { do: what, q: "林示範" })).searchParams;
  assert.equal((await act("off|partner")).get("done"), "off");
  assert.equal(states(w, "partner"), "off");
  assert.match(await page("林示範"), /恢復帳號/);
  assert.equal((await act("on|partner")).get("done"), "on");
  assert.equal((await act("signout|partner")).get("done"), "signout");
  assert.equal((await act("give:secretary|partner")).get("done"), "give");
  assert.equal(rowsOf(w.roster, "SELECT 1 FROM roles WHERE member_id = 'partner' AND role = 'secretary'").length, 1);
  assert.equal((await act("drop:secretary|partner")).get("done"), "drop");
  assert.match((await act("off|super")).get("err")!, /自己/);
  assert.match((await act("drop:super_admin|super")).get("err")!, /至少/);
  for (const bad of ["give:founder|partner", "delete|partner", "", "off|nobody"]) assert.equal((await act(bad)).get("done"), null, bad);
});
test("別的網頁送來的表單不算", async () => {
  const w = await world();
  const b = await come(w, "super", true);
  await b.go("/emergency", { method: "POST", headers: { origin: "https://evil.example", "content-type": "application/x-www-form-urlencoded" }, body: "do=off%7Cpartner" });
  assert.equal(states(w, "partner"), "ok");
});
