import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAT_SECRETARY, CHAT_SECRETARY_NAME } from "../src/contract/chat.ts";
import { addFriendByCode, addFriendBySub, chatFriends, isFriend, chatHome, chatRoom, chatUnreadTotal, clearChatMemo, openConv, pinConv, secretaryMe, secretariesOf, isSecretary, sendMsg, setSecretaries, touchChatPerson, type ChatMe } from "../src/core/chat.ts";
import { chatLinkOg, setChatLinkFetch } from "../src/core/chat-link.ts";
import { createTestDb, testRoom } from "./sqlite-d1.ts";

const who = (sub: string, center = "hsinchu"): ChatMe => ({ sub, name: `會員${sub}`, avatar: "", centerKey: center, centerLabel: "新竹中心", rankLabel: "白金" });
async function setup(...people: ChatMe[]) {
  clearChatMemo();
  const db = createTestDb({ chat: true });
  for (const p of people) await touchChatPerson(db, p);
  return db;
}

test("秘書：每個人「全部」第一列固定是寰宇總部祕書（還沒聊過也有）；不用加好友就能找秘書；不能釘選、取消", async () => {
  const a = who("a", "c1");
  const db = await setup(a);
  const h0 = await chatHome(db, a, "all", "time", "");
  assert.equal(h0.secretary?.id, 0, "還沒聊過＝編號 0，點了才建立");
  assert.equal(h0.secretary?.peer.name, CHAT_SECRETARY_NAME);
  assert.equal((await chatHome(db, a, "friend", "time", "")).secretary, undefined, "只有「全部」有");
  const id = await openConv(db, a, CHAT_SECRETARY);
  await sendMsg(db, a, id, { body: "請問下週課表" });
  const h1 = await chatHome(db, a, "all", "time", "");
  assert.equal(h1.secretary?.id, id);
  assert.equal(h1.secretary?.lastText, "請問下週課表");
  assert.equal(h1.convs.length, 0, "秘書那一列不會在一般清單重複出現");
  await assert.rejects(pinConv(db, a.sub, id, true), /固定在最上面/);
  await assert.rejects(addFriendByCode(db, a, "SECRETARY0"), /找不到/, "角色不是會員，不能加好友");
});

test("秘書：對話跟著角色走——換人擔任，新秘書看得到全部紀錄、可以接著回；會員那邊看到的都是「寰宇總部祕書」", async () => {
  const a = who("a");
  const b = who("b");
  const db = await setup(a, b, who("s1"), who("s2"));
  assert.deepEqual(await secretariesOf(db), [], "還沒指定");
  await setSecretaries(db, [{ sub: "s1", name: "會員s1" }]);
  assert.equal(await isSecretary(db, "s1"), true);
  const ida = await openConv(db, a, CHAT_SECRETARY);
  const idb = await openConv(db, b, CHAT_SECRETARY);
  await sendMsg(db, a, ida, { body: "A 的問題" });
  await sendMsg(db, b, idb, { body: "B 的問題" });
  const sec = secretaryMe();
  assert.equal(await chatUnreadTotal(db, CHAT_SECRETARY), 2, "秘書信箱未讀 2 則");
  const box = await chatHome(db, sec, "all", "time", "");
  assert.deepEqual(box.convs.map((v) => v.peer.sub).sort(), ["a", "b"], "秘書信箱＝所有寫給秘書的會員");
  assert.equal(box.secretary, undefined);
  // 第一位秘書回覆（記下實際是誰回的）
  const r1 = await sendMsg(db, sec, ida, { body: "課表已公告", meta: JSON.stringify({ by: "s1", name: "會員s1" }) });
  assert.equal(r1.to, "a");
  // 換人
  await setSecretaries(db, [{ sub: "s2", name: "會員s2" }]);
  assert.equal(await isSecretary(db, "s1"), false);
  assert.equal(await isSecretary(db, "s2"), true);
  const room = await chatRoom(db, sec, ida);
  assert.deepEqual(room.msgs.map((m) => [m.body, m.mine, m.by]), [["A 的問題", false, undefined], ["課表已公告", true, "會員s1"]], "新秘書看得到前一位的紀錄，秘書回的都算「我方」，並標出是哪位秘書傳的");
  await sendMsg(db, sec, ida, { body: "還有問題再問我", meta: JSON.stringify({ by: "s2" }) });
  const mine = await chatRoom(db, a, ida);
  assert.equal(mine.peer.name, CHAT_SECRETARY_NAME);
  assert.ok(mine.msgs.every((m) => m.by === undefined), "會員看不到是哪位秘書傳的");
  assert.deepEqual(mine.msgs.map((m) => m.mine), [true, false, false]);
  assert.equal((testRoom(db, ida).handle("raw", { sub: a.sub, seq: 3 }) as { meta: string }).meta, '{"by":"s2"}');
});

test("多位秘書（杜杜龍 2026-12-21）：可以設定多人，舊格式只有一位也讀得懂", async () => {
  const db = await setup(who("s1"), who("s2"));
  await db.prepare("INSERT INTO chat_settings (key, value) VALUES ('secretary', ?)").bind(JSON.stringify({ sub: "s1", name: "舊" })).run();
  clearChatMemo();
  assert.deepEqual((await secretariesOf(db)).map((x) => x.sub), ["s1"], "舊格式");
  await setSecretaries(db, [{ sub: "s1", name: "a" }, { sub: "s2", name: "b" }, { sub: "s1", name: "重複" }, { sub: "@secretary", name: "x" }]);
  assert.deepEqual((await secretariesOf(db)).map((x) => x.sub), ["s1", "s2"], "重複與角色帳號不算");
  assert.equal(await isSecretary(db, "s2"), true);
});

test("傳檔案：訊息只記檔案編號（ref），清單預覽顯示「傳送了照片」", async () => {
  const a = who("a");
  const b = who("b");
  const db = await setup(a, b);
  const id = await openConv(db, a, "b");
  const { msg } = await sendMsg(db, a, id, { kind: "image", body: "聚餐.jpg", ref: "item123" });
  assert.equal(msg.ref, "item123");
  assert.equal(msg.kind, "image");
  const h = await chatHome(db, b, "all", "time", "");
  assert.equal(h.convs[0]!.lastText, "傳送了照片");
  assert.equal((await chatRoom(db, b, id)).msgs[0]!.ref, "item123");
  assert.equal(testRoom(db, id).handle("count", { sub: a.sub }), 1, "聊天室只有一則訊息，沒有檔案內容");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM chat_msgs").first<{ n: number }>())!.n, 0, "訊息不再存進聊天資料庫（存在聊天室小房間）");
});

test("連結預覽：同一個網址只抓一次；內部網址不抓", async () => {
  const db = await setup();
  let calls = 0;
  setChatLinkFetch((async () => {
    calls++;
    return new Response('<html><head><title>寰宇課表</title><meta property="og:image" content="https://img.example.com/a.jpg"></head></html>', { headers: { "content-type": "text/html; charset=utf-8" } });
  }) as typeof fetch);
  try {
    const og = await chatLinkOg(db, "https://example.com/page");
    assert.equal(og?.title, "寰宇課表");
    assert.equal(og?.image, "https://img.example.com/a.jpg");
    assert.equal(og?.host, "example.com");
    const n = calls;
    assert.equal((await chatLinkOg(db, "https://example.com/page"))?.title, "寰宇課表");
    assert.equal(calls, n, "第二次讀快取，不再連出去");
    assert.equal(await chatLinkOg(db, "https://127.0.0.1/x"), null);
    assert.equal(await chatLinkOg(db, "不是網址"), null);
  } finally {
    setChatLinkFetch(null);
  }
});

test("個人頁按「加好友」：按了就互相是好友；對方還沒開過聊天也可以加；不能加自己、不能加角色", async () => {
  const a = who("a", "c1");
  const db = await setup(a);
  assert.equal(await isFriend(db, "a", "z"), false);
  await addFriendBySub(db, a, { sub: "z", name: "還沒開過聊天的人", avatar: "" });
  await addFriendBySub(db, a, { sub: "z", name: "還沒開過聊天的人", avatar: "" }); // 按兩次不會出錯
  assert.equal(await isFriend(db, "a", "z"), true);
  assert.equal(await isFriend(db, "z", "a"), true, "互相加");
  assert.deepEqual((await chatFriends(db, a, "")).friends.map((p) => p.name), ["還沒開過聊天的人"]);
  assert.ok(await openConv(db, a, "z"), "加了就可以聊天");
  await assert.rejects(addFriendBySub(db, a, { sub: "a", name: "", avatar: "" }), /自己/);
  await assert.rejects(addFriendBySub(db, a, { sub: CHAT_SECRETARY, name: "", avatar: "" }), /找不到/);
});

test("秘書群發：對象＝全部已註冊會員（沒開過聊天也收得到）、依獎銜／中心篩選、每人一則秘書訊息＋強制推播、重跑不重複", async () => {
  const { broadcastCount, broadcastFilter, broadcastInfo, runBroadcast, startBroadcast } = await import("../src/core/chat-broadcast.ts");
  const p = (sub: string, rank: string, center: string): ChatMe => ({ sub, name: `會員${sub}`, avatar: "", centerKey: center, centerLabel: center, rankLabel: rank });
  const db = await setup(p("c", "白金", "新竹中心")); // 只有 c 開過聊天；a、b 只是已註冊會員
  await setSecretaries(db, [{ sub: "c", name: "會員c" }]);
  const roster = [
    { sub: "a", name: "會員a", avatar: "", rank: "鑽石", center: "新竹中心", system: "寰宇", year: "2019" },
    { sub: "b", name: "會員b", avatar: "", rank: "鑽石", center: "台北中心" },
    { sub: "c", name: "會員c", avatar: "", rank: "白金", center: "新竹中心" },
  ];
  const pushed: { sub: string; link: string }[] = [];
  const d = {
    chat: db,
    members: async (after: string, limit: number) => roster.filter((m) => m.sub > after).slice(0, limit),
    classify: async (subs: string[]) => new Map(roster.filter((m) => subs.includes(m.sub)).map((m) => [m.sub, { rank: m.rank, center: m.center, system: "system" in m ? m.system : "", year: "year" in m ? m.year : "" }])),
    push: async (sub: string, msg: { link: string }) => void pushed.push({ sub, link: msg.link }),
  };
  assert.equal(await broadcastCount(d, broadcastFilter({})), 3, "全體");
  assert.equal(await broadcastCount(d, broadcastFilter({ ranks: ["鑽石"] })), 2, "全體鑽石");
  assert.equal(await broadcastCount(d, broadcastFilter({ centers: ["新竹中心"] })), 2, "全體新竹中心");
  assert.equal(await broadcastCount(d, broadcastFilter({ ranks: ["鑽石"], centers: ["新竹中心"] })), 1, "兩個都選＝都要符合");
  assert.equal(await broadcastCount(d, broadcastFilter({ systems: ["寰宇"], years: ["2019"] })), 1, "培訓系統＋加入年份");
  await assert.rejects(startBroadcast(d, { sub: "c", name: "會員c" }, "  ", broadcastFilter({})), /訊息/);
  const r = await startBroadcast(d, { sub: "c", name: "會員c" }, "下週課表已公告", broadcastFilter({ ranks: ["鑽石"] }));
  assert.equal(r.total, 2);
  assert.equal(await runBroadcast(d, r.id, 10_000), true, "送完");
  for (const sub of ["a", "b"]) {
    const h = await chatHome(db, p(sub, "鑽石", ""), "all", "time", "");
    assert.equal(h.secretary?.lastText, "下週課表已公告", `${sub} 沒開過聊天也收到秘書的訊息`);
  }
  assert.deepEqual(pushed.map((x) => x.sub), ["a", "b"], "每位都推播到手機");
  assert.match(pushed[0]!.link, /^\/chat\/\d+$/);
  const hc = await chatHome(db, p("c", "白金", "新竹中心"), "all", "time", "");
  assert.notEqual(hc.secretary?.lastText, "下週課表已公告", "沒選到的人沒收到");
  const info = await broadcastInfo(d);
  assert.equal(info.total, 3);
  assert.equal(info.list[0]?.status, "done");
  assert.equal(info.list[0]?.sent, 2);
  assert.equal(info.ranks["鑽石"], 2);
  assert.equal(await runBroadcast(d, r.id, 10_000), true, "重跑不會重複發");
  assert.equal(pushed.length, 2);
  const room = await chatRoom(db, p("a", "鑽石", ""), (await chatHome(db, p("a", "鑽石", ""), "all", "time", "")).secretary!.id);
  assert.equal(room.msgs.length, 1);
  // 中央讀不到獎銜：這一批不跳過，稍後再送
  const r2 = await startBroadcast(d, { sub: "c", name: "會員c" }, "第二則", broadcastFilter({ ranks: ["鑽石"] }));
  assert.equal(await runBroadcast({ ...d, classify: async () => undefined }, r2.id, 10_000), false);
  assert.equal(await runBroadcast(d, r2.id, 10_000), true);
  assert.equal(pushed.length, 4);
});

test("上手名字 → 上線／下線：不論審核，填了上手名字就連；同名多位不連；改名字會拿掉舊的；好友包含中心／上線／下線", async () => {
  const { nameIndex, uplineSubs, setNamedUplines, sweepUplines } = await import("../src/core/chat-uplinks.ts");
  const main = createTestDb();
  for (const [sub, name] of [["up1", "杜杜龍"], ["up2", "王 大明"], ["dup1", "同名"], ["dup2", "同名"], ["kid", "測試杜杜龍"]] as const)
    await main.prepare("INSERT INTO member_profiles (sub, name, avatar) VALUES (?, ?, '')").bind(sub, name).run();
  const chat = await setup(who("up1", "c1"));
  const idx = await nameIndex(main);
  assert.deepEqual(uplineSubs(["杜杜龍", "同名"], idx, "kid"), ["up1"], "同名多位不連");
  assert.deepEqual(uplineSubs(["王大明/林小美"], idx, "kid"), ["up2"], "夫妻名字拆開、空白不計較");
  await setNamedUplines(chat, "kid", ["up1"], new Map([["kid", { name: "測試杜杜龍", avatar: "" }]]));
  const f = await chatFriends(chat, who("up1", "c1"), "");
  assert.deepEqual(f.down.map((p) => p.name), ["測試杜杜龍"], "沒開過聊天也列進下線");
  assert.ok(f.friends.some((p) => p.sub === "kid"), "好友包含下線");
  await setNamedUplines(chat, "kid", ["up2"]);
  assert.deepEqual((await chatFriends(chat, who("up1", "c1"), "")).down, [], "改了上手：舊的拿掉");
  // 排程：中央回上手名字就連
  await sweepUplines(chat, main, async (subs) => new Map(subs.map((s) => [s, { platinum: s === "kid" ? "杜杜龍" : null, diamond: null }])));
  assert.deepEqual((await chatFriends(chat, who("up1", "c1"), "")).down.map((p) => p.sub), ["kid"]);
});

test("全體會員名冊：沒用過聊天的同中心、上線、下線也列出來", async () => {
  const { clearChatDirectory, chatDirectory, ensurePeople, liveFor } = await import("../src/core/chat-directory.ts");
  const { chatFriends, chatHome, touchChatPerson, clearChatMemo } = await import("../src/core/chat.ts");
  const { createTestDb } = await import("./sqlite-d1.ts");
  clearChatMemo();
  clearChatDirectory();
  const main = createTestDb();
  const chat = createTestDb({ chat: true });
  for (const [sub, name] of [["me", "杜杜龍"], ["c1", "同中心甲"], ["d1", "下線乙"], ["u1", "上手丙"], ["x", "別中心丁"]]) await main.prepare("INSERT INTO member_profiles (sub, name, avatar) VALUES (?, ?, '')").bind(sub, name).run();
  const dir = await chatDirectory({
    main,
    members: async () => (await main.prepare("SELECT sub, name, avatar FROM member_profiles").all<{ sub: string; name: string; avatar: string }>()).results,
    centers: async (subs) => new Map(subs.map((s) => [s, s === "x" ? "台北中心" : "新竹中心"])),
    uplines: async (subs) => new Map(subs.map((s) => [s, { platinum: s === "d1" ? "杜杜龍" : s === "me" ? "上手丙" : null, diamond: null }])),
  });
  const me = { sub: "me", name: "杜杜龍", avatar: "", centerKey: "新竹中心", centerLabel: "新竹中心", rankLabel: "" };
  const live = liveFor(dir, me);
  assert.deepEqual(live.center.sort(), ["c1", "d1", "u1"]);
  assert.deepEqual(live.up, ["u1"]);
  assert.deepEqual(live.down, ["d1"]);
  const code = await touchChatPerson(chat, me);
  await ensurePeople(chat, dir, [...live.center, ...live.up, ...live.down]);
  const f = await chatFriends(chat, me, code, live);
  assert.deepEqual(f.center.map((p) => p.sub).sort(), ["c1", "d1", "u1"]);
  assert.deepEqual(f.up.map((p) => p.sub), ["u1"]);
  assert.deepEqual(f.down.map((p) => p.sub), ["d1"]);
  assert.ok(!f.friends.some((p) => p.sub === "x"));
  const { openConv, sendMsg } = await import("../src/core/chat.ts");
  const conv = await openConv(chat, me, "d1", live);
  await sendMsg(chat, me, conv, { body: "你好" });
  assert.deepEqual((await chatHome(chat, me, "down", "time", "", live)).convs.map((v) => v.peer.sub), ["d1"]);
  assert.deepEqual((await chatHome(chat, me, "center", "time", "", live)).convs.map((v) => v.peer.sub), ["d1"]);
  assert.equal((await chatHome(chat, me, "up", "time", "", live)).convs.length, 0);
});

test("搜尋：聊天室只找這個對話、跳到舊訊息一次讀進來、日曆跳日期；首頁找我所有的對話；最舊在上排序", async () => {
  const { findInConv, searchMyMsgs, seqOnDate } = await import("../src/core/chat.ts");
  const a = who("a");
  const b = who("b");
  const c = who("c");
  const db = await setup(a, b, c);
  await addFriendBySub(db, a, { sub: "b", name: "會員b", avatar: "" });
  await addFriendBySub(db, a, { sub: "c", name: "會員c", avatar: "" });
  const ab = await openConv(db, a, "b");
  const ac = await openConv(db, a, "c");
  await sendMsg(db, a, ab, { body: "好吃的麵包" });
  for (let i = 0; i < 60; i++) await sendMsg(db, b, ab, { body: `第${i}則` });
  await sendMsg(db, b, ab, { body: "吃的營養觀 100%_" });
  await sendMsg(db, c, ac, { body: "吃的東西" });
  assert.deepEqual(await findInConv(db, a, ab, "吃的"), [1, 62], "只找這個對話，舊的在前");
  assert.deepEqual(await findInConv(db, a, ab, "100%_"), [62], "% 和 _ 當一般字");
  await assert.rejects(findInConv(db, who("z"), ab, "吃"), /找不到/, "不是成員不能搜");
  const latest = await chatRoom(db, a, ab);
  assert.equal(latest.msgs[0]!.seq > 1, true, "最新一頁沒有第 1 則");
  const older = await chatRoom(db, a, ab, { before: latest.msgs[0]!.seq, from: 1 });
  assert.equal(older.msgs[0]!.seq, 1, "一次讀到第 1 則");
  assert.equal(older.more, false);
  assert.equal(await seqOnDate(db, a, ab, "2000-01-01"), 1, "很久以前＝第一則");
  assert.equal(await seqOnDate(db, a, ab, "2999-01-01"), 62, "未來＝最後一則");
  const hits = await searchMyMsgs(db, a, "吃的");
  assert.equal(hits.length, 3);
  assert.deepEqual(new Set(hits.map((h) => h.peer.sub)), new Set(["b", "c"]));
  const newest = await chatHome(db, a, "all", "time", "");
  const oldest = await chatHome(db, a, "all", "old", "");
  assert.deepEqual(oldest.convs.map((v) => v.id), [...newest.convs.map((v) => v.id)].reverse(), "最舊的在上面");
});

test("群發：有中心職務的夥伴用自己的身分發（不必是好友、不發給自己和寰宇創辦人），紀錄各看各的", async () => {
  const { broadcastFilter, broadcastInfo, runBroadcast, startBroadcast } = await import("../src/core/chat-broadcast.ts");
  const db = await setup(who("p"));
  const roster = ["a", "f", "p"].map((sub) => ({ sub, name: `會員${sub}`, avatar: "" }));
  const pushed: { sub: string; title: string }[] = [];
  const d = {
    chat: db,
    members: async (after: string, limit: number) => roster.filter((m) => m.sub > after).slice(0, limit),
    classify: async (subs: string[]) => new Map(subs.map((s) => [s, { rank: "白金", center: "新竹中心" }])),
    push: async (sub: string, msg: { title: string }) => void pushed.push({ sub, title: msg.title }),
    skip: async () => new Set(["f"]),
  };
  const r = await startBroadcast(d, { sub: "p", name: "會員p" }, "週末上課", broadcastFilter({}), "p");
  assert.equal(await runBroadcast(d, r.id, 10_000), true);
  assert.deepEqual(pushed, [{ sub: "a", title: "會員p" }], "只發給 a：自己、創辦人不發；推播標題是發的人");
  const room = await chatRoom(db, who("a"), await openConv(db, who("a"), "p", undefined, true));
  assert.equal(room.peer.sub, "p");
  assert.equal(room.msgs[0]?.body, "週末上課");
  assert.equal((await broadcastInfo(d, "p")).list.length, 1);
  assert.equal((await broadcastInfo(d, "")).list.length, 0, "秘書的紀錄看不到夥伴自己發的");
});

test("會後會：填同一位白金領導人的人＝同一組（含領導人），可以聊天、分頁列得出來", async () => {
  const { clearChatDirectory, chatDirectory, ensurePeople, liveFor } = await import("../src/core/chat-directory.ts");
  const { amgFirst } = await import("../src/core/chat-amg-centers.ts");
  clearChatMemo();
  clearChatDirectory();
  const main = createTestDb();
  const chat = createTestDb({ chat: true });
  for (const [sub, name] of [["me", "杜杜龍"], ["L", "領導人甲"], ["a", "組員乙"], ["b", "別組丙"], ["n", "沒填丁"]]) await main.prepare("INSERT INTO member_profiles (sub, name, avatar) VALUES (?, ?, '')").bind(sub, name).run();
  const amg: Record<string, string | null> = { me: "領導人甲", a: "領導人甲", b: "某某人", n: "無" };
  const dir = await chatDirectory({
    main,
    members: async () => (await main.prepare("SELECT sub, name, avatar FROM member_profiles").all<{ sub: string; name: string; avatar: string }>()).results,
    centers: async (subs) => new Map(subs.map((s) => [s, "台北中心"])),
    uplines: async (subs) => new Map(subs.map((s) => [s, { platinum: null, diamond: null }])),
    afterMeeting: async (subs) => new Map(subs.map((s) => [s, amg[s] ?? null])),
  });
  const me = { sub: "me", name: "杜杜龍", avatar: "", centerKey: "台北中心", centerLabel: "台北中心", rankLabel: "" };
  const live = liveFor(dir, me);
  assert.deepEqual(live.amg?.sort(), ["L", "a"], "同組的人＋領導人，不含別組、沒填的");
  assert.deepEqual(liveFor(dir, { ...me, sub: "L", name: "領導人甲" }).amg?.sort(), ["a", "me"], "領導人看得到自己帶的小組");
  const code = await touchChatPerson(chat, me);
  await ensurePeople(chat, dir, live.amg ?? []);
  assert.deepEqual((await chatFriends(chat, me, code, live)).amg.map((p) => p.sub).sort(), ["L", "a"]);
  const conv = await openConv(chat, me, "a", live);
  await sendMsg(chat, me, conv, { body: "會後見" });
  assert.deepEqual((await chatHome(chat, me, "amg", "time", "", live)).convs.map((v) => v.peer.sub), ["a"]);
  assert.equal(await amgFirst(main, "台中中心"), true, "預設：台中、高雄、民權開頭是會後會");
  assert.equal(await amgFirst(main, "新竹中心"), false);
});

test("長按訊息：回覆帶出原訊息、收回後兩邊顯示已收回但資料庫原文保留", async () => {
  const { recallMsg, findInConv } = await import("../src/core/chat.ts");
  const a = who("ra"), b = who("rb");
  const db = await setup(a, b);
  await addFriendBySub(db, a, { sub: "rb", name: b.name, avatar: "" });
  const conv = await openConv(db, a, "rb");
  const m1 = (await sendMsg(db, a, conv, { body: "明天上課" })).msg;
  const m2 = (await sendMsg(db, b, conv, { body: "好的", replyTo: m1.seq })).msg;
  assert.deepEqual(m2.reply, { seq: m1.seq, name: a.name, text: "明天上課" });
  await assert.rejects(recallMsg(db, b, conv, m1.seq), /只能收回自己/);
  await recallMsg(db, a, conv, m1.seq);
  const room = await chatRoom(db, b, conv);
  assert.equal(room.msgs[0]?.recalled, true);
  assert.equal(room.msgs[0]?.body, "");
  assert.deepEqual((await chatRoom(db, b, conv, { after: m2.seq })).recalled, [m1.seq], "定時更新也知道被收回");
  assert.deepEqual(await findInConv(db, b, conv, "上課"), [], "搜尋不到收回的");
  const raw = testRoom(db, conv).handle("raw", { sub: a.sub, seq: m1.seq }) as { body: string } | null;
  assert.equal(raw?.body, "明天上課", "資料庫原文永久保留");
});

test("分享（轉傳）：選的訊息依序送給勾選的好友，附帶的一句話接在後面；收回的不轉；搜尋以出現次數計；背景時不算已讀", async () => {
  const { forwardMsgs, recallMsg, findInConv } = await import("../src/core/chat.ts");
  const a = who("fa"), b = who("fb"), c = who("fc");
  const db = await setup(a, b, c);
  await addFriendBySub(db, a, { sub: "fb", name: b.name, avatar: "" });
  await addFriendBySub(db, a, { sub: "fc", name: c.name, avatar: "" });
  const conv = await openConv(db, a, "fb");
  const m1 = (await sendMsg(db, a, conv, { body: "深耕深耕" })).msg;
  const m2 = (await sendMsg(db, b, conv, { body: "第二則" })).msg;
  const m3 = (await sendMsg(db, a, conv, { body: "收回的" })).msg;
  await recallMsg(db, a, conv, m3.seq);
  assert.deepEqual(await findInConv(db, a, conv, "深耕"), [m1.seq, m1.seq], "同一則出現兩次算兩筆");
  const done = await forwardMsgs(db, a, conv, [m1.seq, m2.seq, m3.seq], ["fc"], undefined, "給你看");
  assert.deepEqual(done, ["fc"]);
  const to = await openConv(db, a, "fc");
  const room = await chatRoom(db, c, to, { seen: false });
  assert.deepEqual(room.msgs.map((m) => m.body), ["深耕深耕", "第二則", "給你看"]);
  const peer = await chatRoom(db, a, to);
  assert.equal(peer.peerRead, 0, "對方畫面在背景（seen=false）不算已讀");
  await chatRoom(db, c, to);
  assert.equal((await chatRoom(db, a, to)).peerRead, 3, "真的打開才算已讀");
});

test("刪除訊息：整筆刪掉不留痕跡、只能刪自己的、清單預覽與未讀數跟著改、編號不重複", async () => {
  const { eraseMsgs } = await import("../src/core/chat.ts");
  const a = who("ea"), b = who("eb");
  const db = await setup(a, b);
  await addFriendBySub(db, a, { sub: "eb", name: b.name, avatar: "" });
  const conv = await openConv(db, a, "eb");
  const m1 = (await sendMsg(db, a, conv, { body: "第一則" })).msg;
  const m2 = (await sendMsg(db, a, conv, { body: "重複", meta: JSON.stringify({ bc: 7 }) })).msg;
  const m3 = (await sendMsg(db, a, conv, { body: "重複", meta: JSON.stringify({ bc: 7 }) })).msg;
  assert.equal(await eraseMsgs(db, b, conv, { seqs: [m1.seq] }), 0, "不能刪別人的");
  assert.equal(await eraseMsgs(db, a, conv, { bc: 7 }), 2);
  const room = await chatRoom(db, b, conv);
  assert.deepEqual(room.msgs.map((m) => m.body), ["第一則"], "對方畫面上完全不見、也沒有已收回");
  assert.deepEqual((await chatRoom(db, b, conv, { after: m3.seq })).erased, [m2.seq, m3.seq], "開著的畫面知道要拿掉");
  const home = await chatHome(db, b, "all", "time", "");
  const row = home.convs.find((v) => v.id === conv)!;
  assert.equal(row.lastText, "第一則", "清單預覽改成剩下的最後一則");
  const m4 = (await sendMsg(db, a, conv, { body: "新的" })).msg;
  assert.ok(m4.seq > m3.seq, "新訊息編號不會和刪掉的重複");
});
