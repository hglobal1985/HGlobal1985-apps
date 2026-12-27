/**
 * 繳作業、點餐一行都不改：拿它們真的伺服器程式，先接舊會員中心問一輪，搬家以後接新的再問一輪，答案要一模一樣。
 * 接著把兩邊的原始回答逐欄比：不一樣的只能是下面 DIFFERENT 列出來的（都是兩款 App 沒有讀的），
 * 同一份清單也寫在 docs/new/notes/會員中心舊接法.md。
 */
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { type TestContext, test } from "node:test";
import { fakeR2, openD1 } from "../../../packages/devkit/src/index.ts";
import { purge } from "../src/members/leave.ts";
import { sendHooks } from "../src/hooks.ts";
import { HOMEWORK_KEY, NO_OLD, type Phone } from "./old.ts";
import { oldMembers, type OldMembers, type Someone } from "./old-members.ts";
import { as, rowsOf, type World, world } from "./world.ts";

const skip = NO_OLD;
/** 格式對、但沒有這個人。 */
const NOBODY = "01a00000-0000-7000-8000-000000000000";
type Ask = (path: string, init?: RequestInit) => Promise<Response>;
type Fn = (...a: unknown[]) => Promise<unknown>;
/** 每次載入都是全新的一份：App 記在記憶體裡的答案不會帶到下一輪。 */
let copy = 0;
const load = async (path: string): Promise<Record<string, Fn>> => (await import(`${new URL(`../../${path}`, import.meta.url).href}?copy=${(copy += 1)}`)) as Record<string, Fn>;
const plain = (v: unknown): unknown => (v instanceof Map ? Object.fromEntries([...v].map(([k, x]) => [k, plain(x)])) : v instanceof Set ? [...v] : v);

/** 兩款 App 的伺服器程式對每一位會員問得到的全部答案。 */
async function answers(open: Ask, people: OldMembers["people"], on: (p: Phone) => Phone): Promise<Record<string, unknown>> {
  const [hw, join] = [await load("homework-api/src/central.ts"), await load("hglobal-join/src/central.ts")];
  hw.setCentralFetch!(open);
  join.setCentralFetch!(open);
  const out: Record<string, unknown> = {};
  const list = Object.entries(people) as [string, Someone][];
  const ids = list.map(([, x]) => x.id);
  for (const [name, x] of list) {
    const t = (await on(x.homework).refresh()).access_token;
    const say = async (what: string, v: Promise<unknown>) => void (out[`繳作業 ${name} ${what}`] = plain(await v));
    await say("短期憑證是誰", hw.verifyAccessToken!(t));
    await say("名字頭像", hw.ownProfile!(x.id, t));
    await say("國家", hw.ownCountry!(x.id, t));
    await say("我的頁", hw.ownAmwayInfo!(x.id, t));
    await say("獎銜名稱", hw.ownRankLabel!(x.id, t));
    await say("獎銜代碼", hw.ownRankCode!(x.id, t));
    await say("鑽石以上", hw.diamondUpCodes!(t));
    await say("中心清單", hw.centerList!(t));
    await say("超級管理員", hw.isSuperAdmin!(x.id, t, true));
    await say("別人看他的國旗", hw.memberCountry!(HOMEWORK_KEY, x.id));
    const j = (await on(x.join).refresh()).access_token;
    const who = await join.memberOf!(new Request("https://join.hglobal1985.com/", { headers: { authorization: `Bearer ${j}` } }), {});
    out[`點餐 ${name} 是誰`] = (who as { sub: string }).sub;
    out[`點餐 ${name} 超級管理員`] = await join.isSuper!({}, who);
    out[`點餐 ${name} 本名`] = await join.legalNameOf!(who);
  }
  out["繳作業 名片"] = plain(await hw.memberCardInfos!(HOMEWORK_KEY, [...ids, NOBODY]));
  out["繳作業 信箱"] = plain(await hw.lookupContactEmails!(HOMEWORK_KEY, [...ids, NOBODY], "course_notice"));
  out["繳作業 信箱（沒登記的用途）"] = plain(await hw.lookupContactEmails!(HOMEWORK_KEY, ids, "marketing"));
  out["繳作業 備份設定"] = await hw.fetchEcoBackupConfig!();
  return out;
}

/** 舊的、新的兩個會員中心，同一批人、同一個時間。App 的程式自己看時鐘，所以時鐘也要撥到那一天。 */
async function both(t: TestContext): Promise<{ old: OldMembers; w: World; first: Record<string, unknown> }> {
  const old = await oldMembers();
  t.mock.timers.enable({ apis: ["Date"], now: old.clock.now });
  const first = await answers(old.open, old.people, (p) => p);
  return { old, w: await old.move(), first };
}

test("繳作業、點餐的伺服器程式：接新的會員中心，每一位會員的每一個答案都和以前一樣", { skip }, async (t) => {
  const { old, w, first } = await both(t);
  const next = await answers(w.open, old.people, (p) => p.on(w.open));
  assert.equal(first["繳作業 lin 超級管理員"], true, "測試資料有真的問到東西");
  assert.deepEqual((first["繳作業 名片"] as Record<string, unknown>)[old.people.lin.id], { rank: "鑽石", center: "示範一中心", code: "Diamond" });
  for (const k of Object.keys(first)) assert.deepEqual(next[k], first[k], k);
  old.end();
});

test("繳作業的伺服器收得到新會員中心的通知：改資料會重讀名字；刪除帳號先不說（回來才接得上），永久清除那一刻才把他的東西全部刪掉", async (t) => {
  const w = await world();
  t.mock.timers.enable({ apis: ["Date"], now: w.clock.now });
  const { webhook } = await load("homework-api/src/api.ts");
  const DB = openD1({ folders: [new URL("../../homework-api/migrations", import.meta.url).pathname], foreignKeys: false });
  const secret = createHmac("sha256", "webhook-key").update("webhook:homework:1").digest("base64url");
  // 會員中心送出去的，原封不動交給繳作業真的收件程式
  w.deps.fetch = async (url, init) => (await webhook!(new Request(String(url), init), { DB, FILES: fakeR2(), CENTRAL_WEBHOOK_SECRET: secret })) as Response;
  w.roster.raw.prepare("INSERT INTO app_members (member_id, app, first_at, last_at) VALUES ('newbie', 'homework', '2026-12-01', '2026-12-01')").run();
  w.roster.raw.prepare("UPDATE apps SET fields_json = '[\"legal_name\"]' WHERE id = 'homework'").run();
  DB.raw.prepare("INSERT INTO people (member_id, display_name) VALUES ('newbie', '新人範例')").run();
  const send = async () => {
    w.clock.tick(61);
    t.mock.timers.setTime(w.clock.now.getTime());
    return sendHooks(w.ctx());
  };
  await (await as(w, "newbie")).ok("me/save", { fields: { legal_name: "新人改名" } });
  assert.deepEqual(await send(), { sent: 1, failed: 0 });
  assert.deepEqual(rowsOf(DB, "SELECT member_id, stale FROM people"), [{ member_id: "newbie", stale: 1 }]);
  await (await as(w, "newbie", "homework")).ok("me/delete", { ok: "ok" });
  assert.deepEqual(await send(), { sent: 0, failed: 0 });
  assert.equal(rowsOf(DB, "SELECT member_id FROM people").length, 1);
  await purge(w.ctx(), "newbie", { by: null, app: null });
  assert.deepEqual(await send(), { sent: 1, failed: 0 });
  assert.deepEqual(rowsOf(DB, "SELECT member_id FROM people"), []);
});
