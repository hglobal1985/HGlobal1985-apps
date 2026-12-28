/** Am-Card條碼：存的是裁下來的原圖，一個字都不能變；只有自己（和另一半）看得到，拿掉可以復原（杜杜龍 2026-12-28）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { world } from "./world.ts";

const AT = "/members/am-card";
const PNG = "data:image/png;base64,iVBORw0KGgo";

test("存、換、拿掉、復原：拿回來的圖一模一樣；只有本人看得到；沒登入不能用", async () => {
  const w = await world();
  const me = w.as("partner");
  assert.deepEqual((await me.get(AT)).body, { img: null, bound: false });
  assert.equal((await me.put(AT, { img: `${PNG}AAAA` })).status, 200);
  assert.equal((await me.get(AT)).body.img, `${PNG}AAAA`);
  assert.equal((await w.as("newbie").get(AT)).body.img, null);
  assert.ok([401, 403].includes((await w.as("guest").get(AT)).status));
  await me.put(AT, { img: `${PNG}BBBB` });
  const { undo } = (await me.del(AT)).body;
  assert.equal((await me.get(AT)).body.img, null);
  assert.equal((await me.post(`/undo/${undo.id}`)).status, 200);
  assert.equal((await me.get(AT)).body.img, `${PNG}BBBB`);
});
test("不是圖的、太大的不收；只有字、沒有圖的，當成還沒上傳", async () => {
  const w = await world();
  for (const img of ["", "x", 5, "https://example.com/a.png", "data:image/svg+xml;base64,AAAA", `${PNG}<`, PNG + "A".repeat(350_000)]) assert.equal((await w.as("partner").put(AT, { img })).status, 400, String(img).slice(0, 40));
  w.env.DB.raw.exec("INSERT INTO am_cards (member_id, text, at) VALUES ('partner', 'X', '2026-12-28')");
  assert.deepEqual((await w.as("partner").get(AT)).body, { img: null, bound: false });
});
test("掃得出是哪一位：掃碼加好友、掃描條碼都認；一張只認一位；拿別人的編號當條碼騙不到人", async () => {
  const w = await world();
  for (const x of w.cards) x.spouse = null;
  const TEXT = "AMWAY-DEMO|0001";
  const got = await w.as("partner").put(AT, { img: `${PNG}AAAA`, text: TEXT });
  assert.equal(got.body.bound, true);
  const met = (await w.as("newbie").post("/chat/meet", { code: TEXT })).body;
  assert.deepEqual([met.peer.id, met.both], ["partner", true], "掃他上傳的那一張：互加好友、互相訂閱");
  assert.deepEqual((await w.as("newbie").get(`/members/scan?code=${encodeURIComponent(TEXT)}`)).body.list.map((x: { id: string }) => x.id), ["partner"]);
  // 別人又上傳同一張：圖放得上去，但掃了還是原來那一位
  const other = await w.as("consumer").put(AT, { img: `${PNG}BBBB`, text: TEXT });
  assert.deepEqual([other.status, other.body.bound], [200, false]);
  assert.equal((await w.as("newbie").post("/chat/meet", { code: TEXT })).body.peer.id, "partner");
  // 寫別人的會員編號、行動大學自己的條碼
  const code = w.cards.find((x) => x.id === "president")!.code!;
  await w.as("consumer").put(AT, { img: `${PNG}BBBB`, text: code });
  assert.equal((await w.as("newbie").post("/chat/meet", { code })).body.peer.id, "president");
  assert.equal((await w.as("consumer").put(AT, { img: `${PNG}BBBB`, text: `https://learn.hglobal1985.com/${code}` })).body.bound, false);
  // 拿掉就認不出來了
  await w.as("partner").del(AT);
  assert.equal((await w.as("newbie").post("/chat/meet", { code: TEXT })).status, 400);
});
test("以前只存了圖的：把字補上，圖不動；已經有字的不會被蓋掉", async () => {
  const w = await world();
  const me = w.as("partner");
  assert.equal((await me.put(`${AT}/text`, { text: "X1" })).body.bound, false, "沒有圖，補不了");
  await me.put(AT, { img: `${PNG}AAAA` });
  assert.deepEqual((await me.put(`${AT}/text`, { text: "X1" })).body, { img: `${PNG}AAAA`, bound: true });
  await me.put(`${AT}/text`, { text: "X2" });
  assert.equal((await w.as("newbie").post("/chat/meet", { code: "X2" })).status, 400);
});
test("夫妻是同一張：一位上傳，另一半直接用；掃到請他選是哪一位；另一半自己傳別張就分開", async () => {
  const w = await world();
  const [a, b] = ["partner", "partner2"].map((id) => w.cards.find((x) => x.id === id)!);
  [a!.spouse, b!.spouse] = [b!.id, a!.id];
  const TEXT = "AMWAY-DEMO|0002";
  await w.as("partner").put(AT, { img: `${PNG}AAAA`, text: TEXT });
  assert.deepEqual((await w.as("partner2").get(AT)).body, { img: `${PNG}AAAA`, bound: true, shared: true });
  const two = await w.as("newbie").post("/chat/meet", { code: TEXT });
  assert.deepEqual([two.status, two.body.error.code, two.body.error.list.map((x: { id: string }) => x.id).sort()], [409, "couple", ["partner", "partner2"]]);
  assert.deepEqual(((x) => [x.peer.id, x.both])((await w.as("newbie").post("/chat/meet", { code: TEXT, pick: "partner2" })).body), ["partner2", true]);
  assert.equal((await w.as("newbie").post("/chat/meet", { code: TEXT, pick: "president" })).status, 409, "只能從這兩位裡面選");
  assert.equal((await w.as("partner2").put(AT, { img: `${PNG}CCCC`, text: TEXT })).body.bound, true, "兩位都上傳同一張也可以");
  await w.as("partner2").put(AT, { img: `${PNG}CCCC`, text: "AMWAY-DEMO|0003" });
  assert.equal((await w.as("consumer").post("/chat/meet", { code: TEXT })).body.peer.id, "partner");
});
