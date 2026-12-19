import assert from "node:assert/strict";
import { test } from "node:test";
import { chatRoom, chatVer, clearChatMemo, openConv, sendMsg, touchChatPerson, chatUnreadTotal, searchMyMsgs, type ChatMe } from "../src/core/chat.ts";
import { createTestDb, testRoom } from "./sqlite-d1.ts";

// 聊天擴充到 20 萬人（杜杜龍 2026-12-19，第一優先是穩定）：訊息存在每個對話的小房間、清單變化用信箱旗子版本號。
const who = (sub: string): ChatMe => ({ sub, name: `會員${sub}`, avatar: "", centerKey: "c1", centerLabel: "新竹中心", rankLabel: "白金" });
async function setup(...people: ChatMe[]) {
  clearChatMemo();
  const db = createTestDb({ chat: true });
  for (const p of people) await touchChatPerson(db, p);
  return db;
}

test("信箱旗子：有新訊息、讀了，版本才會變；沒變的時候版本一樣", async () => {
  const a = who("a"), b = who("b");
  const db = await setup(a, b);
  const id = await openConv(db, a, "b");
  const v0 = await chatVer(db, ["b"]);
  assert.equal(await chatVer(db, ["b"]), v0, "沒有任何變化：版本一樣");
  await sendMsg(db, a, id, { body: "你好" });
  const v1 = await chatVer(db, ["b"]);
  assert.notEqual(v1, v0, "收到新訊息：版本變了");
  await chatRoom(db, b, id, { after: 0, seen: false });
  assert.equal(await chatVer(db, ["b"]), v1, "沒真的在看：不算已讀、版本不變");
  assert.equal(await chatUnreadTotal(db, "b"), 1);
  await chatRoom(db, b, id, { after: 0, seen: true });
  assert.notEqual(await chatVer(db, ["b"]), v1, "讀了：版本變了（底部數字會更新）");
  assert.equal(await chatUnreadTotal(db, "b"), 0);
});

test("舊對話的房間還不知道成員：第一次用到自動從聊天資料庫補上；不是成員一律找不到", async () => {
  const a = who("a"), b = who("b");
  const db = await setup(a, b);
  // 模擬改版前就建立的對話（房間沒被告知成員）
  await db.prepare("INSERT INTO chat_convs (a_sub, b_sub, created_at) VALUES ('a', 'b', '2026-12-18')").run();
  const id = (await db.prepare("SELECT id FROM chat_convs WHERE a_sub = 'a'").first<{ id: number }>())!.id;
  await db.batch([db.prepare("INSERT INTO chat_members (sub, conv_id, peer_sub) VALUES ('a', ?, 'b')").bind(id), db.prepare("INSERT INTO chat_members (sub, conv_id, peer_sub) VALUES ('b', ?, 'a')").bind(id)]);
  await sendMsg(db, a, id, { body: "舊對話" });
  assert.deepEqual((await chatRoom(db, b, id)).msgs.map((m) => m.body), ["舊對話"]);
  await assert.rejects(chatRoom(db, who("x"), id), /找不到這個聊天室/);
  await assert.rejects(chatRoom(db, a, 99999), /找不到這個聊天室/);
});

test("房間編號一次只發一個：同時送很多則也不會重複、不會漏", async () => {
  const a = who("a"), b = who("b");
  const db = await setup(a, b);
  const id = await openConv(db, a, "b");
  await Promise.all(Array.from({ length: 30 }, (_, i) => sendMsg(db, i % 2 ? a : b, id, { body: `第${i}則` })));
  const seqs = (await chatRoom(db, a, id)).msgs.map((m) => m.seq);
  assert.deepEqual(seqs, Array.from({ length: 30 }, (_, i) => i + 1));
  assert.equal(testRoom(db, id).handle("count", { sub: "a" }), 30);
  assert.equal((await db.prepare("SELECT last_seq FROM chat_members WHERE sub = 'b' AND conv_id = ?").bind(id).first<{ last_seq: number }>())!.last_seq, 30, "清單列記到最後一則");
});

test("聊天首頁搜尋：分散在各房間的訊息都找得到，新的在前", async () => {
  const a = who("a"), b = who("b"), c = who("c");
  const db = await setup(a, b, c);
  const ab = await openConv(db, a, "b");
  const ac = await openConv(db, a, "c");
  await sendMsg(db, b, ab, { body: "麵包好吃" });
  await new Promise((r) => setTimeout(r, 5));
  await sendMsg(db, c, ac, { body: "買麵包" });
  const hits = await searchMyMsgs(db, a, "麵包");
  assert.deepEqual(hits.map((h) => [h.convId, h.body]), [[ac, "買麵包"], [ab, "麵包好吃"]]);
});
