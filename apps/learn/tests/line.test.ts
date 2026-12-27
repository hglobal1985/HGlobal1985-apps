/** LINE 官方帳號：收東西、回覆、收回、綁定。外面的 LINE 是假的（tests/line-world.ts）。 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { U, pic, start } from "./line-world.ts";

const PHOTO = { type: "image" };

test("簽章不對不收；驗過就馬上回 200", async () => {
  const w = await start();
  assert.equal((await w.send([w.msg(U(1), PHOTO)], { secret: "別的鑰匙" })).status, 401);
  assert.equal(w.all("SELECT 1 FROM line_inbox").length, 0);
  assert.equal((await w.send([], { raw: "不是 JSON" })).status, 400);
  const ok = await w.send([]);
  assert.deepEqual([ok.status, await ok.json()], [200, { ok: true }]);
});

test("綁好的人傳照片：存一份、回網址和可以收回的卡片", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const got = await w.said(w.msg(U(1), PHOTO));
  assert.equal(got.length, 1);
  const [f, ...more] = w.files("partner");
  assert.equal(more.length, 0);
  assert.equal(f.level, "public");
  assert.equal(f.kind, "image");
  assert.equal(f.source, "line");
  assert.match(got[0]!.messages[0].text, new RegExp(`按此開啟檔案 👉 https://learn.test/TW\\d+(-\\d)?/${f.code}$`));
  const text = w.texts(got);
  assert.match(text, /1 張照片已上傳成功/);
  assert.match(text, /你要開放給誰看？/);
  assert.match(text, /收回1張照片（30天內）/);
  assert.equal(w.one("SELECT state FROM line_inbox").state, "done");
});

test("停機時收著、兩小時後補送兩次：只存一份，回覆憑證過期也照樣存", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  w.line.expired = true;
  const events = [w.msg(U(1), PHOTO, { at: Date.now() - 2 * 3600_000 }), w.msg(U(1), { type: "text", text: "https://example.com/a" }, { at: Date.now() - 2 * 3600_000 })];
  for (let i = 0; i < 2; i++) {
    assert.equal((await w.send(events)).status, 200);
    await w.drain();
  }
  assert.equal(w.files("partner").length, 2, "照片和連結各一個");
  assert.equal(w.line.replies.length, 0);
  assert.equal(w.o.calls.filter((c) => c.url.pathname.endsWith("/reply")).length, 1, "第二次整批略過，也不再試著回覆");
});

test("整站停機：先收進檔案桶；開站後原封不動補送（還多送了一次），只存一份", async () => {
  const w = await start({ env: { CLOSED: "1" } });
  await w.bind(U(1), "partner");
  assert.equal((await w.send([w.msg(U(1), PHOTO, { at: Date.now() - 2 * 3600_000 })])).status, 200);
  await w.drain();
  assert.equal(w.all("SELECT 1 FROM line_inbox").length, 0);
  const { objects } = await w.env.MEDIA.list({ prefix: "closed-hooks/" });
  assert.equal(objects.length, 1);
  const kept = JSON.parse(await (await w.env.MEDIA.get(objects[0]!.key))!.text()) as { path: string; headers: Record<string, string>; body: string };
  w.env.CLOSED = "0";
  w.line.expired = true;
  for (let i = 0; i < 2; i++) {
    assert.equal((await w.as("guest").raw(kept.path, { method: "POST", headers: kept.headers, body: kept.body })).status, 200);
    await w.drain();
  }
  assert.equal(w.files("partner").length, 1);
});

test("一次傳三張：只回一次，三張一起說", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const list = [1, 2, 3].map(() => w.msg(U(1), PHOTO));
  await Promise.all(list.map((e) => w.send([e])));
  await w.drain();
  assert.equal(w.files("partner").length, 3);
  assert.equal(w.line.replies.length, 1);
  assert.match(w.texts(w.line.replies), /3 張照片已上傳成功/);
  assert.match(w.line.replies[0]!.messages[0].text, /按此開啟我的雲端檔案 👉 https:\/\/learn\.test\/TW\d+(-\d)?\/LINE$/);
});

test("一樣的照片再傳一次：不重複存，告訴他以前存過、給那一個的網址", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const a = w.msg(U(1), PHOTO);
  w.line.contents.set(a.message.id, { type: "image/png", data: pic("一樣") });
  await w.said(a);
  const b = w.msg(U(1), PHOTO);
  w.line.contents.set(b.message.id, { type: "image/png", data: pic("一樣") });
  const got = await w.said(b);
  const [f] = w.files("partner");
  assert.equal(w.files("partner").length, 1);
  assert.match(w.texts(got), /已經存過了/);
  assert.match(w.texts(got), new RegExp(`/${f.code}`));
});

test("寰宇系統創辦人：什麼都不問，一律「寰宇白金以上」；按舊按鈕也改不了", async () => {
  const w = await start();
  await w.bind(U(9), "founder");
  const got = await w.said(w.msg(U(9), PHOTO), w.msg(U(9), { type: "text", text: "https://example.com/founder" }));
  const files = w.files("founder");
  assert.deepEqual(files.map((f) => f.level), ["platinum", "platinum"]);
  const text = w.texts(got);
  assert.doesNotMatch(text, /你要開放給誰看/);
  assert.match(text, /白金以上/);
  const undo = w.one("SELECT id FROM line_undos").id;
  for (const l of ["public", "link", "team", "private"]) assert.match(w.texts(await w.said(w.tap(U(9), `a=lv&l=${l}&id=${undo}`))), /固定開放給寰宇白金以上/);
  assert.deepEqual(w.files("founder").map((f) => f.level), ["platinum", "platinum"]);
});

test("會員中心沒回答：先留著不存（創辦人的不能先變成公開），好了以後自動補存", async () => {
  const w = await start();
  await w.bind(U(9), "founder");
  w.down();
  const got = await w.said(w.msg(U(9), PHOTO));
  assert.equal(w.files("founder").length, 0);
  assert.match(w.texts(got), /幾分鐘後會自動存進你的雲端檔案/);
  assert.doesNotMatch(w.texts(got), /不能|沒有存成功/);
  w.down(false);
  w.env.DB.raw.exec("UPDATE line_inbox SET updated_at = '2026-12-01T00:00:00.000Z'");
  await w.cron("line.inbox");
  assert.deepEqual(w.files("founder").map((f) => f.level), ["platinum"]);
  assert.equal(w.line.replies.length, 1, "補存好了不再另外通知");
});

test("還沒綁定：先保留、請他綁定（十秒內只說一次），綁好自動補存", async () => {
  const w = await start();
  const got = await w.said(w.msg(U(3), PHOTO), w.msg(U(3), { type: "text", text: "https://example.com/hold" }));
  await w.said(w.msg(U(3), PHOTO));
  assert.equal(w.line.replies.length, 1);
  const text = w.texts(got);
  assert.match(text, /https:\/\/learn\.test\/line\/bind\?c=[a-z0-9]{12}/);
  assert.match(text, /7/);
  assert.deepEqual(w.all("SELECT state, held FROM line_inbox ORDER BY kind").map((x) => [x.state, x.held]), [["hold", 1], ["hold", 1], ["hold", 0]]);
  const code = /c=([a-z0-9]{12})/.exec(text)![1]!;
  // 沒登入也看得到這個連結能不能用。
  assert.deepEqual((await w.as("guest").get(`/line/bind?c=${code}`)).body, { state: "ok", name: "LINE 上的名字" });
  assert.equal((await w.as("guest").post("/line/bind", { code })).status, 401);
  assert.equal((await w.as("partner").post("/line/bind", { code })).body.state, "mine");
  await w.drain(true);
  assert.equal(w.files("partner").length, 3);
  assert.equal(w.all("SELECT 1 FROM line_inbox WHERE state <> 'done'").length, 0);
  assert.equal(w.line.replies.length, 1, "補存好了不再回一次");
  assert.equal((await w.env.MEDIA.list({ prefix: "line-hold/" })).objects.length, 0, "先保留的那一份清掉了");
});

test("綁定：別人的要先說好才改；創辦人的別人改不走，只有他自己和超級管理員能解除", async () => {
  const w = await start();
  const linkOf = async (from: string): Promise<string> => /c=([a-z0-9]{12})/.exec(w.texts(await w.said(w.msg(from, { type: "text", text: "綁定" }))))![1]!;
  const mine = await linkOf(U(1));
  await w.as("partner").post("/line/bind", { code: mine });
  assert.equal((await w.as("newbie").get(`/line/bind?c=${mine}`)).body.state, "other");
  assert.equal((await w.as("newbie").post("/line/bind", { code: mine })).status, 409);
  assert.equal((await w.as("newbie").post("/line/bind", { code: mine, confirm: true })).status, 200);
  assert.equal(w.one("SELECT member_id AS m FROM line_binds WHERE line_id = ?", U(1)).m, "newbie");

  const hers = await linkOf(U(9));
  await w.as("founder").post("/line/bind", { code: hers });
  assert.equal((await w.as("newbie").get(`/line/bind?c=${hers}`)).body.state, "locked");
  for (const who of ["newbie", "super"]) assert.equal((await w.as(who).post("/line/bind", { code: hers, confirm: true })).body.error.code, "bind_locked");
  for (const who of ["newbie", "secretary"]) assert.equal((await w.as(who).del("/admin/line/binds/founder")).status, 403);
  assert.equal(w.one("SELECT member_id AS m FROM line_binds WHERE line_id = ?", U(9)).m, "founder");
  // 他自己、超級管理員可以解除，再綁回來（換 LINE 帳號就是這樣換）。
  for (const [who, path] of [["founder", "/line/bind"], ["super", "/admin/line/binds/founder"]] as const) {
    assert.equal((await w.as(who).del(path)).body.count, 1, who);
    assert.equal((await w.as("founder").post("/line/bind", { code: hers })).status, 200);
  }
  assert.equal(w.one("SELECT member_id AS m FROM line_binds WHERE line_id = ?", U(9)).m, "founder");
  // 會員中心沒回答：不知道那一位是不是創辦人，不可以先放行。
  w.down();
  const r = await w.as("super").post("/line/bind", { code: hers, confirm: true });
  assert.ok(r.status >= 500, `${r.status}`);
  assert.equal(w.one("SELECT member_id AS m FROM line_binds WHERE line_id = ?", U(9)).m, "founder");
});

test("解除以後：檔案都在，換回「綁定」；綁定連結不對就說失效", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  await w.said(w.msg(U(1), PHOTO));
  assert.equal((await w.as("partner").del("/line/bind")).body.count, 1);
  assert.equal(w.files("partner").length, 1);
  assert.equal((await w.as("partner").get("/line/mine")).body.bound, false);
  assert.equal(w.all("SELECT 1 FROM line_left").length, 1);
  assert.equal((await w.as("partner").post("/line/bind", { code: "zzzzzzzzzzzz" })).status, 404);
  assert.match(w.texts(await w.said(w.msg(U(1), PHOTO))), /line\/bind\?c=/);
});

test("收回：馬上收進回收桶；按錯了放得回來；同一顆連按兩次只做一次", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const card = await w.said(w.msg(U(1), PHOTO), w.msg(U(1), PHOTO));
  const undo = w.buttons(card).find((d) => d.startsWith("a=u&"))!;
  const back = await w.said(w.tap(U(1), undo));
  assert.match(w.texts(back), /已收回「2 張照片」/);
  assert.equal(w.files("partner").filter((f) => f.deleted_at).length, 2);
  assert.match(w.texts(await w.said(w.tap(U(1), undo))), /已經收回過了/);
  const again = w.buttons(back).find((d) => d.startsWith("a=b&"))!;
  assert.match(w.texts(await w.said(w.tap(U(1), again))), /已經放回你的雲端檔案/);
  assert.equal(w.files("partner").filter((f) => f.deleted_at).length, 0);
  // 別的 LINE 撿到同一顆按鈕：不理他。
  await w.bind(U(2), "newbie");
  assert.match(w.texts(await w.said(w.tap(U(2), undo))), /只有傳這些檔案的 LINE 帳號/);
  assert.equal(w.files("partner").filter((f) => f.deleted_at).length, 0);
});

test("選誰看得到：按了就改，給得出可以轉貼的一句話", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const card = await w.said(w.msg(U(1), PHOTO));
  const pick = (l: string) => w.buttons(card).find((d) => d.startsWith(`a=lv&l=${l}&`))!;
  const got = w.texts(await w.said(w.tap(U(1), pick("team"))));
  assert.equal(w.files("partner")[0].level, "team");
  assert.match(got, new RegExp(`https://learn.test/TW\\d+(-\\d)?/${w.files("partner")[0].code}`));
  assert.match(w.texts(await w.said(w.tap(U(1), pick("private")))), /只有你自己看得到/);
  assert.equal(w.files("partner")[0].level, "private");
});

test("每一則都有回：打招呼、貼圖、問容量、加好友", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  for (const m of [{ type: "text", text: "你好嗎？" }, { type: "sticker" }, { type: "location" }, { type: "text", text: "容量統計" }, { type: "text", text: "使用說明" }, { type: "text", text: "綁定" }, { type: "text", text: "小編專區" }, { type: "text", text: "TW1234567" }]) {
    const got = await w.said(w.msg(U(1), m));
    assert.equal(got.length, 1, JSON.stringify(m));
    assert.ok(w.texts(got).length > 5, JSON.stringify(m));
  }
  assert.equal(w.files("partner").length, 0, "這些都不是要存的東西");
  const follow = (type: string, n: number) => ({ type, webhookEventId: `ev-${type}-${n}`, timestamp: Date.now(), replyToken: type === "follow" ? `rt-f${n}` : undefined, source: { type: "user", userId: U(5) } });
  assert.match(w.texts(await w.said(follow("follow", 1))), /line\/bind\?c=/);
  assert.equal(w.one("SELECT friend FROM line_friends WHERE line_id = ?", U(5)).friend, 1);
  await w.said(follow("unfollow", 1));
  assert.equal(w.one("SELECT friend FROM line_friends WHERE line_id = ?", U(5)).friend, 0);
});

test("容量統計：寫得出各類多少、還剩多少；會員中心沒回答就說等一下", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  await w.said(w.msg(U(1), PHOTO));
  const text = w.texts(await w.said(w.msg(U(1), { type: "text", text: "容量統計" })));
  assert.match(text, /📸 照片\n1張｜/);
  assert.match(text, /====容量總計====\n💾 總容量41GB/);
  assert.match(text, /🏅 獎銜/);
  w.down();
  const busy = w.texts(await w.said(w.msg(U(1), { type: "text", text: "容量統計" })));
  assert.match(busy, /總容量暫時查不到/);
  assert.doesNotMatch(busy, /不能使用|不限/);
});

test("獎銜還沒到：說清楚開放給誰，不說失敗", async () => {
  const w = await start();
  await w.bind(U(1), "consumer");
  const text = w.texts(await w.said(w.msg(U(1), PHOTO)));
  assert.match(text, /目前開放給「.+」以上的會員使用/);
  assert.equal(w.files("consumer").length, 0);
});

test("LINE 暫時拿不到內容：說會自動再存，十分鐘後補存，最多六次", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const m = w.msg(U(1), PHOTO);
  w.line.contents.set(m.message.id, { type: "image/png", data: pic(1), status: 202 });
  const text = w.texts(await w.said(m));
  assert.match(text, /系統會自動再存/);
  assert.match(text, /LK-E05/);
  assert.equal(w.one("SELECT state FROM line_inbox").state, "wait");
  for (let i = 0; i < 8; i++) {
    w.env.DB.raw.exec("UPDATE line_inbox SET updated_at = '2026-12-01T00:00:00.000Z'");
    await w.cron("line.inbox");
  }
  assert.deepEqual([w.one("SELECT state, tries FROM line_inbox").state, w.one("SELECT tries FROM line_inbox").tries], ["fail", 6]);
});

test("大影片：先回正在存和網址，背景存好以後同一個網址就打得開", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const m = w.msg(U(1), { type: "video", duration: 90_000 });
  w.line.contents.set(m.message.id, { type: "video/mp4", data: new Uint8Array(26 * 1024 * 1024).fill(7), preview: pic("預覽") });
  const text = w.texts(await w.said(m));
  const code = /\/TW\d+(?:-\d)?\/([\w-]+)/.exec(text)?.[1];
  assert.ok(code, text);
  assert.equal(w.files("partner").length, 0);
  await w.drain(true);
  const [f] = w.files("partner");
  assert.equal(f.kind, "video");
  assert.equal(f.code, code);
  assert.equal(f.seconds, 90);
});

/** 這張照片上的字已經讀過了（先請別人傳同一張，內容一樣就用同一份）。 */
async function readBefore(w: Awaited<ReturnType<typeof start>>, name: string, text: string, on: string | null): Promise<Uint8Array> {
  const data = pic(name);
  await w.bind(U(77), "newbie");
  const m = w.msg(U(77), PHOTO);
  w.line.contents.set(m.message.id, { type: "image/png", data });
  await w.said(m);
  const key = w.files("newbie").at(-1).file_key;
  w.env.DB.raw.prepare("INSERT OR REPLACE INTO image_texts (image, kind, state, text, happened_on, at) VALUES (?, 'poster', 'done', ?, ?, '2026-12-01T00:00:00.000Z')").run(key, text, on);
  return data;
}

test("管中心的人傳課表：多一顆「上架」，按了換掉那個月的，收回就換回原本的", async () => {
  const w = await start();
  await w.bind(U(1), "president");
  const ym = new Date(Date.now() + 8 * 3600_000).toISOString().slice(0, 7);
  const data = await readBefore(w, "課表", `示範一中心\n${Number(ym.slice(5))}月份課程表\n週三 19:30 夜間課程`, null);
  const m = w.msg(U(1), PHOTO);
  w.line.contents.set(m.message.id, { type: "image/png", data });
  const card = await w.said(m);
  assert.match(w.texts(card), new RegExp(`要上架「示範一中心 ${ym.slice(0, 4)} 年 ${Number(ym.slice(5))} 月課表」嗎？`));
  const up = w.buttons(card).find((d) => d.startsWith("a=p&"))!;
  // 一般會員撿到這顆按鈕不能上架。
  assert.match(w.texts(await w.said(w.tap(U(77), up))), /只有傳這張照片的 LINE 帳號/);
  const done = await w.said(w.tap(U(1), up));
  assert.match(w.texts(done), /月課表/);
  assert.equal(w.all("SELECT 1 FROM center_schedules WHERE unit_id = 'u1' AND ym = ?", ym).length, 1);
  assert.match(w.texts(await w.said(w.tap(U(1), up))), /已經上架過了/);
  const back = await w.said(w.tap(U(1), w.buttons(done).find((d) => d.startsWith("a=u&"))!));
  assert.match(w.texts(back), /已收回/);
  assert.equal(w.all("SELECT 1 FROM center_schedules WHERE unit_id = 'u1' AND ym = ?", ym).length, 0);
  // 按錯了：重新上架。
  await w.said(w.tap(U(1), w.buttons(back).find((d) => d.startsWith("a=pa&"))!));
  assert.equal(w.all("SELECT 1 FROM center_schedules WHERE unit_id = 'u1' AND ym = ?", ym).length, 1);
});

test("一般會員傳一樣的課表：不問要不要上架", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  const data = await readBefore(w, "課表二", "示範一中心\n12月份課程表", null);
  const m = w.msg(U(1), PHOTO);
  w.line.contents.set(m.message.id, { type: "image/png", data });
  assert.doesNotMatch(w.texts(await w.said(m)), /上架/);
});

test("小編專區：選 EDM，傳照片就直接放進中心頁，可以收回", async () => {
  const w = await start();
  await w.bind(U(1), "president");
  await w.bind(U(2), "partner");
  assert.match(w.texts(await w.said(w.msg(U(2), { type: "text", text: "小編專區" }))), /沒有中心或團隊管理員身分/);
  const ask = await w.said(w.msg(U(1), { type: "text", text: "小編專區" }));
  assert.match(w.texts(ask), /要上傳「示範一中心」的？/);
  const month = await w.said(w.tap(U(1), w.buttons(ask).find((d) => d === "a=ed&k=sch")!));
  assert.equal(w.buttons(month).filter((d) => /^a=ed&k=sch&ym=20\d\d-\d\d$/.test(d)).length, 3);
  assert.match(w.texts(await w.said(w.tap(U(1), "a=ed&k=edm"))), /請傳.+照片給我/);
  const before = w.all("SELECT 1 FROM photos").length;
  const done = await w.said(w.msg(U(1), PHOTO), w.msg(U(1), PHOTO));
  assert.equal(w.all("SELECT 1 FROM photos").length, before + 2);
  assert.match(w.texts(done), /示範一中心 EDM/);
  assert.equal(w.files("president").length, 2, "一樣存進自己的雲端檔案");
  await w.said(w.tap(U(1), w.buttons(done).find((d) => d.startsWith("a=u&"))!));
  assert.equal(w.all("SELECT 1 FROM photos").length, before);
  // 用完就結束，下一張照一般的回。
  assert.match(w.texts(await w.said(w.msg(U(1), PHOTO))), /已上傳成功/);
  assert.equal(w.all("SELECT 1 FROM photos").length, before);
});

test("下方選單：做兩張、設成大家的、逐一掛給綁好的人；失敗了會提醒管理的人", async () => {
  const w = await start();
  await w.bind(U(1), "partner");
  await w.env.MEDIA.put("static-web/line-menu.png", pic("a"));
  await w.env.MEDIA.put("static-web/line-menu-bound.png", pic("b"));
  let n = 0;
  const seen: string[] = [];
  let broken = true;
  w.o.on((c) => {
    if (!c.url.pathname.includes("richmenu")) return null;
    seen.push(`${c.method} ${c.url.pathname.replace("/v2/bot", "")}`);
    if (broken) return Response.json({ message: "壞掉了" }, { status: 500 });
    return Response.json(c.method === "POST" && c.url.pathname.endsWith("/richmenu") ? { richMenuId: `menu-${++n}` } : {});
  });
  await w.cron("line.menu");
  assert.ok(w.one("SELECT error FROM line_menu").error);
  assert.equal((await w.as("super").get("/admin/line")).body.menu.ok, false);
  // 失敗了六小時內不一直重試。
  const tries = seen.length;
  await w.cron("line.menu");
  assert.equal(seen.length, tries);
  broken = false;
  await w.as("super").post("/admin/line/menu");
  await w.cron("line.menu");
  assert.equal(w.one("SELECT menu_id AS m FROM line_binds").m, "menu-2");
  assert.ok(seen.includes("POST /user/all/richmenu/menu-1"));
  const page = (await w.as("super").get("/admin/line")).body;
  assert.deepEqual([page.menu.ok, page.bound], [true, 1]);
  const before = seen.length;
  await w.cron("line.menu");
  assert.equal(seen.length, before, "沒事就不再叫 LINE");
});

test("用 LINE 登入的會員自動綁好；解除過的、創辦人的不動", async () => {
  const w = await start({ id: { "line/find": (body: any) => ({ ids: { [body.members[0]]: [U(41)] } }) } as never });
  assert.equal((await w.as("founder").post("/line/auto")).body.bound, false);
  assert.equal((await w.as("partner").post("/line/auto")).body.bound, true);
  assert.equal(w.one("SELECT member_id AS m FROM line_binds").m, "partner");
  assert.equal((await w.as("newbie").post("/line/auto")).body.bound, false, "已經綁給別人的不改");
  await w.as("partner").del("/line/bind");
  assert.equal((await w.as("partner").post("/line/auto")).body.bound, false, "自己解除過的不綁回去");
});

test("後台：只有超級管理員；改回覆文字和收回天數", async () => {
  const w = await start();
  assert.equal((await w.as("partner").get("/admin/line")).status, 403);
  const r = await w.as("super").put("/admin/line", { undoDays: 7, replies: { botOnly: "請傳照片給我" } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  w.env.MEMORY!.versionsAt = 0; // 改過的設定五秒內生效
  await w.bind(U(1), "partner");
  assert.match(w.texts(await w.said(w.msg(U(1), { type: "text", text: "你好" }))), /請傳照片給我/);
  assert.match(w.texts(await w.said(w.msg(U(1), PHOTO))), /7天內/);
});

test("會扣則數的主動傳訊息，整個程式都不可以有", () => {
  const root = fileURLToPath(new URL("../src/", import.meta.url));
  const walk = (dir: string): string[] => readdirSync(dir).flatMap((f) => (statSync(dir + f).isDirectory() ? walk(`${dir}${f}/`) : [dir + f]));
  const bad = walk(root).filter((f) => /message\/(?:push|multicast|broadcast|narrowcast)/.test(readFileSync(f, "utf8")));
  assert.deepEqual(bad, []);
});
