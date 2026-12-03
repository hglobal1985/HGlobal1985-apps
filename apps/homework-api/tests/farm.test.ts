import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { COSMETICS, DEAL_COUNT, dealsOf, dealPrice } from "../src/contract.ts";
import type { Certificate, FarmView, HousesView, JournalEntry, RankView, ScoreboardView, ShopView, StudentRecords, ShowcaseEntry, Wallet } from "../src/contract.ts";
import type { Env } from "../src/env.ts";
import { createTestDb, memR2 } from "./sqlite-d1.ts";

function setup() {
  const env: Env = { DB: createTestDb(), FILES: memR2(), DEV_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(who: string, method: string, path: string, body?: unknown) => {
    const headers: Record<string, string> = { authorization: `Bearer dev:${who}` };
    if (body !== undefined) headers["content-type"] = "application/json";
    const res = await handleApi(new Request(`https://homework.test/api${path}`, { method, headers, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  return { env, call };
}

test("花園功能：自選小屋、送禮、日誌、任務與金幣、商店、排行、展覽館、證書", async () => {
  const { env, call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const due = new Date(Date.now() + 2 * 86400_000).toISOString();
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂", dueAt: due })).data.id;
  const i1 = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] })).data.id;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  for (const s of ["amy", "bob", "cat"]) assert.equal((await call<{ status: string }>(s, "POST", `/join/${code}`)).data.status, "active");
  const g1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, { name: "第 1 組" })).data.id;
  const g2 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/groups`, { name: "第 2 組" })).data.id;

  // 佈景主題：目前只有「美國總部亞達城」；舊風格（花園手帳、像素花園、水彩藍天、蠟筆塗鴉）已永久刪除，舊資料一律當亞達城
  assert.equal((await call<{ activity: { theme: string } }>("amy", "GET", `/activities/${id}`)).data.activity.theme, "ada", "預設亞達城");
  assert.equal((await call("amy", "PATCH", `/activities/${id}`, { theme: "ada" })).status, 403, "學員不能改佈景主題");
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { theme: "nope" })).status, 400, "沒有這種佈景主題");
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { theme: "pixel" })).status, 400, "舊風格已刪除");
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { theme: "ada" })).status, 200);
  assert.equal((await call<{ theme: string }[]>("amy", "GET", "/home")).data[0].theme, "ada");
  assert.equal((await call<{ theme: string }>("amy", "GET", `/items/${i1}`)).data.theme, "ada");

  // 分組方式設定與自選小屋
  assert.equal((await call("amy", "PATCH", `/activities/${id}`, { groupMode: "self" })).status, 403, "只有管理員能改");
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { groupMode: "nope" })).status, 400);
  assert.equal((await call("admin1", "PATCH", `/activities/${id}`, { groupMode: "self", groupCap: 2 })).status, 200);
  assert.equal((await call("amy", "POST", `/activities/${id}/houses/${g1}/join`)).status, 200);
  assert.equal((await call("bob", "POST", `/activities/${id}/houses/${g1}/join`)).status, 200);
  const full = await call("cat", "POST", `/activities/${id}/houses/${g1}/join`);
  assert.equal(full.status, 400, "住滿了");
  assert.match(String((full.data as { error: { message: string } }).error.message), /住滿/);
  assert.equal((await call("cat", "POST", `/activities/${id}/houses/${g2}/join`)).status, 200);
  assert.equal((await call("amy", "POST", `/activities/${id}/houses/${g2}/join`)).status, 400, "不能自己換小屋");
  const hv = (await call<HousesView>("amy", "GET", `/activities/${id}/houses`)).data;
  assert.equal(hv.myGroupId, g1);
  assert.equal(hv.canPick, false);
  assert.equal(hv.houses.find((h) => h.id === g1)?.full, true);

  // 送禮：同組、每人每天一次
  assert.equal((await call("amy", "POST", `/activities/${id}/gifts`, { to: "bob" })).status, 200);
  assert.equal((await call("amy", "POST", `/activities/${id}/gifts`, { to: "bob" })).status, 429);
  assert.equal((await call("amy", "POST", `/activities/${id}/gifts`, { to: "cat" })).status, 403, "不同小屋不能送");
  assert.equal((await call("amy", "POST", `/activities/${id}/gifts`, { to: "amy" })).status, 400);
  assert.deepEqual((await call<{ sent: string[] }>("amy", "GET", `/activities/${id}/gifts/today`)).data.sent, ["bob"]);
  const notices = (await call<{ title: string }[]>("bob", "GET", "/notices")).data;
  assert.ok(notices.some((x) => x.title.includes("小禮物")));

  // 日誌：送出、收回、再送出、評分
  assert.equal((await call("amy", "POST", `/items/${i1}/entries`, { kind: "text", body: "我的心得" })).status, 200);
  assert.equal((await call("amy", "POST", `/items/${i1}/submit`, {})).status, 200);
  assert.equal((await call("amy", "POST", `/items/${i1}/unsubmit`)).status, 200);
  assert.equal((await call("amy", "POST", `/items/${i1}/submit`, {})).status, 200);
  const sub = (await call<{ submission: { id: string } }[]>("admin1", "GET", `/activities/${id}/queue`)).data[0].submission.id;
  assert.equal((await call("admin1", "POST", `/submissions/${sub}/grade`, { comment: "很棒" })).status, 200);
  const jr = (await call<JournalEntry[]>("amy", "GET", `/items/${i1}/journal`)).data;
  assert.deepEqual(jr.map((j) => j.event).reverse(), ["submit", "unsubmit", "submit", "grade"]);
  assert.equal(jr[0].points, 10);
  assert.equal((await call("cat", "GET", `/submissions/${sub}/journal`)).status, 403, "別組不能看日誌");

  // 任務板與金幣
  let farm = (await call<FarmView>("amy", "GET", `/activities/${id}/farm`)).data;
  assert.equal(farm.coins, 1, "送出一次作業自動 +1");
  assert.equal(farm.tasks.find((t) => t.id === "first_submit")?.done, true);
  assert.equal(farm.tasks.find((t) => t.id === "gift1")?.done, true);
  assert.equal(farm.tasks.find((t) => t.id === "allgraded")?.done, true, "唯一的項目已評分");
  assert.equal((await call("amy", "POST", `/activities/${id}/tasks/ontime3/claim`)).status, 400, "沒達成不能領");
  assert.equal((await call<Wallet>("amy", "POST", `/activities/${id}/tasks/first_submit/claim`)).data.coins, 6);
  assert.equal((await call("amy", "POST", `/activities/${id}/tasks/first_submit/claim`)).status, 400, "只能領一次");
  await call("amy", "POST", `/activities/${id}/tasks/gift1/claim`);
  await call("amy", "POST", `/activities/${id}/tasks/allgraded/claim`);
  farm = (await call<FarmView>("amy", "GET", `/activities/${id}/farm`)).data;
  assert.equal(farm.coins, 34);
  assert.ok(farm.badges.find((b) => b.id === "fruit")?.done);
  // 領金幣不影響成績
  assert.equal((await call<{ total: number }>("amy", "GET", `/activities/${id}`)).data.total, 10);

  // 商店：金幣不夠、買、裝備（小動物只能一隻）、成績不變
  const shop = (await call<ShopView>("amy", "GET", "/farm/shop")).data;
  assert.equal(shop.items.length, COSMETICS.length);
  assert.ok(COSMETICS.length >= 55, "商店至少 55 件（原本 5 件＋新增 50 件）");
  assert.equal(shop.items.filter((x) => x.discount !== null).length, DEAL_COUNT, "每天固定有特價商品");
  assert.ok(shop.items.every((x) => x.discount === null || (x.discount >= 4 && x.discount <= 9)), "特價是 4～9 折");
  assert.equal(shop.canEdit, false, "一般學員不能改價");
  const price = async (sid: string) => (await call<ShopView>("amy", "GET", "/farm/shop")).data.items.find((x) => x.id === sid)!.price;
  const catPrice = await price("pet_cat");
  assert.equal((await call<Wallet>("amy", "POST", "/farm/shop/buy", { id: "pet_cat" })).data.coins, 34 - catPrice, "扣的是畫面上的價格（含特價）");
  assert.equal((await call("amy", "POST", "/farm/shop/buy", { id: "pet_cat" })).status, 400, "不能重複買");
  await env.DB.prepare("INSERT INTO coin_ledger (id, member_id, delta, reason, ref) VALUES ('x0', 'amy', -1000, 'test0', '')").run();
  assert.equal((await call("amy", "POST", "/farm/shop/buy", { id: "pet_bunny" })).status, 400, "金幣不夠");
  await env.DB.prepare("INSERT INTO coin_ledger (id, member_id, delta, reason, ref) VALUES ('x1', 'amy', 1100, 'test', '')").run();
  assert.equal((await call("amy", "POST", "/farm/shop/buy", { id: "pet_bunny" })).status, 200);
  // 超級管理員改價；一般人不行
  assert.equal((await call("amy", "PUT", "/admin/shop/price", { id: "pet_dog", price: 3 })).status, 403);
  assert.equal((await call("admin1", "PUT", "/admin/shop/price", { id: "pet_dog", price: 0 })).status, 400, "價格要 1 以上");
  assert.equal((await call("admin1", "PUT", "/admin/shop/price", { id: "pet_dog", price: 50 })).status, 200);
  const dog = (await call<ShopView>("admin1", "GET", "/farm/shop")).data;
  assert.equal(dog.canEdit, true);
  assert.equal(dog.items.find((x) => x.id === "pet_dog")!.basePrice, 50, "改價後定價是 50");
  await call("admin1", "PUT", "/admin/shop/price", { id: "pet_dog", price: null });
  assert.equal((await call<ShopView>("admin1", "GET", "/farm/shop")).data.items.find((x) => x.id === "pet_dog")!.basePrice, 25, "還原預設定價");
  // 擺設配置：買過的裝飾可以記住位置與大小（位置限制在螢幕內 0～1、大小 0.5～3）；小動物不行
  assert.equal((await call("amy", "PUT", "/farm/layout", { id: "deco_balloon", x: 0.5, y: 0.5, s: 1 })).status, 400, "沒買不能擺");
  assert.equal((await call("amy", "POST", "/farm/shop/buy", { id: "deco_balloon" })).status, 200);
  assert.equal((await call("amy", "PUT", "/farm/layout", { id: "pet_cat", x: 0.5, y: 0.5, s: 1 })).status, 404, "小動物不能擺");
  const lay = (await call<Record<string, { x: number; y: number; s: number }>>("amy", "PUT", "/farm/layout", { id: "deco_balloon", x: 1.7, y: -3, s: 9 })).data;
  assert.deepEqual(lay.deco_balloon, { x: 1, y: 0, s: 3 }, "超出範圍會夾回螢幕內與大小上限");
  assert.deepEqual((await call("amy", "GET", "/farm/layout")).data, lay);
  assert.deepEqual((await call("bob", "GET", "/farm/layout")).data, {}, "別人的配置不受影響");
  await call("amy", "POST", "/farm/shop/equip", { id: "pet_cat" });
  const w = (await call<Wallet>("amy", "POST", "/farm/shop/equip", { id: "pet_bunny" })).data;
  assert.deepEqual(w.equipped.filter((x) => x.startsWith("pet_")), ["pet_bunny"], "換成兔子，貓自動卸下");
  assert.equal((await call("bob", "POST", "/farm/shop/equip", { id: "pet_cat" })).status, 400, "沒買不能裝備");
  assert.equal((await call<{ total: number }>("amy", "GET", `/activities/${id}`)).data.total, 10, "買東西不扣成績");

  // 排行：個人名次預設不顯示
  let rank = (await call<RankView>("bob", "GET", `/activities/${id}/ranking`)).data;
  assert.equal(rank.houses[0].id, g1);
  assert.equal(rank.houses[0].total, 10);
  assert.equal(rank.houses[0].rank, 1);
  assert.equal(rank.houses[0].mine, true);
  assert.equal(rank.houses[0].fundTotal, 2, "兩位組員 × 一個項目");
  assert.equal(rank.houses[0].fundDone, 1);
  assert.equal(rank.personal, null);
  await call("admin1", "PATCH", `/activities/${id}`, { showPersonalRank: true });
  rank = (await call<RankView>("bob", "GET", `/activities/${id}/ranking`)).data;
  assert.equal(rank.personal?.[0].name, "amy");
  assert.ok(rank.personal?.some((p) => p.mine));
  // 排行榜開放給所有人：沒加入這門課的人也看得到（杜杜龍 2026-12-03）
  const outsider = await call<RankView>("zed", "GET", `/activities/${id}/ranking`);
  assert.equal(outsider.status, 200);
  assert.equal(outsider.data.houses[0].mine, false);

  // 展覽館：別組也能看被挑選的作品（不含分數）
  assert.equal((await call("cat", "GET", `/submissions/${sub}`)).status, 403);
  assert.equal((await call("amy", "POST", `/submissions/${sub}/showcase`, {})).status, 403, "只有老師能挑");
  assert.equal((await call("admin1", "POST", `/submissions/${sub}/showcase`, {})).status, 200);
  const view = await call<{ submission: { points: number | null } }>("cat", "GET", `/submissions/${sub}`);
  assert.equal(view.status, 200);
  assert.equal(view.data.submission.points, null, "展覽館不顯示分數");
  const sc = (await call<ShowcaseEntry[]>("cat", "GET", `/activities/${id}/showcase`)).data;
  assert.equal(sc.length, 1);
  assert.equal(sc[0].itemName, "心得");
  await call("admin1", "POST", `/submissions/${sub}/showcase`, { on: false });
  assert.equal((await call("cat", "GET", `/submissions/${sub}`)).status, 403, "取消展出後又看不到");

  // 證書：全部評分後才能領；沒評分的學員要等結束
  const cert = (await call<Certificate>("amy", "GET", `/activities/${id}/certificate`)).data;
  assert.equal(cert.eligible, true);
  assert.equal(cert.total, 34, "證書總成績＝這門課程獲得的金幣（繳交 1＋任務 33）");
  assert.equal(cert.houseName, "第 1 組");
  assert.equal((await call<Certificate>("bob", "GET", `/activities/${id}/certificate`)).data.eligible, false);
  await call("admin1", "PATCH", `/activities/${id}`, { status: "closed" });
  assert.equal((await call<Certificate>("bob", "GET", `/activities/${id}/certificate`)).data.eligible, true);

  // 刪帳號：花園資料一併刪除
  const { deleteMemberData } = await import("../src/api.ts");
  await deleteMemberData(env, "amy");
  assert.equal(Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM coin_ledger WHERE member_id = 'amy'").first<{ n: number }>())?.n), 0);
  assert.equal(Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM gifts WHERE from_member = 'amy'").first<{ n: number }>())?.n), 0);
});

test("老師端成績總表與存草稿：只有老師看得到總表；草稿只存說明與申報數量、不改狀態", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const due = new Date(Date.now() + 2 * 86400_000).toISOString();
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂", dueAt: due })).data.id;
  const i1 = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "心得", mode: "fixed", points: 10, kinds: ["text"] })).data.id;
  const i2 = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "撥筋", mode: "count", per: 2, unit: "人", kinds: ["text"] })).data.id;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  for (const s of ["amy", "bob"]) await call(s, "POST", `/join/${code}`);

  // 存草稿：說明與申報數量存起來，狀態仍是草稿，之後送出不受影響
  const d = await call<{ my: { status: string; note: string; declared: number | null } }>("amy", "POST", `/items/${i2}/draft`, { declared: 3, note: "還沒寫完" });
  assert.equal(d.status, 200);
  assert.equal(d.data.my.status, "draft");
  assert.equal(d.data.my.note, "還沒寫完");
  assert.equal(d.data.my.declared, 3);
  assert.equal((await call("admin1", "POST", `/items/${i2}/draft`, { note: "x" })).status, 200, "老師也能上傳自己的作業（杜杜龍 2026-12-02）");

  await call("amy", "POST", `/items/${i1}/entries`, { kind: "text", body: "我的心得" });
  assert.equal((await call("amy", "POST", `/items/${i1}/submit`, {})).status, 200);
  assert.equal((await call("amy", "POST", `/items/${i1}/draft`, { note: "已送出不能存草稿" })).status, 400);
  const sub = (await call<{ roster: { memberId: string; submissionId: string | null }[] }>("admin1", "GET", `/items/${i1}`)).data.roster!.find((r) => r.memberId === "amy")!;
  assert.equal((await call("admin1", "POST", `/submissions/${sub.submissionId}/grade`, { comment: "好" })).status, 200);

  // 成績總表
  assert.equal((await call("amy", "GET", `/activities/${id}/scoreboard`)).status, 403, "學員看不到總表");
  const sb = (await call<ScoreboardView>("admin1", "GET", `/activities/${id}/scoreboard`)).data;
  assert.equal(sb.lessons.length, 1);
  assert.equal(sb.lessons[0].itemCount, 2);
  assert.equal(sb.rows.length, 2);
  assert.equal(sb.rows[0].name, "amy", "分數高的排前面");
  assert.equal(sb.rows[0].total, 10);
  assert.equal(sb.rows[0].lessons[0].done, 1);
  assert.equal(sb.rows[0].lessons[0].graded, 1);
  assert.equal(sb.rows[1].total, 0);
});

test("老師端進階：全部通過（固定給分／驗收）、學員個人頁", async () => {
  const { call } = setup();
  const { id } = (await call<{ id: string }>("admin1", "POST", "/activities", { title: "美力之星" })).data;
  const due = new Date(Date.now() + 2 * 86400_000).toISOString();
  const l1 = (await call<{ id: string }>("admin1", "POST", `/activities/${id}/lessons`, { title: "第一堂", dueAt: due })).data.id;
  const fixed = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "開營", mode: "fixed", points: 5, kinds: ["text"] })).data.id;
  const score = (await call<{ id: string }>("admin1", "POST", `/lessons/${l1}/items`, { name: "簡報", mode: "score", fullScore: 30, kinds: ["text"] })).data.id;
  const code = (await call<{ activity: { joinCode: string } }>("admin1", "GET", `/activities/${id}`)).data.activity.joinCode;
  await call("admin1", "PATCH", `/activities/${id}`, { status: "open" });
  for (const s of ["amy", "bob"]) {
    await call(s, "POST", `/join/${code}`);
    await call(s, "POST", `/items/${fixed}/entries`, { kind: "text", body: "內容" });
    await call(s, "POST", `/items/${fixed}/submit`, {});
  }
  assert.equal((await call("amy", "POST", `/items/${fixed}/grade-all`, {})).status, 403, "學員不能批次通過");
  assert.equal((await call("admin1", "POST", `/items/${score}/grade-all`, {})).status, 400, "分數制要逐一評");
  const r = await call<{ graded: number }>("admin1", "POST", `/items/${fixed}/grade-all`, {});
  assert.equal(r.data.graded, 2);
  assert.equal((await call<{ graded: number }>("admin1", "POST", `/items/${fixed}/grade-all`, {})).data.graded, 0, "沒有等批改的就是 0");

  const rec = (await call<StudentRecords>("admin1", "GET", `/activities/${id}/members/amy/records`)).data;
  assert.equal(rec.total, 5);
  assert.equal(rec.rows.length, 2);
  assert.equal(rec.rows[0].status, "graded");
  assert.equal(rec.rows[1].status, "none");
  assert.equal((await call("amy", "GET", `/activities/${id}/members/bob/records`)).status, 403, "學員不能看別人的個人頁");
  assert.equal((await call("admin1", "GET", `/activities/${id}/members/nobody/records`)).status, 404);
});

test("商店特價：同一天固定、4～9 折、隔天換一批；價格四捨五入至少 1 枚", () => {
  const ids = COSMETICS.map((x) => x.id);
  const a = dealsOf("2026-12-03", ids);
  assert.equal(a.size, DEAL_COUNT);
  assert.deepEqual([...dealsOf("2026-12-03", ids)], [...a], "同一天結果一樣");
  assert.ok([...a.values()].every((z) => z >= 4 && z <= 9));
  const days = new Set(Array.from({ length: 10 }, (_, i) => [...dealsOf(`2026-12-${10 + i}`, ids).keys()].join()));
  assert.ok(days.size > 5, "每天挑的商品不一樣");
  assert.equal(dealPrice(10, 4), 4);
  assert.equal(dealPrice(1, 4), 1, "至少 1 枚");
  assert.equal(dealPrice(15, 9), 14);
  assert.equal(new Set(ids).size, ids.length, "商品編號不重複");
  assert.ok(COSMETICS.every((x) => x.price >= 6 && x.price <= 45), "全部商品都便宜（6～45 枚）");
  assert.ok(COSMETICS.every((x) => x.id.startsWith(x.kind === "pet" ? "pet_" : "deco_")), "編號前綴對應類型（後花園依前綴判斷小動物與裝飾）");
});
