import assert from "node:assert/strict";
import { test } from "node:test";
import { CHAT_PAGE, CHAT_REL, chatAddUrl, chatCodeOf, chatPreview } from "../src/contract/chat.ts";
import { addFriendByCode, chatFriends, chatHome, chatRoom, chatUnreadTotal, clearChatMemo, openConv, pinConv, saveDownline, sendMsg, touchChatPerson, type ChatMe } from "../src/core/chat.ts";
import { createTestDb } from "./sqlite-d1.ts";

const who = (sub: string, center = "hsinchu"): ChatMe => ({ sub, name: `會員${sub}`, avatar: "", centerKey: center, centerLabel: center ? "新竹中心" : "", rankLabel: "白金" });
async function setup(...people: ChatMe[]) {
  clearChatMemo();
  const db = createTestDb({ chat: true });
  const codes = new Map<string, string>();
  for (const p of people) codes.set(p.sub, await touchChatPerson(db, p));
  return { db, codes };
}

test("短碼：掃到網址或短碼都讀得出來；清單預覽文字", () => {
  assert.equal(chatCodeOf("https://learn.hglobal1985.com/chat/add?c=ABCD2345XY"), "ABCD2345XY");
  assert.equal(chatCodeOf(" ABCD2345XY "), "ABCD2345XY");
  assert.equal(chatCodeOf("https://example.com/"), "");
  // 會員編號加好友網址（杜杜龍 2026-12-18）
  assert.equal(chatCodeOf("https://learn.hglobal1985.com/chat/add?TW9475831"), "TW9475831");
  assert.equal(chatCodeOf("https://learn.hglobal1985.com/chat/add?tw9475831-2"), "TW9475831-2");
  assert.equal(chatCodeOf("TW9475831"), "TW9475831");
  assert.equal(chatAddUrl("https://x.com", "TW9475831"), "https://x.com/chat/TW9475831");
  assert.equal(chatCodeOf("https://learn.hglobal1985.com/chat/TW9475831-1"), "TW9475831-1");
  assert.equal(chatCodeOf("https://learn.hglobal1985.com/chat/123"), "");
  assert.equal(chatAddUrl("https://x.com", "ABCD2345XY"), "https://x.com/chat/add?c=ABCD2345XY");
  assert.equal(chatPreview("text", "你好\n  今天上課嗎"), "你好 今天上課嗎");
  assert.equal(chatPreview("image", ""), "傳送了照片");
});

test("名錄：同一個人短碼不變；資料有變才更新", async () => {
  const a = who("a");
  const { db, codes } = await setup(a);
  assert.equal(await touchChatPerson(db, { ...a, name: "改名" }), codes.get("a"));
  assert.equal((await db.prepare("SELECT name FROM chat_people WHERE sub = 'a'").first<{ name: string }>())!.name, "改名");
});

test("陌生人不能直接聊天；掃行動條碼互加好友後可以；同中心直接可以", async () => {
  const a = who("a", "c1");
  const b = who("b", "c2");
  const c = who("c", "c1");
  const { db, codes } = await setup(a, b, c);
  await assert.rejects(openConv(db, a, "b"), /先加好友/);
  await assert.rejects(addFriendByCode(db, a, codes.get("a")!), /自己/);
  await assert.rejects(addFriendByCode(db, a, "ZZZZZZZZZZ"), /找不到/);
  const p = await addFriendByCode(db, a, codes.get("b")!.toLowerCase());
  assert.equal(p.sub, "b");
  assert.equal(p.rel, CHAT_REL.friend);
  const id = await openConv(db, a, "b");
  assert.equal(await openConv(db, b, "a"), id, "同兩個人永遠同一個對話");
  assert.ok(await openConv(db, a, "c"), "同中心不用加好友");
  const f = await chatFriends(db, b, codes.get("b")!);
  assert.deepEqual(f.friends.map((x) => x.sub), ["a"], "加好友是互相的");
  assert.deepEqual((await chatFriends(db, a, "")).center.map((x) => x.sub), ["c"]);
});

test("傳訊息：編號連續、對方未讀＋1、清單顯示最後一則；打開聊天室＝已讀，對方看得到已讀", async () => {
  const a = who("a");
  const b = who("b");
  const { db } = await setup(a, b);
  const id = await openConv(db, a, "b");
  assert.equal((await chatHome(db, a, "all", "time", "")).convs.length, 0, "還沒講過話的不出現在清單");
  const m1 = await sendMsg(db, a, id, { body: " 哈囉 " });
  const m2 = await sendMsg(db, a, id, { body: "在嗎" });
  assert.deepEqual([m1.msg.seq, m2.msg.seq, m1.msg.body, m1.to], [1, 2, "哈囉", "b"]);
  await assert.rejects(sendMsg(db, a, id, { body: "   " }), /請輸入/);
  await assert.rejects(sendMsg(db, who("x"), id, { body: "亂入" }), /找不到這個聊天室/);
  assert.equal(await chatUnreadTotal(db, "b"), 2);
  assert.equal(await chatUnreadTotal(db, "a"), 0);
  const home = await chatHome(db, b, "all", "time", "");
  assert.deepEqual([home.convs[0]!.lastText, home.convs[0]!.unread, home.convs[0]!.lastMine, home.unread.all, home.unread.center], ["在嗎", 2, false, 2, 2]);
  assert.equal((await chatHome(db, b, "all", "read", "")).convs.length, 0);
  assert.equal((await chatHome(db, b, "all", "unread", "")).convs.length, 1);
  assert.equal((await chatRoom(db, a, id)).peerRead, 0, "對方還沒讀");
  const room = await chatRoom(db, b, id);
  assert.deepEqual(room.msgs.map((m) => [m.seq, m.mine, m.body]), [[1, false, "哈囉"], [2, false, "在嗎"]], "舊的在前、最新的在下面");
  assert.equal(await chatUnreadTotal(db, "b"), 0);
  assert.equal((await chatRoom(db, a, id)).peerRead, 2, "對方讀了");
  await sendMsg(db, b, id, { body: "在" });
  assert.deepEqual((await chatRoom(db, a, id, { after: 2 })).msgs.map((m) => m.body), ["在"], "只拿新的");
});

test("聊天室往上翻：一次一頁，歷史再多也只讀那一頁", async () => {
  const a = who("a");
  const b = who("b");
  const { db } = await setup(a, b);
  const id = await openConv(db, a, "b");
  for (let i = 1; i <= 95; i++) await sendMsg(db, a, id, { body: `第${i}則` });
  const last = await chatRoom(db, a, id);
  assert.equal(last.msgs.length, 40);
  assert.equal(last.more, true);
  assert.deepEqual([last.msgs[0]!.seq, last.msgs[39]!.seq], [56, 95]);
  const older = await chatRoom(db, a, id, { before: 56 });
  assert.deepEqual([older.msgs[0]!.seq, older.msgs[39]!.seq, older.more], [16, 55, true]);
  assert.equal((await chatRoom(db, a, id, { before: 16 })).more, false);
});

test("清單分頁、分類與釘選：釘選最多 5 個、排最前面；上線／下線從團隊名單來", async () => {
  const me = who("me");
  const others = Array.from({ length: CHAT_PAGE + 8 }, (_, i) => who(`p${String(i).padStart(2, "0")}`));
  const far = who("far", "c9");
  const { db, codes } = await setup(me, far, ...others);
  await saveDownline(db, me, [{ sub: "far", name: "遠方", avatar: "", centerLabel: "台北", rankLabel: "" }, { sub: "new1", name: "還沒開過 App", avatar: "", centerLabel: "", rankLabel: "" }]);
  const ids: number[] = [];
  for (const o of others) {
    const id = await openConv(db, me, o.sub);
    ids.push(id);
    await sendMsg(db, o, id, { body: `我是${o.sub}` });
    await new Promise((r) => setTimeout(r, 2));
  }
  const farId = await openConv(db, far, "me");
  await sendMsg(db, far, farId, { body: "上線好" });
  const p1 = await chatHome(db, me, "all", "time", "");
  assert.equal(p1.convs.length, CHAT_PAGE);
  assert.equal(p1.convs[0]!.peer.sub, "far");
  assert.ok(p1.next);
  const p2 = await chatHome(db, me, "all", "time", p1.next);
  assert.equal(p2.convs.length, 9);
  assert.equal(new Set([...p1.convs, ...p2.convs].map((c) => c.id)).size, CHAT_PAGE + 9, "兩頁不重複、不漏");
  assert.deepEqual((await chatHome(db, me, "down", "time", "")).convs.map((c) => c.peer.sub), ["far"]);
  assert.deepEqual((await chatHome(db, far, "up", "time", "")).convs.map((c) => c.peer.sub), ["me"]);
  assert.equal((await chatHome(db, me, "center", "time", "")).convs.length, CHAT_PAGE, "同中心的第一頁");
  assert.deepEqual([p1.unread.all, p1.unread.down, p1.unread.center, p1.unread.friend], [CHAT_PAGE + 9, 1, CHAT_PAGE + 8, CHAT_PAGE + 9], "好友＝同中心＋上線＋下線＋自己加的");
  const fr = await chatFriends(db, me, codes.get("me")!);
  assert.deepEqual(fr.down.map((x) => x.sub).sort(), ["far", "new1"]);
  for (let i = 0; i < 5; i++) await pinConv(db, "me", ids[i]!, true);
  await assert.rejects(pinConv(db, "me", ids[6]!, true), /最多只能釘選 5 個/);
  const pinned = await chatHome(db, me, "all", "time", "");
  assert.deepEqual(pinned.convs.slice(0, 5).map((c) => c.pinned), [true, true, true, true, true]);
  assert.equal(pinned.convs.length, 5 + CHAT_PAGE);
  await pinConv(db, "me", ids[0]!, false);
  await pinConv(db, "me", ids[6]!, true);
});
