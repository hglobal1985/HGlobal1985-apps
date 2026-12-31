/** 開關和數字：功能開關三種狀態、App 裡不寫金額、數字存進去真的有用、只記有改的、可以復原。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanFlags, flagOn, saySwitches, type SwitchDoc, type SwitchVer, type Viewer } from "../src/shared.ts";
import { SHELL } from "./cards.ts";
import { world } from "./world.ts";

type Page = { value: SwitchDoc; ver: SwitchVer; undo: { id: string } | null };
const who = (role: string) => ({ roles: [{ role }] }) as unknown as Viewer;

test("功能開關：關著、只有我、全部的人；亂填的照預設", () => {
  const set = { ...cleanFlags(null), noPrice: "me" as const };
  assert.equal(flagOn(set, "noPrice", who("super_admin")), true);
  assert.equal(flagOn(set, "noPrice", who("secretary")), false);
  assert.equal(flagOn(set, "noPrice", null), false);
  assert.equal(flagOn({ ...set, noPrice: "off" }, "noPrice", who("super_admin")), false);
  assert.equal(flagOn({ ...set, noPrice: "all" }, "noPrice", null), true);
  assert.deepEqual(cleanFlags({ noPrice: "x", nothing: "all" }), cleanFlags(null));
});

test("改數字和開關：馬上生效、只記有改的、說得出改了什麼、復原回到原本", async () => {
  const w = await world();
  const me = w.as("super");
  const page = (await me.get<Page>("/admin/switches")).body;
  const next: SwitchDoc = { ...page.value, learn: { ...page.value.learn, donePct: 80 }, flags: { ...page.value.flags, say: "off" } };
  assert.equal(saySwitches(page.value, next), "短影音比例：說一句話就能改：關著、看到幾成，算看完：95% → 80%");
  const r = await me.put<Page>("/admin/switches", { change: next, ver: page.ver });
  assert.equal(r.status, 200);
  assert.equal(r.body.ver.learn, page.ver.learn + 1);
  assert.equal(r.body.ver.downloads, page.ver.downloads, "沒改到的那一項不動");
  const log = (await me.get<{ items: { text: string }[] }>("/admin/settings/switches/log")).body.items;
  assert.match(log[0]!.text, /看到幾成，算看完：95% → 80%/);
  assert.equal((await me.post("/admin/audience/say", { text: "公益多一點", who: "consumer" })).status, 404, "關掉以後就不能用");
  // 拿舊的版本再存：有人先改過了。
  assert.equal((await me.put("/admin/switches", { change: { learn: { donePct: 70 } }, ver: page.ver })).status, 409);
  assert.equal((await me.put("/admin/switches", { change: { learn: { startPct: 50, donePct: 50 } }, ver: r.body.ver })).status, 400);
  await me.post(`/undo/${r.body.undo!.id}`);
  assert.deepEqual((await me.get<Page>("/admin/switches")).body.value, page.value);
  // 什麼都沒改：不留紀錄。
  assert.equal((await me.put<Page>("/admin/switches", { change: page.value, ver: {} })).body.undo, null);
  assert.equal((await w.as("secretary").get("/admin/switches")).status, 403);
});

test("手機 App 裡不寫金額：預設不寫；開給自己時只有超級管理員不寫；網站一直都有", async () => {
  const w = await world();
  const id = w.one<{ id: string }>("SELECT id FROM courses WHERE status = 'published' AND kind = 'course' AND price_twd > 0 LIMIT 1").id;
  const app = { headers: { "x-client-platform": "ios" } };
  const price = async (as: string, native: boolean) => {
    const res = await w.as(as).raw(`/api/v3/courses/${id}`, native ? app : {});
    return ((await res.json()) as { card: { price: number | null } }).card.price;
  };
  assert.ok((await price("super", false))! > 0);
  assert.equal(await price("super", true), null);
  const me = w.as("super");
  await me.put("/admin/switches", { change: { flags: { noPrice: "me" } } });
  assert.equal(await price("super", true), null);
  assert.ok((await price("secretary", true))! > 0);
  await me.put("/admin/switches", { change: { flags: { noPrice: "off" } } });
  assert.ok((await price("super", true))! > 0);
});

test("電腦網頁版的字：平常不寫在網頁上，後台改過才寫", async () => {
  const w = await world({ files: { "/shell.json": SHELL } });
  const me = w.as("super");
  const html = async () => (await w.as("guest").raw("/find", { headers: { accept: "text/html" } })).text();
  assert.doesNotMatch(await html(), /data-desk/);
  const { ver } = (await me.get<{ ver: SwitchVer }>("/admin/switches")).body;
  assert.equal((await me.put("/admin/switches", { change: { screen: { desk: 145 } }, ver })).status, 200);
  w.env.MEMORY!.versionsAt = 0;
  assert.match(await html(), /<html[^>]* data-desk="145"/);
});
