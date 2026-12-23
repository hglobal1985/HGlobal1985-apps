import assert from "node:assert/strict";
import { test } from "node:test";
import { applyMerge, moveMemberData } from "../src/core/member-merge.ts";
import { createTestDb } from "./sqlite-d1.ts";

const K = "01a1c47e-ebf6-7329-ac6c-0b1af4f1ee80";
const D = "01a1c4cb-b43b-77ca-9908-00389198119d";

test("帳號合併：被併掉那位的資料搬到保留的那位，兩邊都有的留保留那筆，可重複執行", async () => {
  const db = createTestDb();
  const lesson = (await db.prepare("SELECT id, course_id FROM lessons LIMIT 1").first<{ id: string; course_id: string }>())!;
  await db.batch([
    db.prepare("INSERT INTO member_profiles (sub, name) VALUES (?, '保留'), (?, '被併')").bind(K, D),
    db.prepare("INSERT INTO lesson_watch (member_sub, lesson_id, course_id, ratio, position_sec) VALUES (?, ?, ?, 0.2, 10), (?, ?, ?, 0.9, 90)").bind(K, lesson.id, lesson.course_id, D, lesson.id, lesson.course_id),
    db.prepare("INSERT INTO notifications (id, recipient_sub, title, body) VALUES ('n1', ?, 't', 'b')").bind(D),
  ]);
  // Cloudflare 自己放在資料庫裡的隱藏表（_cf_…）正式站不准讀，讀了整個搬家會失敗（2026-12-22～23 每小時失敗）：不可以碰
  await db.prepare('CREATE TABLE "_cf_KV" (member_sub TEXT)').run();
  await db.prepare('INSERT INTO "_cf_KV" VALUES (?)').bind(D).run();
  const moved = await applyMerge({ DB: db }, K, D);
  assert.equal((await db.prepare('SELECT member_sub AS s FROM "_cf_KV"').first<{ s: string }>())!.s, D);
  assert.ok(moved > 0);
  const w = await db.prepare("SELECT member_sub, ratio, position_sec FROM lesson_watch").all<{ member_sub: string; ratio: number; position_sec: number }>();
  assert.deepEqual(JSON.parse(JSON.stringify(w.results)), [{ member_sub: K, ratio: 0.9, position_sec: 90 }]);
  assert.equal((await db.prepare("SELECT recipient_sub FROM notifications WHERE id = 'n1'").first<{ recipient_sub: string }>())!.recipient_sub, K);
  assert.deepEqual(JSON.parse(JSON.stringify((await db.prepare("SELECT sub, name FROM member_profiles").all()).results)), [{ sub: K, name: "保留" }]);
  assert.deepEqual(JSON.parse(JSON.stringify((await db.prepare("SELECT dropped, kept FROM member_merges").all()).results)), [{ dropped: D, kept: K }]);
  // 再做一次不會多改
  assert.equal(await moveMemberData(db, K, D), 0);
  // 編號不合、同一人：不動
  assert.equal(await moveMemberData(db, K, K), 0);
  assert.equal(await moveMemberData(db, K, "x' OR 1=1"), 0);
});

test("帳號合併：聊天資料庫也搬", async () => {
  const db = createTestDb();
  const chat = createTestDb({ chat: true });
  await chat.prepare("INSERT INTO chat_friends (sub, friend_sub, at) VALUES (?1, 'x-friend-0001', 1), (?2, 'x-friend-0001', 2), (?1, ?2, 3)").bind(K, D).run();
  await applyMerge({ DB: db, CHAT: chat }, K, D);
  assert.deepEqual(JSON.parse(JSON.stringify((await chat.prepare("SELECT sub, friend_sub FROM chat_friends").all()).results)), [{ sub: K, friend_sub: "x-friend-0001" }]);
});

test("帳號合併：兩個帳號都和同一個人聊過，併成同一個對話、依時間排；只有被併掉那邊聊過的整個改過來", async () => {
  const { chatRoom, clearChatMemo, openConv, sendMsg, touchChatPerson } = await import("../src/core/chat.ts");
  clearChatMemo();
  const db = createTestDb();
  const chat = createTestDb({ chat: true }) as import("../src/core/chat.ts").ChatDb;
  const P = "peer-00000001", Q = "peer-00000002";
  const me = (sub: string) => ({ sub, name: sub.slice(0, 6), avatar: "", centerKey: "c1", centerLabel: "新竹中心", rankLabel: "" });
  for (const s of [K, D, P, Q]) await touchChatPerson(chat, me(s));
  const tick = () => new Promise((r) => setTimeout(r, 3));
  const ck = await openConv(chat, me(K), P, undefined, true);
  const cd = await openConv(chat, me(D), P, undefined, true);
  const cq = await openConv(chat, me(D), Q, undefined, true);
  await sendMsg(chat, me(K), ck, { body: "K1" }); await tick();
  await sendMsg(chat, me(D), cd, { body: "D1" }); await tick();
  await sendMsg(chat, me(P), cd, { body: "P→D" }); await tick();
  await sendMsg(chat, me(P), ck, { body: "P→K", replyTo: 1 }); await tick();
  await sendMsg(chat, me(D), cd, { body: "D2", replyTo: 2 }); await tick();
  await sendMsg(chat, me(Q), cq, { body: "Q1" });

  await applyMerge({ DB: db, CHAT: chat, rooms: chat.rooms }, K, D);
  await applyMerge({ DB: db, CHAT: chat, rooms: chat.rooms }, K, D); // 再做一次不會重複
  clearChatMemo();
  const list = (await chat.prepare("SELECT sub, conv_id, peer_sub, unread FROM chat_members ORDER BY sub, conv_id").all<{ sub: string; conv_id: number; peer_sub: string; unread: number }>()).results;
  assert.deepEqual(list.filter((r) => r.sub === K).map((r) => [r.conv_id, r.peer_sub]), [[ck, P], [cq, Q]], "保留帳號只剩一個和 P 的對話＋搬過來的 Q");
  assert.equal(list.filter((r) => r.sub === P).length, 1, "P 那邊也只剩一個對話");
  const room = await chatRoom(chat, me(K), ck, { seen: false });
  assert.deepEqual(room.msgs.map((m) => m.body), ["K1", "D1", "P→D", "P→K", "D2"], "依時間排在同一個對話");
  assert.ok(room.msgs.filter((m) => m.body !== "P→D" && m.body !== "P→K").every((m) => m.mine), "被併掉帳號傳的也算保留帳號的");
  assert.equal(room.msgs.find((m) => m.body === "D2")!.reply!.seq, 3, "回覆引用換成新編號（P→D 現在是第 3 則）");
  assert.equal(room.msgs.find((m) => m.body === "P→K")!.reply!.seq, 1);
  const pr = await chatRoom(chat, me(P), ck, { seen: false });
  assert.equal(pr.msgs.length, 5);
  const conv = (await chat.prepare("SELECT a_sub, b_sub FROM chat_convs WHERE id = ?").bind(cq).first<{ a_sub: string; b_sub: string }>())!;
  assert.deepEqual([conv.a_sub, conv.b_sub], [K, Q].sort(), "搬過來的對話照規則排 a < b");
  assert.deepEqual((await chatRoom(chat, me(Q), cq, { seen: false })).msgs.map((m) => m.body), ["Q1"]);
  assert.equal((await chat.prepare("SELECT COUNT(*) AS n FROM chat_convs WHERE a_sub = ?1 OR b_sub = ?1").bind(D).first<{ n: number }>())!.n, 0);
});
