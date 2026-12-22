import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { isHelpWord, setLineBatchQuiet, setLineFetch } from "../src/line.ts";
import { classifyPoster, savedCard } from "../src/line-actions.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-16：LINE 收回按鈕、課表／EDM 按一下上架、說明、收回期限設定。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys(): string[] } {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: new Uint8Array(v as ArrayBuffer), httpMetadata: o?.httpMetadata }),
    get: async (k: string) => {
      const x = m.get(k);
      return x ? { ...x, size: x.body.byteLength, body: new Response(x.body as unknown as BodyInit).body } : null;
    },
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.body.byteLength, httpMetadata: m.get(k)!.httpMetadata } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys(): string[] };
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 60 }, (_, i) => i)]);
const SECRET = "test-channel-secret";
async function sign(raw: string): Promise<string> {
  const key = await crypto.subtle.importKey("raw", new TextEncoder().encode(SECRET), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  return btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))));
}

test("課表／EDM 判斷、說明關鍵字、收回卡片按鈕", () => {
  const up = new Date("2026-12-16T03:00:00Z");
  assert.deepEqual(classifyPoster("台北中心 1月份課程表", null, up), { kind: "schedule", ym: "2027-01" }, "沒寫年份：12 月傳 1 月課表＝明年");
  assert.deepEqual(classifyPoster("台北中心 11 月 課 表", null, up), { kind: "schedule", ym: "2026-11" });
  assert.deepEqual(classifyPoster("2025年3月 行事曆", null, up), { kind: "schedule", ym: "2025-03" });
  assert.equal(classifyPoster("課程表（沒有月份）", null, up), null, "讀不出月份不問");
  assert.deepEqual(classifyPoster("新竹中心 創業說明會 12月20日 晚上7:30 主講：王大明 鑽石", "2026-12-20", up), { kind: "edm", date: "2026-12-20" });
  assert.equal(classifyPoster("風景照", null, up), null);
  // 相機壓的拍攝時間不算活動日期（杜杜龍 2026-12-16：晚餐照片被當成 EDM）
  const food = "91歲彩鑾姐的晚餐\n1斤脫殼蛤蜊肉\n+九層塔蛋炒麵\n先吃該吃的\n再吃愛吃的\n苗栗縣 2026年11月27日 19:19";
  assert.equal(classifyPoster(food, "2026-11-27", up), null, "拍照時間浮水印不是 EDM");
  assert.equal(classifyPoster("新竹中心 創業說明會 11月20日 晚上7:30 主講：王大明", "2026-11-20", up), null, "活動早就過了不問");
  assert.equal(classifyPoster("今天的晚餐好好吃，12月20日 和家人一起吃飯拍照", "2026-12-20", up), null, "沒有活動字眼不問");
  assert.deepEqual(classifyPoster("與王老師共進晚餐交流\n12/15(二) 5:30\n奕家親餐廳 2F", "2026-12-15", up), { kind: "edm", date: "2026-12-15" });
  for (const t of ["說明", "說明！", "使用說明", "help", "？"]) assert.equal(isHelpWord(t), true, t);
  assert.equal(isHelpWord("請說明一下這個怎麼用好嗎"), false);
  const one = savedCard({ undoId: "u1", count: 1, days: 30, offers: [] });
  assert.match(JSON.stringify(savedCard({ undoId: "u1", count: 2, kinds: ["image", "image"], days: 30, offers: [] })), /"label":"收回2張照片（30天內）"/);
  assert.match(JSON.stringify(one), /"label":"收回1個檔案（30天內）"/);
  const many = savedCard({ undoId: "u1", count: 3, days: 30, offers: [1, 2].map((i) => ({ id: `o${i}`, batch: "b1", item_id: `i${i}`, kind: "edm" as const, center_key: "c", center_label: "台北中心", ym: "", event_date: "2026-12-20", status: "offer", member_sub: "s", line_user_id: "U" })) });
  assert.match(JSON.stringify(many), /全部上架（2 張）.*收回3個檔案（30天內）/);
});

test("LINE 收回與一鍵上架課表：只能本人、可收回、收回後換回原本的課表", async () => {
  const bucket = memR2();
  let aiText = "台北中心 1月份課程表";
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, LINE_CHANNEL_SECRET: SECRET, LINE_CHANNEL_ACCESS_TOKEN: "tok", LINE_BOT_ID: "@testbot", AI: { run: async () => ({ response: JSON.stringify({ text: aiText, event_date: null }) }) } as unknown as Env["AI"] };
  const db = env.DB;
  type Msg = { type: string; text?: string; altText?: string; contents?: unknown; template?: unknown };
  const replies: Msg[][] = [];
  const pushes: string[] = [];
  setLineBatchQuiet(20);
  setLineFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    const u = String(input);
    if (u.includes("/message/reply")) return (replies.push((JSON.parse(String(init?.body)) as { messages: Msg[] }).messages), new Response("{}"));
    if (u.includes("/message/push") || u.includes("/multicast") || u.includes("/broadcast")) return (pushes.push(u), new Response("{}"));
    if (u.includes("/profile/")) return new Response(JSON.stringify({ displayName: "小明" }));
    const mm = /message\/(\w+)\/content/.exec(u);
    if (mm) {
      const body = new Uint8Array([...jpeg, ...new TextEncoder().encode(mm[1]!)]); // 每則訊息內容不同（才不會被當成重複的照片）
      return new Response(body as unknown as BodyInit, { headers: { "content-type": "image/jpeg", "content-length": String(body.byteLength) } });
    }
    return new Response("", { status: 404 });
  }) as typeof fetch);
  const call = async (method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as Record<string, unknown> };
  };
  const hook = async (events: unknown[]) => {
    const raw = JSON.stringify({ destination: "x", events });
    return (await handleApi(new Request("https://learn.test/api/v2/line/webhook", { method: "POST", headers: { "content-type": "application/json", "x-line-signature": await sign(raw) }, body: raw }), env)).status;
  };
  const src = (userId: string) => ({ type: "user", userId });
  const img = (userId: string, id: string) => ({ type: "message", replyToken: `rt-${id}`, source: src(userId), message: { id, type: "image" } });
  const tap = (userId: string, data: string) => ({ type: "postback", replyToken: `rt-pb-${Math.random()}`, source: src(userId), postback: { data } });
  const allBtns = (m: Msg[]) => [...JSON.stringify(m).matchAll(/"label":"([^"]+)","data":"([^"]+)"/g)].map((x) => ({ label: x[1]!, data: x[2]! }));
  const btns = (m: Msg[]) => allBtns(m).filter((b) => !b.data.startsWith("a=lv"));
  const admin = (await call("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token as string;
  await call("PUT", "/admin/ui-config", admin, { app: { lockerMinRank: "Platinum" } });
  await db.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U1', 'demo-student', '小明')").run();

  // 一般會員（沒有上架權限）：存好後只有「收回」
  assert.equal(await hook([img("U1", "m1")]), 200);
  let last = replies.at(-1)!;
  assert.equal(last.length, 2, "文字＋收回卡片");
  assert.equal(last[1]!.type, "flex");
  assert.deepEqual(btns(last).map((b) => b.label), ["收回1張照片（30天內）"]);
  const undo1 = btns(last)[0]!.data;
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM locker_items WHERE owner_sub = 'demo-student'").first<{ n: number }>())!.n, 1);

  // 每一批問「誰看得到」（杜杜龍 2026-12-16）：快速回覆五個按鈕掛在最後一則；先存成「我的團隊」，按了這一批一起改
  assert.deepEqual(allBtns(last).filter((b) => b.data.startsWith("a=lv")).map((b) => b.label), ["公開", "有連結", "團隊", "私密"], "寰宇白金以上是創辦人專屬，不列出");
  assert.ok(!(last[1] as { quickReply?: unknown }).quickReply, "不再用底下橫排的快速回覆（杜杜龍 2026-12-16 方案 A）");
  assert.match(JSON.stringify(last[1]), /"✅ 已上傳成功".*✅ 1 張照片已上傳成功.*你要開放給誰看？/);
  assert.doesNotMatch(JSON.stringify(last[1]), /打開我的儲存櫃|天內可收回|誰看得到？/);
  assert.match(JSON.stringify(last[1]), /小明寶貝|👏|🌟|💪|🔥|🏆|💎|✨|🚀|🎯|🌱|🙌|⚡|🦅|❤️|🌍|🔑|🌈|👑|📚|🧭/, "標題下有讚美鼓勵");
  // 杜杜龍 2026-12-16：卡片不放任何小字（標題下的小字、每個權限的說明）
  assert.doesNotMatch(JSON.stringify(last[1]!.contents), /行動大學所有人|拿到分享連結|上線＋下線|白金級以上的夥伴|只有自己|照片已存進/);
  // 鼓勵語附上連結：只存 1 個＝那個檔案的專屬網址
  assert.match(last[0]!.text!, /^按此開啟檔案 👉 https:\/\/learn\.test\/f\/[a-z0-9]+$/, "純文字只放單一檔案的專屬網址，不放讚美");
  const lvOf = async () => (await db.prepare("SELECT level, level_pending AS p FROM locker_items WHERE owner_sub = 'demo-student'").first<{ level: string; p: number }>())!;
  assert.deepEqual({ ...(await lvOf()) }, { level: "public", p: 0 }, "LINE 傳來的新檔案當下就是公開、不等主人選（杜杜龍 2026-12-21）");
  const pick = allBtns(last).find((b) => b.data.startsWith("a=lv&l=private"))!.data;
  await hook([tap("U2", pick)]);
  assert.match(replies.at(-1)![0]!.text!, /只有傳這些檔案的 LINE 帳號/);
  await hook([tap("U1", pick)]);
  assert.equal(replies.at(-1)![0]!.text!, "🔒 好的，這張照片設成私密了，只有你自己看得到。", "私密不附連結");
  assert.deepEqual({ ...(await lvOf()) }, { level: "private", p: 0 });
  // 選「有連結的人」：回覆附上可以直接分享的連結（帶分享碼）（杜杜龍 2026-12-16）
  await hook([tap("U1", pick.replace("l=private", "l=link"))]);
  assert.match(replies.at(-1)![0]!.text!, /^\S.*(照片|好東西).*👇\nhttps?:\/\/[^\s?]+$/, "可以直接轉貼給朋友的分享語氣＋連結");
  await hook([tap("U1", pick.replace("l=private", "l=team"))]);
  assert.match(replies.at(-1)![0]!.text!, /團隊.*👇\nhttps?:\/\/\S+$/, "團隊：轉貼給團隊夥伴的語氣");
  assert.doesNotMatch(replies.at(-1)![0]!.text!, /\?t=/, "團隊的連結不帶分享碼");
  await hook([tap("U1", pick)]);
  assert.equal(pushes.length, 0, "只用免費的回覆");
  // 創辦人例外（杜杜龍 2026-12-16）：一律不問，直接「寰宇白金以上」
  const { clearFounderMemo } = await import("../src/core/founder.ts");
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES ('founders', '[\"demo-student\"]') ON CONFLICT(key) DO UPDATE SET value = excluded.value").run();
  clearFounderMemo();
  await hook([img("U1", "mf")]);
  const fr = replies.at(-1)!;
  assert.equal(allBtns(fr).some((b) => b.data.startsWith("a=lv")), false, "創辦人不問");
  assert.match(JSON.stringify(fr[1]), /開放給：寰宇白金以上/, "創辦人卡片只顯示固定權限");
  const fItem = (await db.prepare("SELECT id, level, level_pending AS p FROM locker_items WHERE src_ref = 'mf'").first<{ id: string; level: string; p: number }>())!;
  assert.deepEqual([fItem.level, fItem.p], ["platinum", 0]);
  await db.prepare("DELETE FROM locker_items WHERE id = ?").bind(fItem.id).run();
  await db.prepare("DELETE FROM ui_settings WHERE key = 'founders'").run();
  clearFounderMemo();

  // 別人的 LINE 按不行；按「收回」先確認，「確定收回」才刪
  await hook([tap("U2", undo1)]);
  assert.match(replies.at(-1)![0]!.text!, /只有傳這些檔案的 LINE 帳號/);
  await hook([tap("U1", undo1)]);
  assert.equal(replies.at(-1)![0]!.type, "template", "先跳確認");
  const sure = btns(replies.at(-1)!).find((b) => b.label === "確定收回")!.data;
  await hook([tap("U1", sure)]);
  assert.match(replies.at(-1)![0]!.text!, /已收回/);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM locker_items WHERE owner_sub = 'demo-student'").first<{ n: number }>())!.n, 0, "收回＝從儲存櫃刪除");
  await hook([tap("U1", sure)]);
  assert.match(replies.at(-1)![0]!.text!, /已經收回過了/, "連按兩次只做一次");

  // 有台北中心上架權限（打開 App 時記下）：傳課表照片 → 出現「上架成 1 月課表」
  await db.prepare("INSERT INTO member_art_rights (sub, center_key, center_label, can_art, admin, name) VALUES ('demo-student', '台北中心', '台北中心', 1, 0, '測試學員')").run();
  await db.prepare("INSERT INTO center_schedules (center_key, center_label, ym, image_key, edited_by) VALUES ('台北中心', '台北中心', '2027-01', 'schedule/old.jpg', 'demo-admin')").run();
  await bucket.put("schedule/old.jpg", jpeg as never);
  await hook([img("U1", "m2")]);
  last = replies.at(-1)!;
  const pub = btns(last).find((b) => b.label === "上架成 1 月課表");
  assert.ok(pub, JSON.stringify(btns(last)));
  await hook([tap("U2", pub.data)]);
  assert.match(replies.at(-1)![0]!.text!, /只有傳這張照片的 LINE 帳號/);
  await hook([tap("U1", pub.data)]);
  last = replies.at(-1)!;
  assert.match(last[0]!.text!, /^台北中心活動EDM與課表\n\n按此開啟 👉\nhttps?:\/\/\S+$/, "純文字＝和 App 中心頁邀請分享同一個格式（杜杜龍 2026-12-20）");
  assert.match(JSON.stringify(last[1]), /✅ 已上架.*✅ 台北中心 2027 年 1 月課表/, "按鈕卡片寫上架了什麼");
  const row = await db.prepare("SELECT image_key AS k FROM center_schedules WHERE center_key = '台北中心' AND ym = '2027-01'").first<{ k: string }>();
  assert.notEqual(row!.k, "schedule/old.jpg");
  assert.ok(bucket._keys().includes("schedule/old.jpg"), "舊課表先留著，才能收回");
  await hook([tap("U1", pub.data)]);
  assert.match(replies.at(-1)![0]!.text!, /已經上架過了/);

  // 收回上架：換回原本的課表、新圖刪掉
  const undoPub = btns(last).find((b) => b.label === "收回上架（30天內）")!.data;
  await hook([tap("U1", undoPub)]);
  await hook([tap("U1", btns(replies.at(-1)!).find((b) => b.label === "確定收回")!.data)]);
  assert.match(replies.at(-1)![0]!.text!, /已收回：台北中心 2027 年 1 月課表（換回原本的課表）/);
  assert.equal((await db.prepare("SELECT image_key AS k FROM center_schedules WHERE center_key = '台北中心' AND ym = '2027-01'").first<{ k: string }>())!.k, "schedule/old.jpg");
  assert.ok(!bucket._keys().includes(row!.k), "新上架的圖刪掉");

  // 超過收回期限（後台可改天數）
  await call("PUT", "/admin/ui-config", admin, { app: { lineUndoDays: 7 } });
  aiText = "風景照";
  await hook([img("U1", "m3")]);
  const old = btns(replies.at(-1)!).find((b) => b.label === "收回1張照片（7天內）")?.data ?? assert.fail(JSON.stringify(replies.at(-1)));
  await db.prepare("UPDATE line_undo SET created_at = '2020-01-01T00:00:00.000Z'").run();
  await hook([tap("U1", old)]);
  assert.match(replies.at(-1)![0]!.text!, /已經超過 7 天/);

  // App 裡的儲存櫃：照片選「上架成中心課表」（要有那個中心的上架權限、月份要正確）
  const student = (await call("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token as string;
  const m3 = (await db.prepare("SELECT id FROM locker_items WHERE src_ref = 'm3'").first<{ id: string }>())!.id;
  assert.equal((await call("POST", `/locker/items/${m3}/to-schedule`, student, { center: "台北中心", ym: "2027-02" })).status, 403);
  assert.equal((await call("POST", `/locker/items/${m3}/to-schedule`, admin, { center: "台北中心", ym: "2027-13" })).status, 400);
  assert.equal((await call("POST", `/locker/items/${m3}/to-schedule`, admin, { center: "台北中心", ym: "2027-02" })).status, 200);
  assert.ok(await db.prepare("SELECT 1 FROM center_schedules WHERE center_key = '台北中心' AND ym = '2027-02'").first());

  // 說明
  await hook([{ type: "message", replyToken: "rt-h", source: src("U1"), message: { id: "h1", type: "text", text: "說明" } }]);
  assert.match(replies.at(-1)![0]!.text!, /7/, "說明裡帶收回天數");

  // 小編專區（杜杜龍 2026-12-16）：下方選單第三格。沒有管理員身分＝不能用；有＝問 EDM／課表，課表再問月份，接著傳的照片直接上架。
  const say = (u: string, id: string, text: string) => ({ type: "message", replyToken: `rt-${id}`, source: src(u), message: { id, type: "text", text } });
  await db.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U3', 'demo-other', '小華')").run();
  await hook([say("U3", "e0", "小編專區")]);
  assert.match(replies.at(-1)![0]!.text!, /沒有中心或團隊管理員身分，無法使用小編專區/);
  await hook([say("U1", "e1", "小編專區")]);
  const ask = replies.at(-1)!;
  assert.match(JSON.stringify(ask), /✏️ 小編專區 \| 台北中心.*要上傳「台北中心」的？/, "綠色標題加中心名稱");
  const kinds = allBtns(ask).map((b) => b.label);
  assert.deepEqual(kinds, ["活動EDM", "中心課表"]);
  assert.ok(!JSON.stringify(ask).includes("📅"), "圖示不用有日期的");
  await hook([tap("U1", allBtns(ask)[1]!.data)]);
  const months = allBtns(replies.at(-1)!);
  assert.equal(months.length, 3, "上個月、本月、下個月");
  assert.match(months.map((b) => b.label).join(","), /^\d{1,2}月,\d{1,2}月,\d{1,2}月$/);
  assert.match(JSON.stringify(replies.at(-1)), /📋 中心課表 \| 台北中心.*要覆蓋哪一個月？/);
  const ym = /ym=(\d{4}-\d{2})/.exec(months[1]!.data)![1]!;
  await hook([tap("U3", months[1]!.data)]);
  assert.match(replies.at(-1)![0]!.text!, /無法使用小編專區/, "別人按也不行");
  await hook([tap("U1", months[1]!.data)]);
  assert.match(replies.at(-1)![0]!.text!, /請傳 \d{1,2} 月中心課表照片給我/);
  aiText = "風景照";
  await hook([img("U1", "e2")]);
  last = replies.at(-1)!;
  assert.match(last[0]!.text!, /^台北中心活動EDM與課表\n\n按此開啟 👉\n/);
  assert.match(JSON.stringify(last[1]), new RegExp(`✅ 已上架 \\| 台北中心.*台北中心 ${Number(ym.slice(0, 4))} 年 ${Number(ym.slice(5))} 月課表`));
  assert.ok(await db.prepare("SELECT 1 FROM center_schedules WHERE center_key = '台北中心' AND ym = ?").bind(ym).first(), "直接覆蓋選好的月份");
  // 上架完就結束：再傳一張回到一般儲存櫃回覆
  await hook([img("U1", "e3")]);
  assert.match(replies.at(-1)![0]!.text!, /按此開啟檔案/);
  // EDM
  await hook([tap("U1", "a=ed&k=edm")]);
  assert.match(replies.at(-1)![0]!.text!, /請傳活動EDM照片給我/);
  await hook([img("U1", "e4")]);
  assert.match(JSON.stringify(replies.at(-1)![1]), /✅ 已上架.*台北中心 EDM/);
  assert.ok(await db.prepare("SELECT 1 FROM cover_media WHERE center_key = '台北中心' AND scope = 'edm'").first(), "放進中心 EDM");
  assert.deepEqual(pushes, [], "完全不用推播");
});

test("重複的課表／EDM 說清楚是和哪一張同一張（杜杜龍 2026-12-16）", async () => {
  const { duplicateTextFor } = await import("../src/core/locker.ts");
  const db = createTestDb();
  const ins = (id: string, kind: string, ym: string, ev: string | null, status: string) =>
    db.prepare("INSERT INTO line_offers (id, batch, line_user_id, member_sub, item_id, kind, center_key, center_label, ym, event_date, status) VALUES (?, 'b', 'U1', 's', ?, ?, 'k', '桃園中心', ?, ?, ?)").bind(id + kind, id, kind, ym, ev, status).run();
  await ins("i1", "schedule", "2026-12", null, "done");
  await ins("i2", "edm", "", "2026-12-20", "offer");
  assert.equal(await duplicateTextFor(db, "image", { id: "i1", name: "LINE照片_1.avif" }), "這張課表和「桃園中心 2026 年 12 月課表」是同一張，所以不重複存。");
  assert.equal(await duplicateTextFor(db, "image", { id: "i2", name: "x" }), "這張 EDM 和「桃園中心 EDM（活動 12/20）」是同一張，所以不重複存。");
  assert.match(await duplicateTextFor(db, "image", { id: "i3", name: "LINE照片_3.avif" }), /這個照片已經存過了（「LINE照片_3\.avif」）/);
});

test("寰宇創辦人（王儷凱老師）的儲存櫃：App 上傳、新增連結一律寰宇白金以上，前端送什麼都不能改（杜杜龍 2026-12-16 永久）", async () => {
  const { lockerNewLevel, clearFounderMemo: clear } = await import("../src/core/founder.ts");
  const db = createTestDb();
  await db.prepare("INSERT INTO ui_settings (key, value) VALUES ('founders', '[\"m_founder\"]')").run();
  clear();
  assert.equal(await lockerNewLevel(db, "m_founder", "public"), "platinum");
  assert.equal(await lockerNewLevel(db, "m_founder", undefined), "platinum");
  assert.equal(await lockerNewLevel(db, "m_other", "public"), "public");
  assert.equal(await lockerNewLevel(db, "m_other", "壞值"), "public", "一般會員沒選＝預設公開（杜杜龍 2026-12-21）；創辦人仍固定白金以上");
  clear();
});

test("儲存櫃權限名稱可自訂、白金用徽章圖（杜杜龍 2026-12-16）", async () => {
  const { lockerLevelLabels } = await import("../src/contract/locker.ts");
  const L = lockerLevelLabels({ team: "我的夥伴", public: "  " });
  assert.equal(L.team.title, "我的夥伴");
  assert.equal(L.public.title, "公開", "空白＝預設");
  const card = JSON.stringify(savedCard({ undoId: "u1", count: 1, days: 30, offers: [], level: "ask", labels: L, platinumBadge: "https://id.test/platinum.png" }));
  assert.match(card, /"text":"我的夥伴"/);
  assert.doesNotMatch(card, /✓|#E6F2EA/, "四個按鈕一樣、不打勾不框預設");
  assert.doesNotMatch(card, /寰宇白金以上/, "白金不列出");
  const fixed = JSON.stringify(savedCard({ undoId: "u1", count: 1, days: 30, offers: [], level: "platinum", labels: L, platinumBadge: "https://id.test/platinum.png" }));
  assert.match(fixed, /"type":"image","url":"https:\/\/id\.test\/platinum\.png"/, "創辦人固定權限那行用白金徽章圖");
});

test("LINE「容量統計」：各類檔案、總容量、剩餘、容量來源（杜杜龍 2026-12-16）", async () => {
  const { isQuotaWord, quotaStatsText } = await import("../src/line-quota.ts");
  assert.equal(isQuotaWord("容量統計"), true);
  assert.equal(isQuotaWord("我想問容量統計怎麼看"), false);
  const db = createTestDb();
  const env = { DB: db } as unknown as Env;
  await db.prepare("INSERT INTO locker_quota_overrides (member_sub, gb) VALUES ('m1', 2)").run();
  const add = (id: string, kind: string, mime: string, bytes: number) => db.prepare("INSERT INTO locker_items (id, owner_sub, kind, name, mime, bytes) VALUES (?, 'm1', ?, ?, ?, ?)").bind(id, kind, id, mime, bytes).run();
  await add("a", "image", "image/jpeg", 512 * 1024 ** 2);
  await add("b", "file", "audio/mp4", 10 * 1024 ** 2);
  await add("c", "link", "", 0);
  const t = await quotaStatsText(env, db, "m1", "建龍寶貝");
  assert.match(t, /📊 建龍寶貝的雲端\n/);
  assert.match(t, /📸 照片\n1張｜512MB｜25%/);
  assert.match(t, /🎵 音檔\n1個｜10MB/);
  assert.match(t, /🔗 連結 1 個\n/);
  assert.match(t, /====容量總計====\n💾 總容量2GB\n📦 已使用522MB（25%）\n✨ 剩餘1.5GB/);
  assert.match(t, /====容量來源====\n🏅 獎銜\n.+｜0GB\n⭐ 年資\n0年｜0GB\n🎁 加碼容量\n特別指定 2GB/);
  const { nextRankCheer } = await import("../src/line-quota.ts");
  assert.match(nextRankCheer("藍寶石", { more: "20GB", after: "61GB" }), /「藍寶石」，.*20GB.*61GB/);
  assert.match(nextRankCheer("鑽石", null), /「鑽石」，.*不限/);
});

test("儲存櫃設定：新檔案預設誰看得到（LINE、手動上傳各一個；杜杜龍 2026-12-22）", async () => {
  const { lockerDefault, saveLockerDefault, readLockerDefault } = await import("../src/core/locker.ts");
  const db = createTestDb();
  await db.prepare("INSERT INTO lockers (owner_sub, owner_name, slug, link_token, invite_token) VALUES ('m1', '小明', 'm1', 'a', 'b')").run();
  assert.equal(await lockerDefault(db, "m1", "line"), null, "沒設定");
  await saveLockerDefault(db, "m1", "line", { level: "team" });
  await saveLockerDefault(db, "m1", "upload", { level: "custom", rule: { sameCenter: true } });
  assert.deepEqual(await lockerDefault(db, "m1", "line"), { level: "team" });
  assert.deepEqual(await lockerDefault(db, "m1", "upload"), { level: "custom", rule: { sameCenter: true } });
  await saveLockerDefault(db, "m1", "line", null);
  assert.equal(await lockerDefault(db, "m1", "line"), null);
  assert.equal(readLockerDefault('{"level":"亂填"}'), null);
  assert.equal(readLockerDefault("壞掉"), null);
  // LINE 卡片：設定過才寫出現在是什麼
  assert.match(JSON.stringify(savedCard({ undoId: "u1", count: 1, days: 30, offers: [], level: "ask", now: "private" })), /現在是「私密」，要改給誰看？/);
  assert.match(JSON.stringify(savedCard({ undoId: "u1", count: 1, days: 30, offers: [], level: "ask" })), /你要開放給誰看？/);
});
