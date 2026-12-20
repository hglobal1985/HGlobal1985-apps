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
  const moved = await applyMerge({ DB: db }, K, D);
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
