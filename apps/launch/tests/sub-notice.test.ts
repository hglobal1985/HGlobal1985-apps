import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Notice } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-23：「訂閱和被訂閱，都要在站內的聊天訊息裡面通知雙方」。
function setup() {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const subNotes = async (token: string) => (await call<Notice[]>("GET", "/notifications", { token })).data.filter((n) => n.type === "sub_ok" || n.type === "sub_new").map((n) => [n.type, n.title, n.body, n.link] as const);
  const clear = () => db.prepare("DELETE FROM notifications").run();
  const contact = (sub: string, admin = 0, president: string | null = null) =>
    db.prepare("INSERT INTO member_contacts (member_sub, is_admin, president_center_key) VALUES (?, ?, ?) ON CONFLICT(member_sub) DO UPDATE SET is_admin = excluded.is_admin, president_center_key = excluded.president_center_key").bind(sub, admin, president).run();
  return { db, call, login, subNotes, clear, contact };
}

test("訂閱會員頻道：雙方在聊天各收到一則；取消再訂閱不重複；同一天多位訂閱者併成一則；自己訂閱自己不通知", async () => {
  const { db, call, login, subNotes } = setup();
  const [desk, student, silver] = await Promise.all([login("demo-desk"), login("demo-student"), login("demo-silver")]);
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, visibility) VALUES ('demo-student', '小學生', 'public')").run();
  await db.batch(["demo-desk", "demo-student", "demo-silver"].map((s, i) => db.prepare("INSERT INTO member_profiles (sub, name) VALUES (?, ?) ON CONFLICT(sub) DO UPDATE SET name = excluded.name").bind(s, ["王小櫃", "小學生", "銀小姐"][i])));
  const press = (token: string) => call<{ subscribed: boolean }>("POST", "/channel/demo-student/subscribe", { token });

  assert.equal((await press(student)).data.subscribed, true);
  assert.equal((await press(student)).data.subscribed, false);
  assert.deepEqual(await subNotes(student), [], "自己訂閱自己不通知");

  assert.equal((await press(desk)).data.subscribed, true);
  assert.deepEqual(await subNotes(desk), [["sub_ok", "你訂閱了「小學生」的頻道", "這個頻道有新內容時，會在這裡通知你。", "/people?sub=demo-student"]]);
  assert.deepEqual(await subNotes(student), [["sub_new", "你的頻道有新的訂閱者", "王小櫃", "/learning?subs=1"]]);
  // 訂閱的人手機不響（自己剛按的），被訂閱的一方手機會響
  const pushed = (await db.prepare("SELECT type, pushed FROM notifications WHERE type LIKE 'sub_%' ORDER BY type").all<{ type: string; pushed: number }>()).results.map((r) => [r.type, r.pushed]);
  assert.deepEqual(pushed, [["sub_new", 0], ["sub_ok", 1]]);

  // 取消、再訂閱：兩邊都不再通知
  await press(desk);
  assert.equal((await press(desk)).data.subscribed, true);
  assert.equal((await subNotes(desk)).length, 1);
  assert.deepEqual(await subNotes(student), [["sub_new", "你的頻道有新的訂閱者", "王小櫃", "/learning?subs=1"]]);

  // 同一天第二位訂閱者：併進同一則，標題寫幾位
  await press(silver);
  assert.deepEqual(await subNotes(student), [["sub_new", "你的頻道有新的訂閱者（2 位）", "王小櫃、銀小姐", "/learning?subs=1"]]);
});

test("訂閱中心：通知會長；沒有會長通知小編；都沒有通知總部；負責人自己訂閱不通知自己", async () => {
  const { db, call, login, subNotes, clear, contact } = setup();
  const [desk, student, silver, admin] = await Promise.all([login("demo-desk"), login("demo-student"), login("demo-silver"), login("demo-admin")]);
  await contact("demo-admin", 1);
  const press = (token: string, center = "測試中心 999") => call<{ subscribed: boolean }>("POST", "/center-subscription", { token, body: { center } });

  await press(desk);
  assert.deepEqual((await subNotes(desk)).map((n) => n[1]), ["你訂閱了「測試中心」"]);
  assert.deepEqual((await subNotes(admin)).map((n) => [n[1], n[3]]), [["「測試中心」有新的訂閱者", `/courses?center=${encodeURIComponent("測試中心 999")}`]], "沒有會長也沒有小編＝總部");

  await clear();
  await db.prepare("INSERT INTO course_editors (center_key, center_label, member_sub, member_name, can_create, can_edit_others, can_delete_others, added_by_sub) VALUES ('測試中心 999', '測試中心 999', 'demo-silver', '銀小姐', 1, 0, 0, 'demo-admin')").run();
  await press(student);
  assert.equal((await subNotes(silver)).length, 1, "沒有會長＝小編");
  assert.deepEqual(await subNotes(admin), []);

  await clear();
  await contact("demo-president", 0, "測試中心 999");
  const president = await login("demo-president");
  await contact("demo-president", 0, "測試中心 999");
  await press(silver);
  assert.deepEqual((await subNotes(president)).map((n) => n[0]), ["sub_new"], "有會長＝會長");
  assert.deepEqual((await subNotes(admin)).concat(await subNotes(desk)), []);

  await clear();
  await press(president);
  assert.deepEqual((await subNotes(president)).map((n) => n[0]), ["sub_ok"], "負責人自己訂閱：只有「你訂閱了」");
  assert.deepEqual(await subNotes(admin), [], "負責人就是自己時，不改通知總部");
});

test("訂閱系列、課程、教材清單：通知建立的人；沒有建立者通知總部；亂打的系列名稱不通知任何人", async () => {
  const { db, call, login, subNotes, clear, contact } = setup();
  const [desk, student, admin] = await Promise.all([login("demo-desk"), login("demo-student"), login("demo-admin")]);
  await contact("demo-admin", 1);
  const add = (id: string, title: string, by: string, isList = 0) => db.prepare("INSERT INTO courses (id, title, series, created_by_sub, is_list, status) VALUES (?, ?, '美力之星', ?, ?, 'published')").bind(id, title, by, isList).run();
  await add("c1", "第一課", "demo-desk");
  await add("c2", "好清單", "", 1);
  await call("POST", "/series-subscription", { token: student, body: { series: "美力之星" } });
  assert.deepEqual((await subNotes(student)).map((n) => [n[1], n[3]]), [["你訂閱了系列「美力之星」", `/series/${encodeURIComponent("美力之星")}`]]);
  assert.deepEqual((await subNotes(desk)).map((n) => n[1]), ["系列「美力之星」有新的訂閱者"]);
  assert.deepEqual(await subNotes(admin), [], "有建立者就不打擾總部");

  await clear();
  await call("POST", "/course-subscription", { token: student, body: { course: "c2" } });
  assert.deepEqual((await subNotes(student)).map((n) => [n[1], n[3]]), [["你訂閱了教材清單「好清單」", "/course/c2"]]);
  assert.deepEqual((await subNotes(admin)).map((n) => n[1]), ["教材清單「好清單」有新的訂閱者"]);

  await clear();
  await call("POST", "/series-subscription", { token: student, body: { series: "亂打的系列" } });
  assert.deepEqual([...(await subNotes(student)), ...(await subNotes(admin)), ...(await subNotes(desk))], []);
});

test("訂閱檔案下載的標籤：通知自己與總部；取消訂閱不通知", async () => {
  const { db, call, login, subNotes, contact } = setup();
  const [student, admin] = await Promise.all([login("demo-student"), login("demo-admin")]);
  await contact("demo-admin", 1);
  await db.prepare("INSERT INTO brand_logos (id, name, logo_key) VALUES ('b9', '測試品牌', 'x.png')").run();
  const on = await call<{ subscribed: boolean }>("POST", "/files/brands/b9/subscribe", { token: student });
  assert.equal(on.data.subscribed, true, JSON.stringify(on.data));
  assert.deepEqual((await subNotes(student)).map((n) => n[1]), ["你訂閱了檔案下載的「測試品牌」"]);
  assert.deepEqual((await subNotes(admin)).map((n) => n[1]), ["檔案下載「測試品牌」有新的訂閱者"]);
  assert.equal((await call<{ subscribed: boolean }>("POST", "/files/brands/b9/subscribe", { token: student })).data.subscribed, false);
  assert.equal((await subNotes(student)).length + (await subNotes(admin)).length, 2);
});
