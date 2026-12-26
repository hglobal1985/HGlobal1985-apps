import assert from "node:assert/strict";
import { test } from "node:test";
import type { Viewer } from "../../shared/src/member.ts";
import { bootFor, changedPerson, decide, firstStep, isGuestId, safeBack, startUrl, type Session, orderWays, PROVIDERS, sayOf, WHY } from "../src/session/core.ts";

const me = (id: string, unsure = false) => ({ id, name: "林示範", unsure }) as Viewer;
const no = { oldLogin: false, viewAs: null };

test("伺服器說的 → 四種狀態", () => {
  assert.equal(decide(null, no).state, "unknown");
  assert.equal(decide({ viewer: null }, no).state, "guest");
  assert.equal(decide({ viewer: me("a") }, no).state, "member");
  assert.equal(decide({ viewer: me("a", true) }, no).state, "unsure");
  // 有登入憑證、但會員中心這一刻沒回答是誰：還不知道，不可以當成沒登入。
  assert.equal(decide({ viewer: null, unknown: true }, no).state, "unknown");
});
test("瀏覽器還留著舊版的登入：先當成還不知道，不可以先畫成訪客", () => {
  assert.equal(decide({ viewer: null }, { oldLogin: true, viewAs: null }).state, "unknown");
  assert.equal(decide({ viewer: me("a") }, { oldLogin: true, viewAs: null }).state, "member");
});
test("超級管理員用訪客身分看畫面：一律是訪客", () => {
  const s = decide({ viewer: me("a") }, { oldLogin: false, viewAs: "kind:guest" });
  assert.equal(s.state, "guest");
  assert.equal(s.viewer, null);
});
test("用別人的身分看的時候重新整理：網頁裡管理者自己的身分和資料不可以拿來畫", () => {
  const boot = { viewer: me("a"), data: { "/me": 1 }, sha: "abc" };
  assert.equal(bootFor(boot, null), boot);
  const mine = bootFor(boot, "member:b");
  assert.deepEqual([mine.viewer, mine.data, mine.sha], [null, {}, "abc"]);
  assert.equal(decide(mine, { oldLogin: false, viewAs: "member:b" }).state, "unknown");
  assert.equal(decide(bootFor(boot, "kind:guest"), { oldLogin: false, viewAs: "kind:guest" }).state, "guest");
});
test("手機裡存的頁：先照著畫，背後一定重新問一次我是誰；從舊網站來的人（舊登入還在）也一樣", () => {
  const kept = { kept: true, viewAs: null, oldLogin: false };
  assert.equal(firstStep({ viewer: me("a") }, kept), "ask");
  assert.equal(firstStep({ viewer: me("a") }, { ...kept, oldLogin: true }), "ask");
  assert.equal(firstStep({ viewer: null }, kept), "ask");
  assert.equal(firstStep(null, { ...kept, kept: false }), "ask");
  // 頁上沒有人、舊登入還在：拿它去換，換好自己會問，不用問兩次。
  assert.equal(firstStep({ viewer: null }, { ...kept, oldLogin: true }), "upgrade");
  assert.equal(firstStep(null, { ...kept, oldLogin: true }), "upgrade");
  // 剛剛才跟伺服器拿的頁不用再問；用別人的身分看的一定要問。
  assert.equal(firstStep({ viewer: me("a") }, { ...kept, kept: false, oldLogin: true }), "rest");
  assert.equal(firstStep({ viewer: me("a") }, { kept: false, viewAs: "member:b", oldLogin: true }), "ask");
});
test("會員中心忙不算換人（畫面上的資料要留著）；真的換人才清", () => {
  const s = (state: Session["state"], id?: string, viewAs: string | null = null): Session => ({ state, viewer: id ? me(id) : null, viewAs });
  assert.ok(!changedPerson(s("member", "a"), s("unsure", "a")));
  assert.ok(!changedPerson(s("member", "a"), s("unknown")));
  assert.ok(!changedPerson(s("member", "a"), s("member", "a")));
  assert.ok(!changedPerson(s("unknown"), s("guest")));
  assert.ok(changedPerson(s("unknown"), s("member", "a")));
  assert.ok(changedPerson(s("member", "a"), s("member", "b")));
  assert.ok(changedPerson(s("member", "a"), s("guest")));
  assert.ok(changedPerson(s("member", "a"), s("member", "a", "b")));
});
test("登入後回到哪一頁：只收自己網站的路徑", () => {
  assert.equal(safeBack("/courses/1?a=2"), "/courses/1?a=2");
  for (const bad of [null, "", "https://evil.tw", "//evil.tw", "/\\evil.tw", "/gate", "/auth/done"]) assert.equal(safeBack(bad), "/");
  assert.equal(startUrl("line", "/me?x=1"), "/api/v3/session/start?via=line&back=%2Fme%3Fx%3D1");
});
test("訪客編號的格式沿用舊的", () => {
  assert.ok(isGuestId("0b1f6c4e-1111-4222-8333-444455556666"));
  assert.ok(!isGuestId("abc"));
  assert.ok(!isGuestId(null));
});

test("大門的順序：蘋果的裝置 Apple 第一，其他 LINE 第一，Google 最後", () => {
  assert.deepEqual(orderWays(PROVIDERS, true).map((w) => w.id), ["apple", "line", "google"]);
  assert.deepEqual(orderWays(PROVIDERS, false).map((w) => w.id), ["line", "apple", "google"]);
});
test("從主畫面圖示登入要留在同一個視窗", () => {
  assert.equal(startUrl("line", "/me", true), "/api/v3/session/start?via=line&back=%2Fme&stay=1");
  assert.equal(startUrl("line", "https://evil.example/", false), "/api/v3/session/start?via=line&back=%2F");
});
test("登入回來說的話：每一種結果都有一句，認不得的不說話", () => {
  for (const w of ["failed", "expired", "busy", "off"]) assert.ok(WHY[w]);
  assert.deepEqual([sayOf("linked.line")?.ok, sayOf("link.in_use")?.ok, sayOf("link.failed")?.ok], [true, false, false]);
  assert.match(sayOf("link.other_browser")!.text, /同一個瀏覽器/);
  assert.deepEqual([sayOf(null), sayOf("亂寫"), sayOf("linked.facebook")], [null, null, null]);
});
