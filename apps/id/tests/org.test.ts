/** 後台「組織、職務、獎銜」和協助窗口。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { unitId } from "../../../packages/member-kit/src/unit-id.ts";
import { SYSTEM, U1, U2, U3 } from "../dev/seed.ts";
import { internalFetch } from "../src/internal.ts";
import { canUndo } from "../src/lib/changes.ts";
import { viewerAnswer, warmUp } from "../src/roster/handler.ts";
import type { Group, MyScope } from "../src/members/assist.ts";
import type { RankView } from "../src/members/badges.ts";
import type { ListPage } from "../src/members/people-list.ts";
import type { RoleHolder } from "../src/members/roles.ts";
import type { Loose, UnitView } from "../src/members/units.ts";
import { as, bigScans, noticesOf, rowsOf, world, type World } from "./world.ts";

type Units = { units: UnitView[]; loose: Loose[] };
type Saved = { batch: string; id: string; members: string[] };
const unitOf = (w: World, id: string) => rowsOf<{ unit: string | null; unit_text: string | null }>(w.roster, "SELECT unit, unit_text FROM persons WHERE id = ?", id)[0]!;
/** 只有檔頭的 PNG：長寬寫在裡面。 */
const png = (width: number, height: number): Uint8Array => {
  const b = new Uint8Array(40);
  b.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
  const d = new DataView(b.buffer);
  d.setUint32(16, width);
  d.setUint32(20, height);
  return b;
};
async function upload(w: World, token: string, path: string, bytes: Uint8Array): Promise<{ status: number; data: { batch: string; error?: { code: string } } }> {
  const res = await internalFetch(new Request(`https://id/${path}`, { method: "POST", headers: { "x-hg-app": "learn", "content-type": "image/png", authorization: `Bearer ${token}` }, body: bytes as unknown as BodyInit }), w.env, w.exec, w.deps);
  await w.exec.drain();
  return { status: res.status, data: (await res.json()) as never };
}

test("組織：改名大家一起變、舊名字留著認得；重複的名字不行；停用、順序", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  const all = await boss.ok<Units>("units/list");
  assert.deepEqual(all.units.filter((u) => u.kind === "center").map((u) => [u.name, u.parent, u.active]), [["示範一中心", SYSTEM, true], ["示範二中心", SYSTEM, true], ["示範三中心", SYSTEM, true]]);
  const r = await boss.ok<Saved>("units/save", { id: U1, name: "示範第一中心" });
  assert.ok(r.members.includes("partner"), "名片上寫著這個中心的人都要更新");
  assert.equal((await boss.ok<{ profile: { fields: Record<string, { text: string }> } }>("people/one", { id: "partner" })).profile.fields.education_center!.text, "示範第一中心");
  assert.deepEqual((await boss.ok<Units>("units/list")).units.find((u) => u.id === U1)!.names, ["示範一中心"], "舊名字變成其他寫法");
  await boss.no("units/save", { id: U2, name: "示範一中心" }, "same_name");
  const made = await boss.ok<Saved>("units/save", { kind: "center", name: "示範四中心", parent: SYSTEM });
  assert.equal(made.id, unitId("center", "示範四中心"));
  await boss.ok("units/order", { ids: [made.id, U3, U2, U1] });
  assert.deepEqual((await boss.ok<Units>("units/list")).units.filter((u) => u.kind === "center").map((u) => u.id), [made.id, U3, U2, U1]);
  await boss.ok("units/save", { id: made.id, active: false });
  assert.equal((await boss.ok<Units>("units/list")).units.find((u) => u.id === made.id)!.active, false);
  // 復原改名：名片也回到原本的名字
  await boss.ok("changes/undo", { batch: r.batch });
  assert.equal((await boss.ok<Units>("units/list")).units.find((u) => u.id === U1)!.name, "示範一中心");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("合併中心：會員、職務、等待中的申請一起過去；不在清單上的寫法可以指到清單上的", async () => {
  const w = await world();
  const boss = await as(w, "super");
  await (await as(w, "secretary")).no("units/merge", { from: U2, to: U1, ok: "ok" }, "forbidden");
  await boss.no("units/merge", { from: U2, to: U1 }, "not_sure");
  const r = await boss.ok<Saved>("units/merge", { from: U2, to: U1, ok: "ok" });
  assert.equal(unitOf(w, "newbie").unit, U1);
  assert.deepEqual(rowsOf(w.roster, "SELECT member_id FROM roles WHERE role = 'reviewer' AND unit = ?", U1), [{ member_id: "reviewer" }]);
  assert.ok(!(await boss.ok<Units>("units/list")).units.some((u) => u.id === U2));
  await boss.ok("changes/undo", { batch: r.batch });
  assert.deepEqual([unitOf(w, "newbie").unit, rowsOf(w.roster, "SELECT unit FROM roles WHERE role = 'reviewer'")], [U2, [{ unit: U2 }]]);

  w.roster.raw.prepare("UPDATE persons SET unit = NULL, unit_text = '示範1中心' WHERE id = 'newbie'").run();
  assert.deepEqual((await boss.ok<Units>("units/list")).loose, [{ kind: "center", text: "示範1中心", members: 1 }]);
  await boss.ok("units/adopt", { kind: "center", text: "示範1中心", to: U1 });
  assert.deepEqual(unitOf(w, "newbie"), { unit: U1, unit_text: null });
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("職務：總部兩種只有超級管理員可以給；至少留一位超級管理員；沒寫中心的列出來提醒", async () => {
  const w = await world();
  const [boss, sec] = [await as(w, "super"), await as(w, "secretary")];
  const list = await sec.ok<{ list: RoleHolder[]; missing: number; can: unknown[] }>("roles/list");
  assert.deepEqual([list.list.length, list.missing, list.can.length], [5, 0, 7]);
  await sec.no("roles/set", { member: "partner", role: "secretary", on: true }, "forbidden");
  await sec.no("roles/set", { member: "partner", role: "reviewer", on: true }, "invalid_field");
  await sec.ok("roles/set", { member: "partner", role: "reviewer", unit: U1, on: true });
  assert.deepEqual((await (await as(w, "partner")).ok<{ reviews: number }>("today/count")).reviews, 1, "馬上看得到自己中心等審核的");
  await boss.no("roles/set", { member: "super", role: "super_admin", on: false }, "last_super_admin");
  await boss.ok("roles/set", { member: "partner", role: "super_admin", on: true });
  await boss.ok("roles/set", { member: "super", role: "super_admin", on: false });
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("寰宇系統創辦人只有一位：沒有可以標的入口，以前標過的紀錄也不能用「復原」標回來", async () => {
  const w = await world();
  const boss = await as(w, "super");
  assert.equal((await boss.ask("people/founder", { id: "partner", on: true })).status, 404);
  assert.equal(canUndo("person.founder"), false);
  assert.deepEqual(rowsOf(w.roster, "SELECT id FROM persons WHERE founder = 1"), [{ id: "founder" }]);
});

test("獎銜和獎章圖：換一張就有新網址，復原拿得回舊圖；借圖；預設樣式", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const of = async (code: string) => (await boss.ok<{ ranks: RankView[] }>("ranks/list")).ranks.find((x) => x.code === code)!;
  const before = (await of("Platinum")).badges["2019_A60_PHOTO"]!;
  await w.env.FILES!.put("badges/2019_A60_PHOTO/Platinum.png", png(1, 1));
  const r = await upload(w, boss.token, "badges/put?set=2019_A60_PHOTO&rank=Platinum&art=10,10,90,110&full=0,0,100,120&plate=70", png(100, 120));
  assert.equal(r.status, 200, JSON.stringify(r.data));
  const after = (await of("Platinum")).badges["2019_A60_PHOTO"]!;
  assert.ok(after.url !== before.url && after.width === 100 && after.height === 120);
  assert.equal((await (await w.open(after.url)).arrayBuffer()).byteLength, 40);
  await boss.ok("changes/undo", { batch: r.data.batch });
  assert.deepEqual((await of("Platinum")).badges["2019_A60_PHOTO"], before);
  assert.equal((await w.open(before.url)).status, 200, "舊圖的檔案還在");
  assert.equal((await upload(w, boss.token, "badges/put?set=2019_A60_PHOTO&rank=Platinum", new Uint8Array(50))).data.error?.code, "invalid_field");

  await boss.ok("badges/borrow", { set: "2019_A60_PHOTO", rank: "Ruby", of: "Platinum" });
  assert.equal((await of("Ruby")).badges["2019_A60_PHOTO"]!.of, "Platinum");
  await boss.no("badges/drop", { set: "2019_A60_PHOTO", rank: "Platinum" }, "in_use");
  await boss.ok("badges/drop", { set: "2019_A60_PHOTO", rank: "Ruby" });
  await boss.ok("badges/set", { id: "2016", main: true });
  const sets = (await boss.ok<{ sets: { id: string; main: boolean }[] }>("ranks/list")).sets;
  assert.deepEqual(sets.map((s) => [s.id, s.main]), [["2019_A60_PHOTO", false], ["2016", true]]);
  await boss.ok("ranks/save", { code: "Platinum", name: "白金章" });
  assert.equal((await of("Platinum")).name, "白金章");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("協助窗口：只看得到自己負責的；代改直接生效；編號電話不能改；自己不能改自己", async () => {
  const w = await world();
  const [boss, helper] = [await as(w, "super"), await as(w, "partner")];
  await helper.no("assist/me", {}, "forbidden");
  await helper.no("assist/list", {}, "forbidden");
  await boss.ok("helpers/set", { member: "partner", scopes: [{ scope: "center", target: U2 }, { scope: "member", target: "consumer", label: "消費者範例" }] });
  const mine = await helper.ok<MyScope & { fields: string[] }>("assist/me");
  assert.deepEqual([mine.all, mine.scopes.map((s) => s.label)], [false, ["示範二中心", "消費者範例"]]);
  assert.equal((await viewerAnswer(w.roster, "https://id.example", (await warmUp(w.roster)).ladder, "partner", w.clock.now.toISOString()))!.helper, true, "他的設定裡要多一列「我負責的會員」");
  const list = async (h: typeof helper) => (await h.ok<ListPage>("assist/list")).list.map((x) => x.id).sort();
  assert.deepEqual(await list(helper), ["consumer", "newbie", "reviewer"]);
  assert.deepEqual((await helper.no("assist/save", { id: "newbie", fields: { rank: "Platinum" } }, "missing")).details, { fields: ["upline_diamond"] }, "總部以外的窗口要把必填的填齊");
  const got = await helper.ok<{ profile: { fields: Record<string, { text: string }>; numbers: unknown[] }; batch: string }>("assist/save", { id: "newbie", fields: { rank: "Platinum", job_title: ["講師"], upline_diamond: "不知道" } });
  assert.deepEqual([got.profile.fields.rank!.text, got.profile.fields.job_title!.text, got.profile.fields.motto, got.profile.numbers], ["白金", "講師", undefined, []]);
  assert.deepEqual(noticesOf(w, "newbie"), [["me.changed", "林示範幫你更新了資料"]]);
  await helper.no("assist/save", { id: "newbie", fields: { phone: "0912" } }, "not_editable");
  await helper.no("assist/save", { id: "sound", fields: { rank: "Ruby" } }, "forbidden");
  await boss.ok("helpers/set", { member: "partner", scopes: [{ scope: "center", target: U1 }] });
  assert.ok(!(await list(helper)).includes("partner"), "自己不在清單裡");
  await helper.no("assist/one", { id: "partner" }, "self");
  // 審核員自動負責自己中心
  assert.deepEqual(await list(await as(w, "reviewer")), ["newbie"]);
  assert.ok((await list(await as(w, "secretary"))).length > 8, "總部可以幫全部的人");
  const all = await boss.ok<{ list: { id: string; scopes: { auto?: true }[] }[] }>("helpers/list");
  assert.deepEqual(all.list.map((x) => [x.id, x.scopes.map((s) => !!s.auto)]), [["partner", [false]], ["reviewer", [true]]]);
  await boss.ok("helpers/set", { member: "partner", scopes: [] });
  await helper.no("assist/me", {}, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("協助窗口用上手分：夫妻算同一組；不同寫法可以合併、拆開", async () => {
  const w = await world();
  const [boss, helper] = [await as(w, "super"), await as(w, "sound")];
  const text = (member: string, name: string) => w.roster.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, text, norm, state, updated_at) VALUES (?, 'platinum', ?, ?, 'text', '2026-12-01')").run(member, name, name);
  text("waiting", "林大示範");
  text("reviewer", "林大示範");
  text("president", "無此人");
  w.roster.raw.prepare("INSERT OR REPLACE INTO uplines (member_id, kind, target_id, state, updated_at) VALUES ('founder', 'platinum', 'partner2', 'linked', '2026-12-01')").run();
  const groups = async () => (await boss.ok<{ groups: Group[] }>("assist/groups", { kind: "platinum" })).groups;
  const all = await groups();
  assert.deepEqual(all.map((g) => [g.label, g.members]).slice(0, 2).sort(), [["林大示範", 2], ["林示範&陳示範", 2]].sort());
  const [couple, other] = [all.find((g) => g.label === "林示範&陳示範")!, all.find((g) => g.label === "林大示範")!];
  await boss.ok("helpers/set", { member: "sound", scopes: [{ scope: "platinum", target: couple.key, label: couple.label }] });
  const list = async () => (await helper.ok<ListPage>("assist/list")).list.map((x) => x.id).sort();
  assert.deepEqual(await list(), ["founder", "newbie"]);
  const merged = await boss.ok<{ groups: Group[] }>("assist/merge", { kind: "platinum", from: other.key, to: couple.key });
  assert.deepEqual(merged.groups.map((g) => [g.label, g.members, g.writings.length]), [["林示範&陳示範", 4, 1], ["會長範例", 1, 0], ["無此人", 1, 0]].sort((a, b) => (b[1] as number) - (a[1] as number) || String(a[0]).localeCompare(String(b[0]), "zh-Hant")));
  assert.deepEqual(await list(), ["founder", "newbie", "reviewer", "waiting"]);
  await boss.ok("assist/split", { kind: "platinum", key: other.key });
  assert.deepEqual(await list(), ["founder", "newbie"]);
  await (await as(w, "secretary")).no("assist/groups", { kind: "platinum" }, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("別的系統的中心：消費者註冊自動帶安麗公司和他的國家、清單沒有就自己建；無安麗會員是「無」；換成事業經營者要重新選", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  const amway = await boss.ok<Saved>("units/save", { kind: "system", name: "安麗公司" });
  const tw = await boss.ok<Saved>("units/save", { kind: "center", name: "台灣", parent: amway.id });
  const at = (id: string) => rowsOf<{ system: string | null; system_text: string | null; unit: string | null; unit_text: string | null; passed: number }>(w.roster, "SELECT system, system_text, unit, unit_text, passed FROM persons WHERE id = ?", id)[0]!;
  const clear = (country: string) => w.roster.raw.prepare("UPDATE persons SET identity = NULL, system = NULL, system_text = NULL, unit = NULL, unit_text = NULL, passed = 0, setup_at = NULL, country = ? WHERE id = 'fresh'").run(country);
  const me = await as(w, "fresh");
  clear("TW");
  await me.ok("me/setup", { identity: "consumer", fields: { legal_name: "李範例" }, numberUnknown: true });
  assert.deepEqual(at("fresh"), { system: amway.id, system_text: null, unit: tw.id, unit_text: null, passed: 1 });
  // 清單上沒有的國家：自動建在安麗公司底下；國碼比登入的地方優先
  clear("SG");
  await me.ok("me/setup", { identity: "consumer", fields: { legal_name: "李範例" }, numberUnknown: true });
  const sg = (await boss.ok<Units>("units/list")).units.find((u) => u.name === "新加坡")!;
  assert.deepEqual([sg.parent, at("fresh").unit], [amway.id, sg.id]);
  clear("SG");
  await me.ok("me/save", { fields: { phone: "+82 10-1234-5678" } });
  await me.ok("me/setup", { identity: "consumer", fields: { legal_name: "李範例" }, numberUnknown: true });
  assert.equal((await boss.ok<Units>("units/list")).units.find((u) => u.id === at("fresh").unit)!.name, "韓國");
  // 安麗公司的中心不是寰宇的中心：換成事業經營者不可以自動通過
  await me.no("me/setup", { identity: "business", fields: {} }, "missing");
  await boss.ok("people/save", { id: "fresh", identity: "business" });
  assert.deepEqual([at("fresh").system, at("fresh").unit, at("fresh").passed], [null, null, 0]);
  await me.ok("me/save", { identity: "non_amway" });
  assert.deepEqual([at("fresh").system_text, at("fresh").unit_text], ["無", "無"]);
  // 寰宇的事業經營者改成消費者：原本的系統、中心留著
  await (await as(w, "partner")).ok("me/save", { identity: "consumer" });
  assert.deepEqual([at("partner").system, at("partner").unit], [SYSTEM, U1]);
  // 後台替上台的人選安麗公司的中心：直接生效，不算寰宇夥伴
  await boss.ok("people/save", { id: "newbie", fields: { education_system: { id: amway.id }, education_center: { id: tw.id } } });
  assert.deepEqual([at("newbie").system, at("newbie").unit, at("newbie").passed], [amway.id, tw.id, 0]);
  const form = await me.ok<{ form: { centers: { id: string }[]; branches: { id: string; system: string }[] } }>("fields/list");
  assert.ok(!form.form.centers.some((x) => x.id === tw.id) && form.form.branches.some((x) => x.id === tw.id && x.system === amway.id));
});
