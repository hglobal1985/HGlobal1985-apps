import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAT_BC_ALL, CHAT_SECRETARY } from "../src/contract/chat.ts";
import { bcCatchUp, broadcastCount, broadcastFilter, broadcastInfo, clearBcMemo, editBroadcast, eraseBroadcast, goLive, hideBroadcast, startBroadcast, testBroadcast, tickBroadcasts, type BcDeps } from "../src/core/chat-broadcast.ts";
import { chatHome, chatRoom, chatUnreadTotal, clearChatMemo, convBetween, openConv, secretaryMe, sendMsg, searchPeople, setSecretaries, touchChatPerson, type ChatMe } from "../src/core/chat.ts";
import { createTestDb } from "./sqlite-d1.ts";

const p = (sub: string, rank = "白金", center = "新竹中心"): ChatMe => ({ sub, name: `會員${sub}`, avatar: "", centerKey: center, centerLabel: center, rankLabel: rank });
type Roster = { sub: string; name: string; avatar: string; rank: string; center: string; system?: string; year?: string; ident?: string; duties?: string[] };
const ROSTER: Roster[] = [
  { sub: "a", name: "會員a", avatar: "", rank: "鑽石", center: "新竹中心", system: "寰宇", year: "2019", ident: "business", duties: ["president"] },
  { sub: "b", name: "會員b", avatar: "", rank: "鑽石", center: "台北中心", ident: "consumer" },
  { sub: "c", name: "會員c", avatar: "", rank: "白金", center: "新竹中心", ident: "business", duties: ["super_admin", "secretary"] },
  { sub: "n", name: "會員n", avatar: "", rank: "", center: "", ident: "non_amway" },
];
/** c＝秘書（發送者）。opened＝已經進過聊天名錄的會員。 */
async function setup(opened: string[] = ["a", "b", "c", "n"], roster = ROSTER) {
  clearChatMemo();
  clearBcMemo();
  const db = createTestDb({ chat: true });
  for (const s of opened) await touchChatPerson(db, p(s));
  await setSecretaries(db, [{ sub: "c", name: "會員c" }]);
  const pushed: { sub: string; title: string; link: string }[] = [];
  const d: BcDeps = {
    chat: db,
    members: async (after, limit) => roster.filter((m) => m.sub > after).slice(0, limit),
    classify: async (subs) => new Map(roster.filter((m) => subs.includes(m.sub)).map((m) => [m.sub, { rank: m.rank, center: m.center, system: m.system ?? "", year: m.year ?? "", ident: m.ident ?? "" }])),
    duties: async () => new Map(roster.map((m) => [m.sub, m.duties ?? []])),
    push: async (sub, msg) => (pushed.push({ sub, title: msg.title, link: msg.link }), 1),
  };
  const secText = async (sub: string) => (await chatHome(db, p(sub), "all", "time", "")).secretary?.lastText ?? "";
  return { db, d, pushed, secText };
}
const BY = { sub: "c", name: "會員c" };

test("群發新架構：按下發送只記一筆；會員打開 App（bcCatchUp）才放進對話、未讀＋1；重複呼叫不會重複；推播一位一次", async () => {
  const { db, d, pushed, secText } = await setup();
  const r = await startBroadcast(d, BY, "下週課表已公告", broadcastFilter({}));
  assert.equal(r.total, 3, "全體 4 位，不寄給發的人自己");
  assert.deepEqual(pushed.map((x) => x.sub).sort(), ["a", "b", "n"], "推播馬上發，發的人自己不推");
  assert.equal(pushed[0]!.link, `/chat/to?sub=${encodeURIComponent(CHAT_SECRETARY)}`);
  assert.equal(await convBetween(db, CHAT_SECRETARY, "a"), 0, "還沒打開 App：對話還沒建立");
  assert.equal(await bcCatchUp(d, "a"), true);
  assert.equal(await secText("a"), "下週課表已公告");
  assert.equal(await chatUnreadTotal(db, "a"), 1);
  // 同時來兩個請求、或記憶體被清掉重來：都不會重複
  clearBcMemo();
  await db.prepare("UPDATE chat_people SET bc_rev = 0 WHERE sub = 'a'").run();
  assert.equal(await bcCatchUp(d, "a"), false, "房間裡已經有這次群發，不再放一次");
  assert.equal(await chatUnreadTotal(db, "a"), 1);
  assert.equal(await bcCatchUp(d, "c"), false, "發的人自己不收");
  assert.equal(await chatUnreadTotal(db, "c"), 0);
  // 秘書信箱不會因為群發冒出一堆對話
  assert.equal((await chatHome(db, secretaryMe(), "all", "time", "")).convs.length, 0);
  const info = await broadcastInfo(d);
  assert.equal(info.list[0]!.pushN, 3);
  assert.equal(info.list[0]!.state, "live");
  assert.equal(info.idents.business, 2);
  assert.equal(info.duties?.president, 1);
});

test("群發新架構：會員讀了＝已讀人數＋1（只算一次）；進來之前的未讀數回給畫面放分隔列", async () => {
  const { db, d } = await setup();
  await startBroadcast(d, BY, "第一則", broadcastFilter({}));
  await startBroadcast(d, BY, "第二則", broadcastFilter({}));
  await bcCatchUp(d, "a");
  const conv = await convBetween(db, CHAT_SECRETARY, "a");
  const room = await chatRoom(db, p("a"), conv);
  assert.deepEqual(room.msgs.map((m) => m.body), ["第一則", "第二則"]);
  assert.equal(room.unreadWas, 2, "進來之前有 2 則未讀");
  assert.equal(await chatUnreadTotal(db, "a"), 0, "點進去＝全部已讀");
  await chatRoom(db, p("a"), conv);
  const info = await broadcastInfo(d);
  assert.deepEqual(info.list.map((b) => b.readN), [1, 1], "兩則各 1 人已讀，再打開不會重複算");
});

test("群發新架構：全體群發之後才註冊的新會員也看得到；有篩選條件的名單在發出當下固定", async () => {
  const { db, d, secText } = await setup(["a", "c"]);
  await startBroadcast(d, BY, "給全體", broadcastFilter({}));
  await startBroadcast(d, BY, "只給鑽石", broadcastFilter({ ranks: ["鑽石"] }));
  // z 之後才註冊（不在發出當下的名冊裡）
  await touchChatPerson(db, p("z"));
  await bcCatchUp(d, "z");
  const zr = await chatRoom(db, p("z"), await convBetween(db, CHAT_SECRETARY, "z"));
  assert.deepEqual(zr.msgs.map((m) => m.body), ["給全體"], "新會員只看得到全體群發，看不到當時的篩選群發");
  await bcCatchUp(d, "a");
  assert.equal(await secText("a"), "只給鑽石");
  assert.equal(await chatUnreadTotal(db, "a"), 2);
});

test("群發篩選：六類條件、每一類的「全部」＝有任何一個值的人、職務讀不到就不能用職務篩選", async () => {
  const { d } = await setup();
  const n = (f: Parameters<typeof broadcastFilter>[0]) => broadcastCount(d, broadcastFilter(f));
  assert.equal(await n({}), 4);
  assert.equal(await n({ ranks: ["鑽石"] }), 2);
  assert.equal(await n({ ranks: ["鑽石"], centers: ["新竹中心"] }), 1, "不同類都選＝都要符合");
  assert.equal(await n({ systems: ["寰宇"], years: ["2019"] }), 1);
  assert.equal(await n({ idents: ["business"] }), 2, "身份：安麗事業經營者");
  assert.equal(await n({ idents: ["consumer", "non_amway"] }), 2);
  assert.equal(await n({ duties: ["president"] }), 1, "職務：會長");
  assert.equal(await n({ duties: [CHAT_BC_ALL] }), 2, "職務選全部＝有任何職務的人");
  assert.equal(await n({ centers: [CHAT_BC_ALL] }), 3, "中心選全部＝有填中心的人");
  await assert.rejects(broadcastCount({ ...d, duties: async () => null }, broadcastFilter({ duties: ["president"] })), /超級管理員/);
  await assert.rejects(startBroadcast({ ...d, classify: async () => undefined }, BY, "x", broadcastFilter({ ranks: ["鑽石"] })), /會員中心/);
  await assert.rejects(startBroadcast(d, BY, "  ", broadcastFilter({})), /訊息/);
});

test("群發新架構：修改已發出的文字（已經放進對話的也換掉、還沒拿到的直接拿到新的）；收回＝已拿到的刪掉、沒拿到的不會再拿到", async () => {
  const { db, d, secText } = await setup();
  const r = await startBroadcast(d, BY, "有錯字的公吿", broadcastFilter({}));
  await bcCatchUp(d, "a");
  await editBroadcast(d, r.id, "", "有錯字的公告");
  assert.equal(await bcCatchUp(d, "a"), true);
  assert.equal(await secText("a"), "有錯字的公告", "清單預覽也換成新的");
  assert.equal(await chatUnreadTotal(db, "a"), 1, "修改不會多一則未讀");
  await bcCatchUp(d, "b");
  assert.equal(await secText("b"), "有錯字的公告");
  await assert.rejects(editBroadcast(d, r.id, "someone-else", "x"), /找不到/);
  await eraseBroadcast(d, r.id, "");
  await bcCatchUp(d, "a");
  const room = await chatRoom(db, p("a"), await convBetween(db, CHAT_SECRETARY, "a"));
  assert.equal(room.msgs.length, 0, "已經拿到的：從對話刪掉");
  assert.equal(await chatUnreadTotal(db, "a"), 0, "還沒讀的未讀數一起扣掉");
  await bcCatchUp(d, "n");
  assert.equal(await convBetween(db, CHAT_SECRETARY, "n"), 0, "還沒拿到的：不會再拿到");
  // 紀錄保留、標成已收回；收回後才能刪除，刪了之後還沒打開 App 的人照樣收得回
  assert.equal((await broadcastInfo(d)).list[0]?.state, "erased");
  const live = await startBroadcast(d, BY, "還沒收回的", broadcastFilter({}));
  await assert.rejects(hideBroadcast(d, live.id, ""), /先收回/);
  await assert.rejects(hideBroadcast(d, r.id, "someone-else"), /找不到/);
  assert.equal(await chatUnreadTotal(db, "b"), 0, "b 沒有再打開 App，收回當下就已經刪掉了");
  await hideBroadcast(d, r.id, "");
  assert.deepEqual((await broadcastInfo(d)).list.map((b) => b.id), [live.id]);
  await bcCatchUp(d, "b");
  assert.equal(await secText("b"), "還沒收回的");
  assert.equal(await chatUnreadTotal(db, "b"), 1, "已刪除紀錄的那則仍從 b 的對話收回");
});

test("群發新架構：附件接在文字後面一則一則送；修改只換文字那一則", async () => {
  const { db, d } = await setup();
  const r = await startBroadcast(d, BY, "請看附件", broadcastFilter({}), "", { parts: [{ kind: "image", body: "課表.jpg", ref: "item1" }, { kind: "text", body: "課程 https://learn.hglobal1985.com/x" }] });
  await bcCatchUp(d, "a");
  const conv = await convBetween(db, CHAT_SECRETARY, "a");
  let room = await chatRoom(db, p("a"), conv, { seen: false });
  assert.deepEqual(room.msgs.map((m) => [m.kind, m.body, (m as { ref?: string }).ref ?? ""]), [["text", "請看附件", ""], ["image", "課表.jpg", "item1"], ["text", "課程 https://learn.hglobal1985.com/x", ""]]);
  assert.equal(await chatUnreadTotal(db, "a"), 3);
  await editBroadcast(d, r.id, "", "請看附件（更新）");
  await bcCatchUp(d, "a");
  room = await chatRoom(db, p("a"), conv, { seen: false });
  assert.deepEqual(room.msgs.map((m) => m.body), ["請看附件（更新）", "課表.jpg", "課程 https://learn.hglobal1985.com/x"]);
  // 只有附件、沒有文字也可以發，但不能修改
  const r2 = await startBroadcast(d, BY, "", broadcastFilter({}), "", { parts: [{ kind: "file", body: "a.pdf", ref: "item2" }] });
  await assert.rejects(editBroadcast(d, r2.id, "", "x"), /不能修改/);
});

test("群發新架構：預約發送——時間沒到看不到、不推播；到了才生效（只會生效一次）", async () => {
  const { db, d, pushed, secText } = await setup();
  const at = new Date(Date.now() + 3600_000).toISOString();
  const r = await startBroadcast(d, BY, "明天的公告", broadcastFilter({}), "", { sendAt: at });
  assert.equal(pushed.length, 0);
  assert.equal(await bcCatchUp(d, "a"), false);
  assert.equal((await broadcastInfo(d)).list[0]!.state, "sched");
  assert.equal(await goLive(d, r.id), false, "時間還沒到");
  await db.prepare("UPDATE chat_broadcasts SET send_at = ? WHERE id = ?").bind(new Date(Date.now() - 1000).toISOString(), r.id).run();
  clearBcMemo();
  // 會員打開 App 剛好碰到時間到了：當場生效
  assert.equal(await bcCatchUp(d, "a"), true);
  assert.equal(await secText("a"), "明天的公告");
  assert.equal(pushed.length, 3);
  assert.equal(await goLive(d, r.id), false, "不會生效第二次");
  await tickBroadcasts(d);
  assert.equal(pushed.length, 3);
  // 預約中的可以取消
  const r2 = await startBroadcast(d, BY, "要取消的", broadcastFilter({}), "", { sendAt: at });
  await eraseBroadcast(d, r2.id, "");
  await db.prepare("UPDATE chat_broadcasts SET send_at = ? WHERE id = ?").bind(new Date(Date.now() - 1000).toISOString(), r2.id).run();
  await tickBroadcasts(d);
  assert.equal(pushed.length, 3, "取消的預約不會發");
});

test("群發新架構：夥伴用自己的身分發（不必是好友、不發給自己和寰宇創辦人），紀錄各看各的；先傳給自己看", async () => {
  const { db, d, pushed } = await setup();
  const dd: BcDeps = { ...d, skip: async () => new Set(["n"]) };
  const r = await startBroadcast(dd, { sub: "a", name: "會員a" }, "週末上課", broadcastFilter({}), "a");
  assert.equal(r.total, 2, "b、c；自己和創辦人不發");
  assert.deepEqual(pushed.map((x) => [x.sub, x.title]).sort(), [["b", "會員a"], ["c", "會員a"]]);
  await bcCatchUp(dd, "b");
  const room = await chatRoom(db, p("b"), await openConv(db, p("b"), "a", undefined, true));
  assert.equal(room.peer.sub, "a");
  assert.equal(room.msgs[0]?.body, "週末上課");
  await bcCatchUp(dd, "n");
  assert.equal(await convBetween(db, "a", "n"), 0);
  assert.equal((await broadcastInfo(dd, "a")).list.length, 1);
  assert.equal((await broadcastInfo(dd, "")).list.length, 0, "秘書的紀錄看不到夥伴自己發的");
  // 先傳給自己：用總部身分傳進發送者自己和總部的對話，不算一次群發
  const conv = await testBroadcast(d, { sub: "c", name: "會員c", avatar: "" }, "試傳內容", []);
  const mine = await chatRoom(db, p("c"), conv);
  assert.equal(mine.msgs[0]?.body, "試傳內容");
  assert.equal(mine.peer.sub, CHAT_SECRETARY);
  assert.equal((await broadcastInfo(d, "")).list.length, 0);
});

test("群發新架構：舊做法（v1）已經複製進對話的群發——收回照樣從每個人的對話刪掉，新會員不會補到舊的", async () => {
  const { db, d } = await setup();
  // 模擬舊資料：v1 的群發已經在 a 的對話裡
  await db.prepare("INSERT INTO chat_broadcasts (id, by_sub, by_name, body, total, sent, status, created_at, sender, v, state, rev, live_at) VALUES (1, 'c', '會員c', '舊公告', 3, 3, 'done', '2026-12-22T00:00:00.000Z', '', 1, 'live', 1, '2026-12-22T00:00:00.000Z')").run();
  await db.prepare("UPDATE chat_people SET bc_rev = 1").run();
  const conv = await openConv(db, secretaryMe(), "a", undefined, true);
  await sendMsg(db, secretaryMe(), conv, { body: "舊公告", meta: JSON.stringify({ by: "c", name: "會員c", bc: 1 }) });
  await touchChatPerson(db, p("z"));
  await db.prepare("UPDATE chat_people SET bc_rev = 0 WHERE sub = 'z'").run();
  clearBcMemo();
  await bcCatchUp(d, "z");
  assert.equal(await convBetween(db, CHAT_SECRETARY, "z"), 0, "舊做法的群發不補給新會員");
  await eraseBroadcast(d, 1, "");
  await bcCatchUp(d, "a");
  assert.equal((await chatRoom(db, p("a"), conv)).msgs.length, 0);
});

test("收回（杜杜龍 2026-12-22）：不用等會員打開 App，當下就從每個人的聊天室刪掉；重複的副本一起刪；再按一次不會說找不到；對話空了就不留在秘書信箱", async () => {
  const { db, d } = await setup();
  const r = await startBroadcast(d, BY, "要收回的公告", broadcastFilter({}));
  for (const s of ["a", "b"]) await bcCatchUp(d, s);
  const conv = await convBetween(db, CHAT_SECRETARY, "a");
  await sendMsg(db, secretaryMe(), conv, { body: "要收回的公告", meta: JSON.stringify({ by: "c", name: "會員c", bc: r.id }) }); // 舊版曾經重複放了兩則
  await openConv(db, p("b"), CHAT_SECRETARY, undefined, true).then((c) => sendMsg(db, p("b"), c, { body: "收到謝謝" }));
  await eraseBroadcast(d, r.id, "");
  assert.equal((await chatRoom(db, p("a"), conv)).msgs.length, 0);
  assert.equal(await chatUnreadTotal(db, "a"), 0);
  assert.deepEqual((await chatRoom(db, p("b"), await convBetween(db, CHAT_SECRETARY, "b"))).msgs.map((m) => m.body), ["收到謝謝"], "會員自己寫的不動");
  assert.deepEqual((await chatHome(db, secretaryMe(), "all", "time", "")).convs.map((v) => v.peer.sub), ["b"], "空的對話不留在清單");
  assert.equal((await broadcastInfo(d)).list[0]!.sweeping, false);
  await eraseBroadcast(d, r.id, "");
});

test("收回在背景做時失敗：這一輪不算完成，排程會整輪重做到清乾淨", async () => {
  const { db, d } = await setup();
  const r = await startBroadcast(d, BY, "要收回的公告", broadcastFilter({}));
  await bcCatchUp(d, "a");
  const jobs: unknown[] = [];
  const q: BcDeps = { ...d, enqueue: async (j) => void jobs.push(j) };
  await eraseBroadcast(q, r.id, "");
  assert.equal(jobs.length, 1);
  assert.equal((await broadcastInfo(d)).list[0]!.sweeping, true, "背景還沒跑＝還在清");
  await tickBroadcasts(d);
  assert.equal(await chatUnreadTotal(db, "a"), 1, "才剛開始，先不重做");
  await db.prepare("UPDATE chat_broadcasts SET sweep_at = '2026-01-01T00:00:00.000Z'").run(); // 背景工作掉了、超過 10 分鐘
  await tickBroadcasts(d);
  assert.equal(await chatUnreadTotal(db, "a"), 0);
  assert.equal((await broadcastInfo(d)).list[0]!.sweeping, false);
});

test("搜尋名字：資料庫裡所有跟我有關係的人都找得到；秘書可以找全部會員（含還沒進過聊天的）；特殊符號不當萬用字元", async () => {
  const { db } = await setup();
  const names = async (me: ChatMe, q: string, extra: { sub: string; name: string; avatar: string }[] = []) => (await searchPeople(db, me, q, undefined, extra)).map((x) => x.sub).sort();
  assert.deepEqual(await names(secretaryMe(), "會員", [{ sub: "z", name: "會員z", avatar: "" }, { sub: "a", name: "會員a", avatar: "" }]), ["a", "b", "c", "n", "z"]);
  assert.deepEqual(await names(secretaryMe(), "%"), []);
  await sendMsg(db, p("n"), await openConv(db, p("n"), CHAT_SECRETARY, undefined, true), { body: "你好" });
  assert.ok((await searchPeople(db, secretaryMe(), "會員n"))[0]!.convId > 0, "聊過的帶對話編號");
});
