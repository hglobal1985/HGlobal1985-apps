/** 我的資料：看、第一次填、改、名字、公開隱藏、頭像、社群連結、邀請、下載。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { rosterCache, rosterClient } from "../../../packages/member-kit/src/index.ts";
import type { ProfileView } from "../src/members/view.ts";
import { rosterFetch } from "../src/roster/handler.ts";
import { SYSTEM, U1, U2 } from "../dev/seed.ts";
import { as, bigScans, noticesOf, rowsOf, world } from "./world.ts";

type Got = { profile: ProfileView; batch: string | null; members: string[] };
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
/** 直接送圖片（不是 JSON）。 */
const sendImage = async (w: Awaited<ReturnType<typeof world>>, path: string, token: string, b: Uint8Array): Promise<{ status: number; data: Got }> => {
  const { internalFetch } = await import("../src/internal.ts");
  const res = await internalFetch(new Request(`https://id/${path}`, { method: "POST", headers: { "x-hg-app": "learn", "content-type": "image/png", authorization: `Bearer ${token}` }, body: b as unknown as BodyInit }), w.env, w.exec, w.deps);
  return { status: res.status, data: (await res.json()) as Got };
};

test("我的資料：每一欄現在的值、給人看的字、夫妻、代碼", async () => {
  const w = await world();
  const { profile: v } = await (await as(w, "partner")).ok<Got>("me/profile");
  assert.equal(v.name, "林示範");
  assert.equal(v.kind, "partner");
  assert.deepEqual([v.code, v.codeShown, v.needsSetup, v.missing], ["TW1000007-1", true, false, []]);
  assert.deepEqual([v.fields.education_center!.text, v.fields.rank!.text, v.fields.education_system!.text], ["示範一中心", "白金", "寰宇"]);
  assert.deepEqual(v.fields.upline_diamond!.value, { id: "super", text: "杜示範" });
  assert.equal(v.couple?.name, "陳示範");
  assert.equal(v.couple?.mode, "shared");
  assert.deepEqual(v.numbers, [{ country: "TW", number: "1000007" }]);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("第一次填：沒填齊說清楚還缺哪幾欄；填齊了送審，審核的人各收到一則", async () => {
  const w = await world();
  const fresh = await as(w, "fresh");
  const before = await fresh.ok<Got>("me/profile");
  assert.deepEqual([before.profile.needsSetup, before.profile.missing, before.profile.name, before.profile.noName], [true, ["identity", "legal_name"], "剛來範例", true]);
  const e = await fresh.no("me/setup", { identity: "business", fields: { legal_name: "王範例" } }, "missing");
  assert.deepEqual(e.details, { fields: ["education_system", "education_center", "rank", "upline_platinum", "upline_diamond"] });
  assert.equal(rowsOf<{ n: string | null }>(w.roster, "SELECT legal_name AS n FROM persons WHERE id = 'fresh'")[0]!.n, null, "沒填齊就整份不存");
  const r = await fresh.ok<Got>("me/setup", {
    identity: "business", notice: "2026-12-25",
    fields: { legal_name: "王範例", education_system: { id: SYSTEM }, education_center: { id: U1 }, rank: "Percent_9", upline_platinum: { id: "partner" }, upline_diamond: { text: "從來沒註冊的人" } },
  });
  const v = r.profile;
  assert.deepEqual([v.name, v.needsSetup, v.missing, v.kind, [...v.waiting].sort()], ["王範例", false, [], "outsider", ["center", "rank"]]);
  assert.equal(v.fields.education_center!.waiting?.text, "示範一中心");
  assert.equal(v.fields.rank!.waiting?.text, "9%");
  assert.equal(v.fields.after_meeting_group!.text, "林示範", "會後會小組先跟著上手白金");
  // 審核：示範一中心有會長，只通知會長；中心和獎銜各一則、同一個 group
  assert.deepEqual(noticesOf(w, "president"), [["review.ask", "王範例等你審核"], ["review.ask", "王範例等你審核"]]);
  assert.deepEqual(noticesOf(w, "super"), []);
  assert.deepEqual(rowsOf(w.roster, "SELECT text, state, suggest_id FROM name_links"), [{ text: "從來沒註冊的人", state: "waiting", suggest_id: null }]);
  assert.deepEqual(rowsOf(w.roster, "SELECT notice_ver, setup_at IS NOT NULL AS done FROM persons WHERE id = 'fresh'"), [{ notice_ver: "2026-12-25", done: 1 }]);
  assert.equal(rowsOf(w.vault, "SELECT id FROM consents").length, 1);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("改一句座右銘：別的欄位沒填也存得了；沒有改就不留紀錄", async () => {
  const w = await world();
  const me = await as(w, "waiting");
  const r = await me.ok<Got>("me/save", { fields: { motto: "今天也很好" } });
  assert.equal(r.profile.fields.motto!.text, "今天也很好");
  assert.ok(r.batch);
  assert.deepEqual(r.members, ["waiting"]);
  assert.equal((await me.ok<Got>("me/save", { fields: { motto: "今天也很好" } })).batch, null);
  await me.no("me/save", { fields: { motto: "字".repeat(300) } }, "invalid_field");
  await me.no("me/save", { fields: { no_such: "x" } }, "unknown_field");
});

test("電話、生日、信箱放保險箱；生日算出星座和九宮格", async () => {
  const w = await world();
  const me = await as(w, "partner");
  const { profile } = await me.ok<Got>("me/save", { fields: { phone: "0912345678", birthday: "1990-05-20", contact_email: "Someone@Example.com" } });
  assert.equal(profile.fields.birthday!.text, "1990-05-20");
  assert.ok(profile.life?.zodiac && profile.life.chart);
  assert.equal(profile.fields.phone!.shown, false);
  assert.equal(rowsOf(w.vault, "SELECT key FROM private_values").length, 3);
  assert.ok(!JSON.stringify(rowsOf(w.roster, "SELECT * FROM changes")).includes("0912345678"), "名冊的紀錄裡不可以有電話");
  await me.no("me/save", { fields: { birthday: "2990-05-20" } }, "invalid_field");
});

test("改名字：以前的名字還找得到人；填他當上手的人看到的變成新名字", async () => {
  const w = await world();
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { legal_name: "林新名" } });
  const other = await as(w, "newbie");
  assert.deepEqual((await other.ok<Got>("me/profile")).profile.fields.upline_platinum!.value, { id: "partner", text: "林新名&陳示範" });
  for (const text of ["林示範", "新名"]) assert.deepEqual((await other.ok<{ list: { id: string }[] }>("people/suggest", { text, kind: "referrer" })).list.map((x) => x.id), ["partner"], text);
});

test("公開或隱藏：個人頁只看得到公開的；只給自己看的欄位不能公開", async () => {
  const w = await world();
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { motto: "每天進步一點", phone: "0912345678", birthday: "1990-05-20" } });
  type Page = { fields: { key: string; text: string }[]; life: unknown; couple: { name: string } };
  const page = async () => (await w.call<Page>("card/page", { id: "partner" })).data;
  const first = await page();
  assert.ok(first.fields.some((x) => x.key === "motto"));
  assert.ok(!first.fields.some((x) => x.key === "phone" || x.key === "birthday"));
  assert.equal(first.life, null);
  assert.equal(first.couple.name, "陳示範");
  assert.ok(!("numbers" in first), "會員編號永遠不給別人看");
  await me.ok("me/shown", { shown: { motto: false, birthday: true } });
  const then = await page();
  assert.ok(!then.fields.some((x) => x.key === "motto"));
  assert.ok(then.fields.some((x) => x.key === "birthday"));
  assert.ok(then.life);
  await me.no("me/shown", { shown: { legal_name: false } }, "invalid_field");
});

test("換身分：資料留著；換成會員消費者不用審，換回來中心還在就直接算", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const c = (await me.ok<Got>("me/save", { identity: "consumer" })).profile;
  assert.deepEqual([c.kind, c.passed, c.code], ["consumer", true, "TW1000009"]);
  const n = (await me.ok<Got>("me/save", { identity: "non_amway" })).profile;
  assert.equal(n.kind, "outsider");
  assert.equal(n.codeShown, false, "非安麗會員用系統配的代碼");
  // 換回事業經營者要填齊（少了上手鑽石）
  assert.deepEqual((await me.no("me/save", { identity: "business" }, "missing")).details, { fields: ["upline_diamond"] });
  const b = (await me.ok<Got>("me/save", { identity: "business", fields: { upline_diamond: { text: "無" } } })).profile;
  assert.deepEqual([b.kind, b.fields.education_center!.text, b.code, b.waiting], ["partner", "示範二中心", "TW1000009", []]);
});

test("會員消費者要先審核（開關打開時）：先當訪客，等人按", async () => {
  const w = await world();
  w.roster.raw.exec("INSERT INTO settings (key, value_json, updated_at) VALUES ('consumer_review', 'true', '2026-12-01')");
  const v = (await (await as(w, "fresh")).ok<Got>("me/setup", { identity: "consumer", fields: { legal_name: "李範例" }, numberUnknown: true })).profile;
  assert.deepEqual([v.kind, v.waiting, v.numberUnknown], ["outsider", ["consumer"], true]);
  assert.deepEqual(noticesOf(w, "super"), [["review.ask", "李範例等你審核"]]);
});

test("頭像：看檔案開頭認格式、換圖網址就不同、換回登入的、拿掉", async () => {
  const w = await world();
  const me = await as(w, "partner");
  const r = await sendImage(w, "me/avatar", me.token, PNG);
  assert.equal(r.status, 200, JSON.stringify(r.data));
  assert.match(r.data.profile.avatar!, /^https:\/\/id\.hglobal1985\.com\/avatar\/partner\?v=\d+$/);
  const img = await w.open(r.data.profile.avatar!);
  assert.deepEqual([img.status, img.headers.get("content-type"), (await img.arrayBuffer()).byteLength], [200, "image/png", PNG.length]);
  assert.match(img.headers.get("cache-control")!, /immutable/);
  assert.equal((await sendImage(w, "me/avatar", me.token, new TextEncoder().encode("<svg onload=x>"))).status, 422);
  await me.no("me/avatar", { use: "login" }, "no_picture");
  assert.equal((await me.ok<Got>("me/avatar", { use: "none" })).profile.avatar, null);
  assert.equal((await w.open("/avatar/partner")).status, 404);
});

test("社群連結：照順序存、網址不對說清楚、內建圖示拿得到", async () => {
  const w = await world();
  w.roster.raw.exec("INSERT INTO social_platforms (key, name, pos, icon, custom, updated_at) VALUES ('line', 'LINE', 10, 'line', 0, ''), ('custom', '自定義', 90, 'custom', 1, '')");
  const me = await as(w, "partner");
  type L = { links: { id: string; url: string; name: string; icon: string }[] };
  const a = await me.ok<L>("me/links/save", { links: [{ platform: "line", url: "line.me/ti/p/abc" }, { platform: "custom", url: "https://example.com/", label: "我的店" }] });
  assert.deepEqual(a.links.map((x) => [x.name, x.url]), [["LINE", "https://line.me/ti/p/abc"], ["我的店", "https://example.com/"]]);
  const b = await me.ok<L>("me/links/save", { links: [{ id: a.links[1]!.id, url: "https://example.com/shop", label: "我的店" }] });
  assert.deepEqual(b.links.map((x) => x.url), ["https://example.com/shop"]);
  await me.no("me/links/save", { links: [{ platform: "line", url: "javascript:alert(1)" }] }, "invalid_field");
  assert.equal((await w.open(new URL(a.links[0]!.icon).pathname)).status, 200);
  assert.equal((await w.call<{ links: unknown[] }>("card/page", { id: "partner" })).data.links.length, 1);
});

test("邀請：記下誰邀請的、通知邀請人一次、帶進可以先填的欄位；同中心自動通過，獎銜照樣要按", async () => {
  const w = await world();
  const fresh = await as(w, "fresh");
  type Came = { by: { name: string } | null; fill: { fields: Record<string, unknown> } };
  assert.equal((await w.call<{ by: { name: string } }>("card/invite", { code: "TW1000009" })).data.by.name, "新人範例");
  const came = await fresh.ok<Came>("me/invited", { code: "tw1000009" });
  assert.equal(came.by?.name, "新人範例");
  assert.deepEqual([came.fill.fields.app_referral, came.fill.fields.app_referral_detail], ["friend", "新人範例"]);
  assert.deepEqual(came.fill.fields.education_center, { id: U2, text: null });
  await fresh.ok("me/invited", { code: "TW1000009" });
  assert.deepEqual(noticesOf(w, "newbie"), [["invite.joined", "你邀請的朋友註冊了"]]);
  const v = (await fresh.ok<Got>("me/setup", { identity: "business", fields: { ...came.fill.fields, legal_name: "朋友一號", rank: "Percent_3", upline_diamond: { text: "無" } } })).profile;
  assert.deepEqual([v.kind, v.passedBy, v.waiting], ["partner", "invite", ["rank"]]);
});

test("邀請卡：先寫好名字和中心，用過一次就不能再用", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const { card } = await me.ok<{ card: { id: string } }>("me/cards/make", { name: "新朋友", identity: "business", center: { id: U2 }, rank: "Percent_3" });
  assert.equal((await w.call<{ name: string; ended: boolean }>("card/invite", { card: card.id })).data.name, "新朋友");
  const fresh = await as(w, "fresh");
  const came = await fresh.ok<{ fill: { identity: string; fields: Record<string, unknown> } }>("me/invited", { card: card.id });
  assert.deepEqual([came.fill.identity, came.fill.fields.legal_name, came.fill.fields.rank], ["business", "新朋友", "Percent_3"]);
  assert.equal((await w.call<{ ended: boolean }>("card/invite", { card: card.id })).data.ended, true);
  assert.deepEqual((await me.ok<{ cards: { people: { id: string }[]; alive: boolean }[] }>("me/cards")).cards.map((x) => [x.alive, x.people.map((p) => p.id)]), [[false, ["fresh"]]]);
  assert.equal((await fresh.ok<{ by: { name: string } }>("me/invited", { card: card.id })).by.name, "新人範例", "同一個人重新整理還是帶得出來");
});

test("下載我的資料：打開就看得懂，中文欄名", async () => {
  const w = await world();
  const me = await as(w, "partner");
  await me.ok("me/save", { fields: { phone: "0912345678" } });
  const f = await me.ok<{ name: string; html: string }>("me/export");
  assert.equal(f.name, "寰宇會員資料-林示範.html");
  for (const x of ["林示範", "示範一中心", "白金", "0912345678", "陳示範", "測試機"]) assert.ok(f.html.includes(x), x);
  assert.ok(!/undefined|null|\[object/.test(f.html));
});

test("我的 App、欄位表單、打字提示", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  const { apps } = await me.ok<{ apps: { id: string }[] }>("me/apps");
  assert.deepEqual(apps.map((a) => a.id).sort(), ["hglobal-join", "homework", "learn"]);
  const form = (await w.call<{ fields: { key: string }[]; ranks: unknown[]; centers: unknown[]; identities: { required: string[] }[] }>("fields/list")).data;
  assert.ok(form.fields.some((x) => x.key === "motto") && form.ranks.length > 10 && form.centers.length === 3);
  assert.deepEqual((await me.ok<{ list: { name: string }[] }>("people/suggest", { text: "示範", kind: "platinum" })).list.map((x) => x.name).slice(0, 2), ["杜示範", "林示範&陳示範"]);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});
test("上手打的名字有兩位這樣叫：把每一位列出來請他選，寫明是哪一欄；選了編號就存得了", async () => {
  const w = await world();
  const me = await as(w, "newbie");
  w.roster.raw.exec("UPDATE persons SET legal_name = '同名範例' WHERE id IN ('consumer', 'sound')");
  w.roster.raw.exec("INSERT OR REPLACE INTO person_names (norm, member_id, name, kind) VALUES ('同名範例', 'consumer', '同名範例', 'legal'), ('同名範例', 'sound', '同名範例', 'legal')");
  const no = await me.no("me/save", { fields: { upline_platinum: { text: "同名範例" } } }, "same_name");
  const d = no.details as { field: string; choices: { id: string; name: string; sub: string }[] };
  assert.equal(d.field, "upline_platinum");
  assert.deepEqual(d.choices.map((x) => [x.id, x.name]).sort(), [["consumer", "同名範例"], ["sound", "同名範例"]]);
  assert.match(d.choices.find((x) => x.id === "sound")!.sub, /示範一中心/);
  const r = await me.ok<{ profile: { fields: Record<string, { text: string }> } }>("me/save", { fields: { upline_platinum: { id: "sound" } } });
  assert.equal(r.profile.fields.upline_platinum!.text, "同名範例");
});
test("「不是我的團隊」：馬上拿掉、不通知對方；他存別的欄位不會又接回去，也不會因此存不了；五秒內可以復原", async () => {
  const w = await world();
  const [up, he] = [await as(w, "partner"), await as(w, "newbie")];
  const window = { fetch: (url: string, init?: RequestInit) => rosterFetch(new Request(url, init), { DB: w.roster, ISSUER: "https://id.example" }) };
  const team = async () => (await rosterClient(window, { app: "learn", cache: rosterCache() }).team("partner")).down;
  const his = async () => (await he.ok<{ profile: { fields: Record<string, { text: string } | undefined> } }>("me/profile")).profile.fields.upline_platinum?.text;
  assert.ok((await team()).includes("newbie"));
  const r = await up.ok<{ undo: { id: string } }>("me/not-mine", { member: "newbie" });
  assert.ok(!(await team()).includes("newbie"), "他的配偶那邊也一起拿掉");
  assert.deepEqual(noticesOf(w, "newbie"), [], "不跳通知問他");
  assert.equal(await his(), null, "他自己看到的是還沒填");
  await he.ok("me/save", { fields: { motto: "慢慢來" } });
  assert.match((await he.no("me/save", { fields: { upline_platinum: { id: "partner" } } }, "not_my_team")).message, /請選別位/, "再填同一個人，說清楚為什麼不行");
  await he.no("me/save", { fields: { upline_platinum: { id: "partner2" } } }, "not_my_team");
  assert.ok(!(await team()).includes("newbie"));
  await he.ok("me/save", { fields: { upline_platinum: { id: "president" } } });
  assert.equal(await his(), "會長範例", "換成別人就算");
  await he.ok("me/save", { fields: { upline_platinum: { id: "partner" } } });
  assert.ok((await team()).includes("newbie"), "換過別人再改回來，是他想清楚了");
  const again = await up.ok<{ batch: string }>("me/not-mine", { member: "newbie" });
  await up.ok("me/undo", { batch: again.batch });
  assert.ok((await team()).includes("newbie"));
  assert.ok(r.undo);
  await up.no("me/not-mine", { member: "consumer" }, "not_found");
});
