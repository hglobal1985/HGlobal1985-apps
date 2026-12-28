/** Am-Card條碼：存的是裁下來的原圖，一個字都不能變；只有自己看得到，拿掉可以復原（杜杜龍 2026-12-28）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { world } from "./world.ts";

const AT = "/members/am-card";
const PNG = "data:image/png;base64,iVBORw0KGgo";

test("存、換、拿掉、復原：拿回來的圖一模一樣；只有本人看得到；沒登入不能用", async () => {
  const w = await world();
  const me = w.as("partner");
  assert.deepEqual((await me.get(AT)).body, { img: null });
  assert.equal((await me.put(AT, { img: `${PNG}AAAA` })).status, 200);
  assert.equal((await me.get(AT)).body.img, `${PNG}AAAA`);
  assert.equal((await w.as("partner2").get(AT)).body.img, null);
  assert.ok([401, 403].includes((await w.as("guest").get(AT)).status));
  await me.put(AT, { img: `${PNG}BBBB` });
  const { undo } = (await me.del(AT)).body;
  assert.equal((await me.get(AT)).body.img, null);
  assert.equal((await me.post(`/undo/${undo.id}`)).status, 200);
  assert.equal((await me.get(AT)).body.img, `${PNG}BBBB`);
});
test("不是圖的、太大的不收；第一版只存了字的，當成還沒上傳", async () => {
  const w = await world();
  for (const img of ["", "x", 5, "https://example.com/a.png", "data:image/svg+xml;base64,AAAA", `${PNG}<`, PNG + "A".repeat(350_000)]) assert.equal((await w.as("partner").put(AT, { img })).status, 400, String(img).slice(0, 40));
  w.env.DB.raw.exec("INSERT INTO am_cards (member_id, text, at) VALUES ('partner', 'X', '2026-12-28')");
  assert.deepEqual((await w.as("partner").get(AT)).body, { img: null });
});
