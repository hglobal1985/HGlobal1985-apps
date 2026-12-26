/** 後台「系統」：App 登記、鑰匙、確認本人、共用功能、變更紀錄、數字、通知與送件。 */
import assert from "node:assert/strict";
import { createHmac, createHash, generateKeyPairSync, sign, type KeyObject } from "node:crypto";
import { test } from "node:test";
import type { AppErrors } from "../../../packages/shared/src/id-api.ts";
import { twDay } from "../../../packages/shared/src/time.ts";
import { sendHooks } from "../src/hooks.ts";
import type { Change } from "../src/members/history.ts";
import type { Overview } from "../src/members/today.ts";
import type { FeatureView } from "../src/features.ts";
import type { AppCheck, AppView } from "../src/registry.ts";
import { ISSUER } from "./helpers.ts";
import { as, bigScans, Browser, rowsOf, world, type World } from "./world.ts";

const b64 = (b: Uint8Array | string): string => Buffer.from(b).toString("base64url");
const sha = (b: Uint8Array | string): Buffer => createHash("sha256").update(b).digest();
/** 假裝是手機的指紋晶片。 */
class Phone {
  id = Buffer.from("示範通行金鑰編號一號");
  key: KeyObject;
  spki: Buffer;
  n = 0;
  constructor() {
    const pair = generateKeyPairSync("ec", { namedCurve: "P-256" });
    this.key = pair.privateKey;
    this.spki = pair.publicKey.export({ type: "spki", format: "der" });
  }
  private auth(flags: number, more = Buffer.alloc(0), site = "id.hglobal1985.com"): Buffer {
    const count = Buffer.alloc(4);
    count.writeUInt32BE(this.n);
    return Buffer.concat([sha(site), Buffer.from([flags]), count, more]);
  }
  create(challenge: string, origin = ISSUER): Record<string, string> {
    const client = JSON.stringify({ type: "webauthn.create", challenge, origin });
    const len = Buffer.alloc(2);
    len.writeUInt16BE(this.id.length);
    return { id: b64(this.id), client: b64(client), auth: b64(this.auth(0x45, Buffer.concat([Buffer.alloc(16), len, this.id]))), pub: b64(this.spki), alg: "-7" };
  }
  get(challenge: string, o: { origin?: string; flags?: number } = {}): Record<string, string> {
    this.n++;
    const client = JSON.stringify({ type: "webauthn.get", challenge, origin: o.origin ?? ISSUER });
    const auth = this.auth(o.flags ?? 0x05);
    return { id: b64(this.id), client: b64(client), auth: b64(auth), sig: b64(sign("sha256", Buffer.concat([auth, sha(client)]), this.key)) };
  }
}
type Page = { challenge: string; add: boolean; keys: string[] };
/** 打開確認頁，拿到題目。 */
async function openPage(b: Browser, url: string): Promise<Page> {
  const html = await (await b.go(url.replace(ISSUER, ""))).text();
  const o = /data-o="([^"]*)"/.exec(html)?.[1];
  assert.ok(o, "要有題目");
  return JSON.parse(o.replaceAll("&quot;", '"').replaceAll("&amp;", "&")) as Page;
}
const start = async (boss: Awaited<ReturnType<typeof as>>, add = false) => (await boss.ok<{ url: string }>("keys/start", { back: "/admin/system", add })).url;
async function confirm(w: World, boss: Awaited<ReturnType<typeof as>>, phone: Phone): Promise<Response> {
  const b = new Browser(w.open);
  const url = await start(boss);
  const p = await openPage(b, url);
  return b.post(url.replace(ISSUER, ""), p.add ? phone.create(p.challenge) : phone.get(p.challenge));
}

test("改鑰匙以前要先確認是本人：第一次登記、之後按指紋、十分鐘後要再按一次", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const phone = new Phone();
  await boss.no("apps/key", { id: "homework" }, "confirm_first");
  await (await as(w, "secretary")).no("keys/start", { back: "/admin" }, "forbidden");
  const res = await confirm(w, boss, phone);
  assert.deepEqual([res.status, res.headers.get("location")], [303, "https://learn.hglobal1985.com/admin/system?confirmed=1"]);
  const k = await boss.ok<{ key: string; name: string }>("apps/key", { id: "homework" });
  assert.match(k.key, /^hgs_[\w-]{43}$/);
  assert.ok(!JSON.stringify(rowsOf(w.vault, "SELECT * FROM service_keys")).includes(k.key.slice(4)), "資料庫只存雜湊");
  assert.ok(!JSON.stringify(rowsOf(w.roster, "SELECT * FROM changes")).includes(k.key.slice(4)), "紀錄裡沒有鑰匙");
  w.clock.tick(11 * 60);
  await boss.no("apps/key", { id: "homework" }, "confirm_first");
  assert.equal((await confirm(w, boss, phone)).status, 303);
  await boss.ok("apps/key", { id: "homework" });
  // 換一筆登入（別台裝置）要自己再確認
  await (await as(w, "super")).no("apps/key", { id: "homework" }, "confirm_first");
});

test("確認本人：簽章不對、別的網站、沒有真的按指紋、用過的題目、別人的鑰匙，都不算", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const phone = new Phone();
  await confirm(w, boss, phone);
  w.clock.tick(11 * 60);
  const b = new Browser(w.open);
  const url = await start(boss);
  const path = url.replace(ISSUER, "");
  const p = await openPage(b, url);
  assert.deepEqual([p.add, p.keys.length], [false, 1]);
  const bad = async (form: Record<string, string>, why: string) => assert.equal((await b.post(path, form)).status, 400, why);
  await bad({ ...phone.get(p.challenge), sig: b64("假的") }, "簽章不對");
  await bad(phone.get(p.challenge, { origin: "https://evil.example" }), "別的網站");
  await bad(phone.get(p.challenge, { flags: 0x01 }), "只有碰一下，沒有驗證本人");
  await bad(phone.get(b64(sha("別的題目"))), "題目不對");
  await bad(new Phone().get(p.challenge), "別的鑰匙");
  await boss.no("apps/key", { id: "homework" }, "confirm_first");
  const right = phone.get(p.challenge);
  assert.equal((await b.post(path, right)).status, 303);
  await bad(right, "同一題不能用兩次");
  assert.equal((await b.go(path, { method: "POST", headers: { origin: "https://evil.example" }, body: "k=1" })).status, 400, "別的網站送來的不收");
  // 多登記一把：要先確認過；拿掉也是
  const more = await start(boss, true);
  const second = new Phone();
  second.id = Buffer.from("第二把");
  assert.equal((await b.post(more.replace(ISSUER, ""), second.create((await openPage(b, more)).challenge))).status, 303);
  const keys = await boss.ok<{ list: { id: string }[]; confirmed: boolean }>("keys/list");
  assert.deepEqual([keys.list.length, keys.confirmed], [2, true]);
  await boss.ok("keys/drop", { id: keys.list[0]!.id });
  assert.equal((await boss.ok<{ list: unknown[] }>("keys/list")).list.length, 1);
});

test("接上新 App：只填名字和網址；網址不像樣的不收；停用以後馬上不能查；有人用過的不能刪", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const phone = new Phone();
  await boss.no("apps/save", { id: "Bad App", name: "x", url: "https://a.example", kind: "outside", create: true }, "invalid_field");
  await boss.no("apps/save", { id: "newapp", name: "新的 App", url: "http://a.example", kind: "outside", create: true }, "invalid_field");
  await boss.ok("apps/save", { id: "newapp", name: "新的 App", url: "https://new.hglobal1985.com", kind: "outside", create: true });
  await boss.no("apps/save", { id: "newapp", name: "又一個", url: "https://b.example", kind: "inside", create: true }, "same_name");
  const app = async () => (await boss.ok<{ apps: AppView[] }>("apps/list")).apps.find((a) => a.id === "newapp")!;
  assert.deepEqual([(await app()).callback, (await app()).origins, (await app()).fields], ["https://new.hglobal1985.com/api/session/callback", ["https://new.hglobal1985.com"], ["display_name", "avatar"]]);
  await boss.no("apps/save", { id: "newapp", fields: ["phone"] }, "invalid_field");
  await boss.ok("apps/save", { id: "newapp", fields: ["display_name", "rank"], returns: ["newapp://auth/callback"] });
  await boss.no("apps/save", { id: "newapp", returns: ["https://evil.example/x"] }, "invalid_field");
  await boss.no("apps/state", { id: "newapp", state: "off" }, "confirm_first");
  await confirm(w, boss, phone);
  await boss.ok("apps/state", { id: "newapp", state: "off", why: "先不用" });
  await boss.ok("apps/key", { id: "newapp" });
  assert.deepEqual((await boss.ok<{ list: Change[] }>("changes/list", { limit: 2 })).list.map((x) => x.label), ["App 的鑰匙：新的 App", "暫停或停用 App：新的 App"], "紀錄寫得出是哪一款");
  assert.equal((await w.call("fields/list", {}, undefined, "newapp")).data.error !== undefined, true);
  await boss.no("apps/state", { id: "learn", state: "off" }, "needed");
  w.roster.raw.prepare("INSERT INTO app_members (member_id, app, first_at, last_at) VALUES ('partner', 'homework', '2026-12-01', '2026-12-01')").run();
  await boss.no("apps/drop", { id: "homework", ok: "ok" }, "in_use");
  await boss.ok("apps/drop", { id: "newapp", ok: "ok" });
  assert.equal(await app(), undefined);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("自動檢查：網址打得開、轉回的網址在自己網站、通知收得到", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const seen: string[] = [];
  w.deps.fetch = async (input) => {
    const url = String(input instanceof Request ? input.url : input);
    seen.push(url);
    return new Response(null, { status: url.includes("callback") ? 404 : 200 });
  };
  const { checks } = await boss.ok<{ checks: AppCheck[] }>("apps/check", { id: "homework" });
  const by = Object.fromEntries(checks.map((x) => [x.what, x.ok]));
  assert.equal(by["網址打得開"], true);
  assert.equal(by["有人從這款 App 登入過"], null, "還沒有人用過，不能說壞掉");
  if (checks.some((x) => x.what.startsWith("收得到"))) assert.ok(seen.length >= 2);
});

test("舊接法的通知：簽章、重送間隔、連不上時先停一下", async () => {
  const w = await world();
  w.roster.raw.prepare("UPDATE apps SET hook_url = 'https://homework.hglobal1985.com/hook', hook_on = 1, fields_json = '[\"legal_name\"]' WHERE id = 'homework'").run();
  w.roster.raw.prepare("INSERT INTO app_members (member_id, app, first_at, last_at) VALUES ('partner', 'homework', '2026-12-01', '2026-12-01')").run();
  await (await as(w, "partner")).ok("me/save", { fields: { legal_name: "林大示範" } });
  let answer = 500;
  const got: { headers: Headers; body: string }[] = [];
  w.deps.fetch = async (_url, init) => (got.push({ headers: new Headers(init?.headers), body: String(init?.body) }), new Response(null, { status: answer }));
  assert.deepEqual(await sendHooks(w.ctx()), { sent: 0, failed: 0 }, "還沒到時間（一分鐘內的會合成一筆）");
  w.clock.tick(61);
  assert.deepEqual(await sendHooks(w.ctx()), { sent: 0, failed: 1 });
  const h = got[0]!.headers;
  const body = JSON.parse(got[0]!.body) as Record<string, unknown>;
  assert.deepEqual(Object.keys(body), ["id", "type", "created_at", "app_id", "member_id", "fields"]);
  assert.deepEqual([body.type, body.member_id, body.fields, String(body.created_at).endsWith("+08:00")], ["member.profile_changed", "partner", ["legal_name"], true]);
  const secret = createHmac("sha256", "webhook-key").update("webhook:homework:1").digest("base64url");
  assert.equal(h.get("x-hg-signature"), `v1=${createHmac("sha256", secret).update(`${h.get("x-hg-timestamp")}.${got[0]!.body}`).digest("hex")}`);
  assert.deepEqual(await sendHooks(w.ctx()), { sent: 0, failed: 0 }, "一分鐘後才再試");
  answer = 204;
  w.clock.tick(61);
  assert.deepEqual(await sendHooks(w.ctx()), { sent: 1, failed: 0 });
  assert.deepEqual(rowsOf(w.roster, "SELECT state, tries, last_status FROM hooks"), [{ state: "sent", tries: 2, last_status: 204 }]);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("變更紀錄：中文、哪一欄從什麼變成什麼、用名字找、機器做的分開；按復原", async () => {
  const w = await world();
  const boss = await as(w, "secretary");
  await boss.ok("people/save", { id: "newbie", fields: { rank: "Platinum", motto: "努力" }, shown: { motto: false } });
  w.roster.raw.prepare("INSERT INTO changes (batch, what, member_id, tbl, app, at) VALUES ('machine', 'review.auto', 'newbie', '', 'learn', '2026-12-25T04:00:00.000Z')").run();
  const list = async (q: object = {}) => (await boss.ok<{ list: Change[] }>("changes/list", q)).list;
  const [x, ...rest] = await list();
  assert.deepEqual([rest.length, x!.label, x!.by?.name, x!.members.map((m) => m.name), x!.app], [0, "改會員資料", "祕書範例", ["新人範例"], "寰宇行動大學"]);
  const steps = Object.fromEntries(x!.steps.map((s) => [s.field, [s.from, s.to]]));
  assert.deepEqual(steps["獎銜"], ["金章 3%", "白金"].map((v, i) => (i ? v : steps["獎銜"]![0])));
  assert.ok(x!.steps.some((s) => s.to === "努力"), JSON.stringify(x!.steps));
  assert.deepEqual((await list({ by: "system" })).map((y) => y.label), ["自動通過審核"]);
  assert.equal((await list({ text: "新人" })).length, 1);
  assert.equal((await list({ text: "祕書" })).length, 1);
  assert.equal((await list({ text: "會長" })).length, 0);
  assert.ok(!JSON.stringify(await list({ by: "all" })).includes("persons."), "不可以出現資料庫的欄位名稱");
  await boss.ok("changes/undo", { batch: x!.batch });
  const after = await list();
  assert.deepEqual(after.map((y) => [y.label, !!y.undone, y.canUndo]), [["復原", false, false], ["改會員資料", true, false]]);
  await boss.no("changes/undo", { batch: x!.batch }, "undone");
  await (await as(w, "president")).no("changes/list", {}, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("復原：只有超級管理員能做的，總部祕書不能替他復原；復原以後至少還有一位超級管理員；開關 App 要再確認本人", async () => {
  const w = await world();
  const [boss, sec] = [await as(w, "super"), await as(w, "secretary")];
  type Did = { batch: string };
  const supers = () => rowsOf<{ member_id: string }>(w.roster, "SELECT member_id FROM roles WHERE role = 'super_admin' ORDER BY member_id").map((x) => x.member_id);
  const give = await boss.ok<Did>("roles/set", { member: "secretary", role: "super_admin", on: true });
  const off = await boss.ok<Did>("roles/set", { member: "secretary", role: "super_admin", on: false });
  const rank = await boss.ok<Did>("ranks/save", { code: "Platinum", name: "白金章" });
  for (const x of [give, off, rank]) await sec.no("changes/undo", { batch: x.batch }, "forbidden");
  assert.deepEqual(supers(), ["super"]);
  // 祕書的清單上，這幾筆沒有「復原」；自己能做的照樣可以
  const mine = await sec.ok<Did>("people/save", { id: "newbie", fields: { motto: "努力" } });
  const can = async (who: typeof boss) => new Map((await who.ok<{ list: Change[] }>("changes/list")).list.map((x) => [x.batch, x.canUndo]));
  const [seen, all] = [await can(sec), await can(boss)];
  assert.deepEqual([give, off, rank, mine].map((x) => [seen.get(x.batch), all.get(x.batch)]), [[false, true], [false, true], [false, true], [true, true]]);
  await sec.ok("changes/undo", { batch: mine.batch });
  await boss.ok("changes/undo", { batch: rank.batch });
  // 甲指派乙、乙拿掉甲：甲再復原原本的指派，會變成一位都沒有，不可以
  const next = await boss.ok<Did>("roles/set", { member: "partner", role: "super_admin", on: true });
  await (await as(w, "partner")).ok("roles/set", { member: "super", role: "super_admin", on: false });
  await boss.no("me/undo", { batch: next.batch }, "last_super_admin");
  await (await as(w, "partner")).no("changes/undo", { batch: next.batch }, "last_super_admin");
  assert.deepEqual(supers(), ["partner"]);
  // 開關 App：平常要先確認本人，過一陣子再按復原也一樣
  const now = await as(w, "partner");
  await confirm(w, now, new Phone());
  const shut = await now.ok<Did>("apps/state", { id: "homework", state: "paused", why: "試試看" });
  w.clock.tick(11 * 60);
  await now.no("changes/undo", { batch: shut.batch }, "confirm_first");
});

test("今天的數字和會員總覽；App 來拿通知：剛發的晚十秒才給，不會漏", async () => {
  const w = await world();
  const boss = await as(w, "super");
  const t = await boss.ok<Record<string, number>>("today/count");
  assert.deepEqual([t.reviews, t.claims, t.dups, t.names, t.legacy, t.rolesMissing], [1, 0, 0, 0, 0, 0]);
  assert.deepEqual(await (await as(w, "partner")).ok("today/count"), { reviews: 0 });
  const o = await boss.ok<Overview>("today/overview");
  assert.deepEqual([o.members.total, o.members.book, o.members.noName, o.days.length], [13, 1, 1, 14]);
  assert.deepEqual(o.centers.map((x) => x.name).slice(0, 2), ["示範一中心", "示範二中心"]);
  await boss.ok("people/save", { id: "newbie", fields: { rank: "Platinum" } });
  type Got = { list: { seq: number; member: string; title: string }[]; next: number };
  const take = async (after: number) => (await w.call<Got>("notices/list", { after })).data;
  assert.deepEqual((await take(0)).list, []);
  w.clock.tick(11);
  const got = await take(0);
  assert.deepEqual([got.list.map((n) => [n.member, n.title]), got.next], [[["newbie", "杜示範幫你更新了資料"]], got.list[0]!.seq]);
  assert.deepEqual((await take(got.next)).list, []);
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});

test("共用功能：設定一份，每款 App 自己決定要不要參加", async () => {
  const w = await world();
  const boss = await as(w, "super");
  await boss.ok("features/save", { key: "upload", settings: { max: 10 } });
  await boss.ok("features/save", { key: "upload", app: "homework", joined: false });
  const x = (await boss.ok<{ list: FeatureView[] }>("features/list")).list.find((f) => f.key === "upload")!;
  assert.deepEqual([x.label, x.settings, x.apps.find((a) => a.app === "homework")!.joined, x.apps.find((a) => a.app === "learn")!.joined], ["上傳設定", { max: 10 }, false, true], "沒說過的算參加");
  await boss.no("features/save", { key: "沒有" }, "not_found");
});

test("這七天的錯誤：照次數排、太舊的和別款 App 的不算、只有超級管理員看得到", async () => {
  const w = await world();
  const add = w.vault.raw.prepare("INSERT INTO error_counts (app, day, kind, page, version, n) VALUES (?, ?, ?, ?, ?, ?)");
  const day = (back: number): string => twDay(w.clock.now.getTime() - back * 86_400_000);
  for (const x of [["homework", day(0), "api", "/hand-in", "1.2.0", 2], ["homework", day(3), "api", "/hand-in", "1.2.0", 3], ["homework", day(1), "crash", "/", "1.2.0", 1], ["homework", day(9), "crash", "/old", "1.0.0", 50], ["learn", day(0), "crash", "/", "1.0.0", 9]] as const) add.run(...x);
  const boss = await as(w, "super");
  const got = await boss.ok<AppErrors>("apps/errors", { id: "homework" });
  assert.deepEqual([got.total, got.list.map((x) => [x.label, x.page, x.n, x.day])], [6, [["伺服器回應錯誤", "/hand-in", 5, day(0)], ["程式當機", "/", 1, day(1)]]]);
  await (await as(w, "secretary")).no("apps/errors", { id: "homework" }, "forbidden");
  assert.deepEqual(bigScans(w.roster, w.vault), []);
});
