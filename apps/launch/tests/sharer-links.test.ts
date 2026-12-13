import assert from "node:assert/strict";
import { test } from "node:test";
import { nameKey, sharerCourseIds, sharerIndex } from "../src/core/sharers.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("分享者綁定：名字去空白比對、主分享者與其他分享者都算、本人分享過的課程（杜杜龍 2026-12-06）", async () => {
  assert.equal(nameKey(" 余 鴻 "), "余鴻");
  const db = createTestDb();
  const c = (await db.prepare("SELECT id FROM courses LIMIT 1").first<{ id: string }>())?.id;
  assert.ok(c, "測試資料庫要有課程");
  const l = (await db.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 2").bind(c).all<{ id: string }>()).results;
  assert.ok(l.length >= 2);
  await db.prepare("UPDATE lessons SET sharer = '余 鴻' WHERE id = ?").bind(l[0]!.id).run();
  await db.prepare("UPDATE lessons SET sharer = '', extra_sharers = ? WHERE id = ?").bind(JSON.stringify([{ name: "洪穎淳", rank: "", title: "" }]), l[1]!.id).run();
  const idx = await sharerIndex(db);
  assert.equal(idx.get("余鴻")?.lessons, 1);
  assert.ok(idx.get("洪穎淳")?.courses.has(c));
  assert.equal((await sharerCourseIds(db, "sub-x")).size, 0); // 沒綁定＝空
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('余鴻', '余鴻', 'sub-x', 'Hong yu')").run();
  assert.ok((await sharerCourseIds(db, "sub-x")).has(c));
  assert.equal((await sharerCourseIds(db, "sub-y")).size, 0); // 別人不受影響
});

test("分享者姓名關聯詞：其他分享者、已綁定的名字都要出現，已綁定排最前（杜杜龍 2026-12-05）", async () => {
  const { sharerNameHints } = await import("../src/core/sharers.ts");
  const db = createTestDb();
  const l = (await db.prepare("SELECT id FROM lessons WHERE kind <> 'section' LIMIT 2").all<{ id: string }>()).results;
  assert.ok(l.length >= 2);
  await db.prepare("UPDATE lessons SET sharer = '關聯甲' WHERE id = ?").bind(l[0]!.id).run();
  await db.prepare("UPDATE lessons SET extra_sharers = ? WHERE id = ?").bind(JSON.stringify([{ name: "關聯乙", rank: "", title: "" }]), l[1]!.id).run();
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('關聯丙', '關聯丙', 'sub-z', 'Z')").run();
  const hints = await sharerNameHints(db, {} as never, "關聯"); // 測試沒有中央：人名簿讀不到就只用本地名字
  assert.equal(hints[0], "關聯丙"); // 只有綁定紀錄（教材還沒存）也要出現，且已綁定排最前
  assert.ok(hints.includes("關聯甲"));
  assert.ok(hints.includes("關聯乙")); // 其他分享者
  // 英文不分大小寫（杜杜龍 2026-12-13：打 renee 要找到「謝婉如Renee」）
  await db.prepare("UPDATE lessons SET sharer = '謝婉如Renee' WHERE id = ?").bind(l[0]!.id).run();
  assert.ok((await sharerNameHints(db, {} as never, "renee")).includes("謝婉如Renee"));
  assert.ok((await sharerNameHints(db, {} as never, "RENEE")).includes("謝婉如Renee"));
});

test("挑會員排序：本名完全相同 → 本名包含 → 暱稱完全相同 → 暱稱包含（杜杜龍 2026-12-05）", async () => {
  const { rankMemberHits } = await import("../src/routes/recipes.ts");
  const list = [
    { name: "馬文修的朋友", legalName: "" },
    { name: "阿修", legalName: "馬文修" },
    { name: "馬文修", legalName: "王小明" },
    { name: "小馬", legalName: "馬文修二" },
  ];
  assert.deepEqual(rankMemberHits(list, "馬文修").map((x) => x.name), ["阿修", "小馬", "馬文修", "馬文修的朋友"]);
});

test("會員個人頁 /people：分享者教材（綁定名字也算）、學員資料、訪客可看（杜杜龍 2026-12-06）", async () => {
  const { handleApi } = await import("../src/api.ts");
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (path: string, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }), env);
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  const login = async (sub: string) => ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token;
  const admin = await login("demo-admin");
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('pc1', '人物課', 'published', 'all')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer) VALUES ('pl1', 'pc1', 0, '人物章', 'material', 'youtube', '人物甲')").run();
  assert.equal((await call("/people?name=人物甲")).status, 200, "訪客也可以看個人頁（杜杜龍 2026-12-12）");
  const r = await call("/people?name=%E4%BA%BA%E7%89%A9%E7%94%B2", admin);
  assert.equal(r.status, 200);
  assert.equal(r.data.sharer.lessons.length, 1);
  assert.equal(r.data.learner, null); // 沒綁定會員：只有分享者分頁
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name) VALUES ('人物甲', '人物甲', 'sub-p', 'P')").run();
  const b = await call("/people?sub=sub-p", admin);
  assert.equal(b.data.sharer.lessons.length, 1);
  assert.ok(Array.isArray(b.data.learner.completed));
  // 未綁定的分享者臨時網址：speaker＋7 位數字；綁定後舊網址仍可用、改看會員。
  const c2 = (await call("/people?name=%E4%BA%BA%E7%89%A9%E7%94%B2", admin)).data;
  const tc = (await db.prepare("SELECT code FROM sharer_codes WHERE name_key = '人物甲'").first<{ code: string }>())?.code;
  assert.ok(tc && /^speaker\d{2}$/.test(tc));
  assert.equal(c2.code, tc); // 中央沒給編號時，繼續用臨時網址
  const viaCode = await call(`/people?code=${tc}`, admin);
  assert.equal(viaCode.status, 200);
  assert.equal(viaCode.data.sub, "sub-p");
  assert.equal((await call("/people?code=speaker0000000", admin)).status, 404);
  const none = await call("/people?name=%E6%B2%92%E6%9C%89%E9%80%99%E4%BA%BA", admin);
  assert.equal(none.data.sharer, null);
});

test("公開網址代碼：格式不對不呼叫中央、沒設定金鑰回空（杜杜龍 2026-12-06）", async () => {
  const { resolvePublicCode } = await import("../src/central-lookups.ts");
  assert.deepEqual(await resolvePublicCode("x", "abc"), []);
  assert.deepEqual(await resolvePublicCode(undefined, "TW9475831"), []);
});

test("臨時網址永遠能轉址：分享者改名後，舊的 /speaker 網址轉到新名字（杜杜龍 2026-12-07）", async () => {
  const { handleApi } = await import("../src/api.ts");
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const call = async (path: string, token: string, method = "GET", body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  const admin = ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env)).json()) as { token: string }).token;
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('mc1', '改名課', 'published', 'all')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer) VALUES ('ml1', 'mc1', 0, '改名章', 'material', 'youtube', 'Ruby呂素如')").run();
  const list = (await call("/admin/sharers", admin)).data.sharers as { name: string; code: string; tempCode: string }[];
  const old = list.find((x) => x.name === "Ruby呂素如")!.tempCode;
  assert.ok(/^speaker\d{2}$/.test(old));
  // 改第 1 位分享者的名字（第二次再改一次）：舊網址一路轉到最新名字
  assert.equal((await call("/admin/lessons/ml1", admin, "PATCH", { sharer: "呂素如" })).status, 200);
  assert.equal((await call(`/people?code=${old}`, admin)).data.name, "呂素如");
  assert.equal((await call("/admin/lessons/ml1", admin, "PATCH", { sharer: "呂素如老師" })).status, 200);
  const r = await call(`/people?code=${old}`, admin);
  assert.equal(r.status, 200);
  assert.equal(r.data.name, "呂素如老師");
  assert.equal(r.data.sharer.lessons.length, 1);
  // 新名字自己的臨時網址也照常
  const fresh = ((await call("/admin/sharers", admin)).data.sharers as { name: string; tempCode: string }[]).find((x) => x.name === "呂素如老師")!.tempCode;
  assert.notEqual(fresh, old);
  assert.equal((await call(`/people?code=${fresh}`, admin)).data.name, "呂素如老師");
  // 舊名字又被用回來：舊網址回到原本的名字
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer) VALUES ('ml2', 'mc1', 1, '回來章', 'material', 'youtube', 'Ruby呂素如')").run();
  assert.equal((await call(`/people?code=${old}`, admin)).data.name, "Ruby呂素如");
});
