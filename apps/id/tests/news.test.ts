/** App 要跟上會員中心的三樣東西：有新事件的記號、全部還沒處理的事、我邀請進來的人。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { internalFetch } from "../src/internal.ts";
import { as, bigScans, U, type World, world } from "./world.ts";
import { U1 } from "../dev/seed.ts";

const news = async (w: World, token: string, path: string, body: object): Promise<string | null> =>
  (await internalFetch(new Request(`https://id/${path}`, { method: "POST", headers: { "x-hg-app": "learn", "content-type": "application/json", authorization: `Bearer ${token}` }, body: JSON.stringify(body) }), w.env, w.exec, w.deps)).headers.get("x-hg-news");

test("改了資料、審核過，回應會帶「有新的事」的記號；只是看看就沒有", async () => {
  const w = await world();
  const [me, boss] = [await as(w, "newbie"), await as(w, "super")];
  assert.equal(await news(w, me.token, "me/profile", {}), null);
  assert.equal(await news(w, me.token, "me/save", { fields: { motto: "努力" } }), "1");
  const [ask] = (await boss.ok<{ list: { id: string }[] }>("review/list")).list;
  assert.equal(await news(w, boss.token, "review/decide", { ids: [ask!.id], ok: true }), "1");
});

test("全部還沒處理的事：同一個人的中心和獎銜算一件；那個中心有人審就找他，沒有就找總部；接回帳號找超級管理員", async () => {
  const w = await world();
  await (await as(w, "waiting")).ok("me/save", { fields: { rank: "Platinum" } });
  w.vault.raw.prepare("INSERT INTO claims (id, provider, subject, name, note, state, at) VALUES (?, 'line', 'line-x', '某某', '以前用 LINE', 'waiting', '2026-12-24T00:00:00.000Z')").run(U(1));
  const { data } = await w.call<{ list: { kind: string; id: string; to: string[] }[] }>("today/waiting");
  assert.deepEqual(data.list.map((x) => [x.kind, x.id, x.to]), [["review", "waiting", ["president"]], ["claim", U(1), ["super"]]]);
  w.roster.raw.prepare("DELETE FROM roles WHERE member_id = 'president'").run();
  const again = (await w.call<{ list: { to: string[] }[] }>("today/waiting")).data.list[0]!;
  assert.deepEqual(again.to.sort(), ["secretary", "super"], `${U1} 沒有審核員和會長`);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("我邀請進來的人：什麼時候來的、填好了沒有", async () => {
  const w = await world();
  const me = await as(w, "partner");
  assert.deepEqual(await me.ok("me/invitees"), { list: [], total: 0 });
  await (await as(w, "fresh")).ok("me/invited", { code: "TW1000007-1" });
  const got = await me.ok<{ list: { id: string; done: string | null }[]; total: number }>("me/invitees");
  assert.deepEqual([got.total, got.list[0]!.id, got.list[0]!.done], [1, "fresh", null]);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});
