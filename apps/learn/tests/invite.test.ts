/** 邀請連結的點擊統計、會員用過哪些裝置。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanInvitePath, type InviteStats } from "../../../packages/shared/src/invite.ts";
import type { MemberDevice } from "../../../packages/shared/src/device.ts";
import { inviteCard } from "../src/domains/members/invite.ts";
import type { Ctx } from "../src/kernel/ctx.ts";
import { world } from "./world.ts";

const IPHONE = { ua: "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.1 Mobile/15E148 Safari/604.1", w: 393, h: 852, dpr: 3, viewport: "393x659", touch: true, lang: "zh-TW" };

test("邀請點擊：哪一頁、點的人是哪一種身分；自己點自己、分不出是誰、機器人的不算", async () => {
  const people = [{ id: "g1", name: "新朋友", avatar: null, at: "2026-12-20T00:00:00.000Z", done: null }];
  let busy = false;
  const w = await world({ id: { "me/invitees": () => { if (busy) throw new Error("忙線中"); return { list: people, total: 1, done: 0 }; } } });
  const code = w.cards.find((c) => c.id === "partner")!.code!;
  const click = (who: string, path: string, ref = code, headers = {}) => w.as(who).post("/invite/click", { ref, path, title: "示範課程" }, headers);
  await click("guest", `/course/1?r=${code}&t=9&tab=info#top`);
  await click("consumer", "/course/1?tab=info");
  await click("guest", "/");
  await click("partner", "/");
  await click("guest", "/", "TW9999999999");
  await click("guest", "/", "不是代碼");
  await click("guest", "/", code, { "user-agent": "Googlebot/2.1" });
  const r = (await w.as("partner").get<InviteStats>("/invite/mine")).body;
  assert.deepEqual([r.clicks, r.clicks30, r.people?.total], [3, 3, 1]);
  assert.deepEqual(r.links.map((x) => [x.path, x.title, x.clicks, x.kinds]), [["/course/1?tab=info", "示範課程", 2, { guest: 1, consumer: 1 }], ["/", "示範課程", 1, { guest: 1 }]]);
  assert.equal(r.recent.length, 3);
  busy = true;
  assert.equal((await w.as("partner").get<InviteStats>("/invite/mine")).body.people, null, "會員中心沒回答：點擊照樣看得到，人數不可以寫 0");
  assert.equal((await w.as("guest").get("/invite/mine")).status, 401);
});
test("邀請頁：寫明是誰邀請的；邀請卡的編號也打得開；分享到 LINE 的預覽卡也寫；沒填本名的不寫名字", async () => {
  const w = await world({
    id: {
      "card/invite": (b) => {
        const { code, card } = b as { code?: string; card?: string };
        return { by: { name: code === "TW900" ? "（未填本名）" : card ? "卡片範例" : "林示範", avatar: null, code: null }, name: card ? "新朋友" : null, ended: false };
      },
    },
  });
  const from = async (x: string) => (await w.as("guest").get<{ by: { name: string }; name: string | null }>(`/invite/from/${x}`)).body;
  assert.deepEqual([(await from("TW1000007-1")).by.name, (await from("abc123DEF4")).name], ["林示範", "新朋友"]);
  const title = async (...parts: string[]) => (await inviteCard({ id: w.id } as Ctx, { path: `/${parts.join("/")}`, parts, q: new URLSearchParams(), at: null }))?.name;
  assert.deepEqual([await title("join", "TW1000007-1"), await title("join", "TW900"), await title("course", "1")], ["林示範 邀請你加入", "邀請你加入", undefined]);
});
test("邀請連結的路徑：只留本站的，邀請碼、時間、版本這些參數拿掉", () => {
  assert.equal(cleanInvitePath("https://evil.test/x"), "");
  for (const bad of ["//evil.test/x", "/\\evil.test/x", "/\t/evil.test/x"]) assert.equal(cleanInvitePath(bad), "", bad);
  assert.equal(cleanInvitePath("/013/5?r=TW1&v=2&focus=c1#x"), "/013/5?focus=c1");
});
test("會員裝置：看得懂的型號；同一種一小時記一次、最多 8 種；只有超級管理員看得到，用別人的身分看時不記", async () => {
  const w = await world();
  const me = w.as("partner");
  const seen = async () => (await w.as("super").get<{ list: MemberDevice[] }>("/members/partner/devices")).body.list;
  await me.post("/members/device", IPHONE);
  await w.drain();
  const [d] = await seen();
  assert.deepEqual([d!.model, d!.os, d!.browser], ["iPhone 14 Pro／15／15 Pro／16", "iOS 26.1", "Safari 26.1"]);
  w.env.DB.raw.exec("UPDATE member_devices SET first_at = '2026-12-01T00:00:00.000Z', last_at = '2026-12-01T00:00:00.000Z'");
  await me.post("/members/device", { ...IPHONE, ua: IPHONE.ua.replace("26.1", "26.2") });
  await w.drain();
  const [again, ...others] = await seen();
  assert.deepEqual([again!.browser, again!.firstAt, others.length], ["Safari 26.2", "2026-12-01T00:00:00.000Z", 0], "更新版本不算新裝置");
  for (let i = 0; i < 10; i++) await me.post("/members/device", { ...IPHONE, w: 400 + i });
  await w.drain();
  assert.equal((await seen()).length, 8);
  assert.equal((await me.get("/members/partner/devices")).status, 403);
  assert.deepEqual((await me.post("/members/device", { ua: 5 })).body, { ok: true });
});
test("畫面用 GET 拿會員中心的資料：只收列在清單上的；內容放在 ?b=；會改資料的一律只收 POST", async () => {
  const asked: unknown[] = [];
  const w = await world({ id: { "me/profile": () => ({ profile: { id: "partner" } }), "people/suggest": (b) => (asked.push(b), { list: [] }), "me/save": () => assert.fail("不可以用 GET 改資料") } });
  const me = w.as("partner");
  assert.deepEqual((await me.get("/id/me/profile")).body, { profile: { id: "partner" } });
  await me.get(`/id/people/suggest?b=${encodeURIComponent(JSON.stringify({ text: "林", limit: 5 }))}`);
  await me.get("/id/people/suggest?b=[壞掉的");
  assert.deepEqual(asked, [{ text: "林", limit: 5 }, {}]);
  for (const path of ["me/save", "me/delete", "me/undo", "people/private", "keys/start"]) assert.equal((await me.get(`/id/${path}`)).status, 404, path);
});
test("掃通行證：給名片對照片用，沒有電話生日；夫妻共用的編號兩位都給；別的網站的條碼、查不到、沒登入都說清楚", async () => {
  const w = await world();
  const see = (code: string, who = "consumer") => w.as(who).get<{ list: { id: string; name: string }[]; error?: { code: string } }>(`/members/scan?code=${encodeURIComponent(code)}`);
  const code = w.cards.find((c) => c.id === "partner")!.code!;
  const one = (await see(`https://learn.hglobal1985.com/${code}`)).body;
  assert.deepEqual(one.list.map((x) => x.id), ["partner"]);
  assert.ok(!/phone|birthday|email/.test(JSON.stringify(one)));
  assert.equal((await see("https://bad.example/TW1234567")).status, 400);
  assert.equal((await see("TW9999999999")).status, 404);
  assert.equal((await see(code, "guest")).status, 401);
});
