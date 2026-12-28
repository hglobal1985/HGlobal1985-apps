/** 通行證上的 Am-Card：自己上傳的條碼只有自己看得到，掃得出是誰，拿掉可以復原（杜杜龍 2026-12-28）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { world } from "./world.ts";

const AT = "/members/am-card";
const CODE = "AMCARD:示範:0001";

test("存、換、拿掉、復原；只有本人看得到；訪客沒登入不能用", async () => {
  const w = await world();
  const me = w.as("partner");
  assert.deepEqual((await me.get(AT)).body, { text: null });
  assert.equal((await me.put(AT, { text: CODE })).body.text, CODE);
  assert.equal((await me.get(AT)).body.text, CODE);
  assert.equal((await w.as("partner2").get(AT)).body.text, null);
  assert.ok([401, 403].includes((await w.as("guest").get(AT)).status));
  await me.put(AT, { text: "AMCARD:示範:0002" });
  const { undo } = (await me.del(AT)).body;
  assert.equal((await me.get(AT)).body.text, null);
  assert.equal((await me.post(`/undo/${undo.id}`)).status, 200);
  assert.equal((await me.get(AT)).body.text, "AMCARD:示範:0002");
});
test("不是 Am-Card 的不收：空的、太長、自己網站的條碼、下載 App 的條碼", async () => {
  const w = await world();
  for (const text of ["", " ", "x".repeat(1201), "https://learn.hglobal1985.com/TW1000007", "https://play.google.com/store/apps/details?id=tw.com.amway.mcard2", 5]) assert.equal((await w.as("partner").put(AT, { text })).status, 400, String(text).slice(0, 40));
});
test("掃別人的 Am-Card：上傳過的認得出是誰；沒上傳過的說清楚", async () => {
  const w = await world();
  const scan = (code: string) => w.as("super").get(`/members/scan?code=${encodeURIComponent(code)}`);
  assert.equal((await scan(CODE)).status, 400);
  await w.as("partner").put(AT, { text: CODE });
  assert.deepEqual((await scan(CODE)).body.list.map((x: { id: string }) => x.id), ["partner"]);
  await w.as("partner2").put(AT, { text: CODE });
  assert.deepEqual((await scan(CODE)).body.list.map((x: { id: string }) => x.id).sort(), ["partner", "partner2"]);
});
