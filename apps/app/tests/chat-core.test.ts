/** 聊天畫面的純計算：時間、網址、排列、即時送來的事怎麼放進清單。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { HQ_PEER, type ChatMsg, type ChatPeer, type ChatRow } from "@shared/chat.ts";
import { blankRow, clockText, convOf, countWord, dayText, isFriendCode, keepPages, linesOf, listTime, mediaBox, merge, peerTitle, pieces, putHome, urlsOf, verGap, withAi, type HomeView, type Out } from "@/features/chat/core.ts";

const peer = (id: string, name: string, center: string | null = "示範一中心"): ChatPeer => ({ id, name, avatar: null, code: null, rankName: null, badge: null, center: center ? { id: "u1", name: center } : null, registered: true }) as ChatPeer;
const at = (min: number): string => new Date(Date.UTC(2026, 11, 26, 4, min)).toISOString();
const msg = (seq: number, mine: boolean, body = `第${seq}則`, x: Partial<ChatMsg> = {}): ChatMsg => ({ seq, mine, kind: "text", body, at: at(seq), ...x });
const row = (id: number | null, who: string, x: Partial<ChatRow> = {}): ChatRow => ({ ...blankRow(peer(who, who)), id, text: "舊的", at: at(0), ...x });
const home = (x: Partial<HomeView> = {}): HomeView => ({ v: "a:3", items: [row(1, "甲", { unread: 1, auto: ["center"] }), row(2, "乙")], next: null, pins: [], unread: { all: 1, center: 1 }, top: null, ...x });

test("網址上只有數字＝聊天室編號，不可以當成少打 TW 的會員編號；TW 編號、短碼才是加好友", () => {
  for (const id of ["1", "128", "1000003"]) assert.deepEqual([convOf(id), isFriendCode(id)], [Number(id), false], id);
  for (const id of ["TW1000003", "tw1000003-1", "ABCDEFGH23"]) assert.deepEqual([convOf(id), isFriendCode(id)], [null, true], id);
  assert.deepEqual([convOf("hq"), isFriendCode("hq")], [null, false]);
});

test("時間照看的人那裡的時鐘寫；今天寫幾點、昨天、再久寫日期", () => {
  const now = new Date(2026, 11, 26, 20, 0);
  const local = (d: number, h: number, m = 5) => new Date(2026, 11, d, h, m).toISOString();
  assert.equal(clockText(local(26, 9)), "上午 9:05");
  assert.equal(clockText(local(26, 0)), "上午 12:05");
  assert.equal(clockText(local(26, 13)), "下午 1:05");
  assert.deepEqual([listTime(local(26, 9), now), listTime(local(25, 23), now), listTime(local(1, 9), now), listTime("", now)], ["上午 9:05", "昨天", "12/1", ""]);
  assert.deepEqual([dayText(local(26, 1), now), dayText(local(25, 1), now), dayText(local(24, 1), now)], ["今天", "昨天", "12月24日 週四"]);
  assert.equal(dayText(new Date(2025, 0, 3).toISOString(), now), "2025年1月3日 週五");
});
test("名字後面接中心，去掉「中心」兩個字；總部不接", () => {
  assert.equal(peerTitle(peer("a", "王示範")), "王示範・示範一");
  assert.equal(peerTitle({ ...peer("a", "王示範"), center: { id: "c", name: "示範一中心 195" } } as never), "王示範・示範一", "後面的代碼不寫");
  assert.equal(peerTitle(peer("a", "王示範", null)), "王示範");
  assert.equal(peerTitle(HQ_PEER), "寰宇總部");
});
test("只有網址會變連結；搜尋的字照出現次數標", () => {
  const p = pieces("看這裡 https://a.example/x?y=1，謝謝");
  assert.deepEqual(p.map((x) => x.url ?? x.text), ["看這裡 ", "https://a.example/x?y=1", "，謝謝"]);
  assert.deepEqual(urlsOf("https://a.example https://a.example"), ["https://a.example"]);
  const h = pieces("水和杯子，水要先準備", "水", 2);
  assert.deepEqual(h.map((x) => x.hit), [2, undefined, 3, undefined]);
  assert.equal(h.map((x) => x.text).join(""), "水和杯子，水要先準備");
  assert.equal(countWord("AbabAB", "ab"), 3);
});
test("新舊兩段合在一起：同一則用新的，照順序", () => {
  assert.deepEqual(merge([msg(1, true), msg(2, true)], [msg(3, true)]).map((m) => m.seq), [1, 2, 3]);
  const m = merge([msg(1, true), msg(3, true)], [msg(2, false), msg(3, true, "改過")]);
  assert.deepEqual(m.map((x) => x.body), ["第1則", "第2則", "改過"]);
});
test("一列一列排：日期、還沒看的從對方的第一則標、還在路上的接在最後，傳到以後鑰匙不變", () => {
  const items = [msg(1, false), msg(2, true, "我的", { cid: "x1" }), msg(3, false), msg(4, false)];
  const out: Out = { cid: "x2", room: "1", m: msg(0, true, "在路上", { at: at(9), cid: "x2" }), state: "wait" };
  const now = new Date(at(20));
  const l = linesOf(items, [out], 2, now);
  assert.deepEqual(l.map((x) => x.t), ["day", "msg", "msg", "new", "msg", "msg", "msg"]);
  assert.deepEqual(l.filter((x) => x.t === "msg").map((x) => [x.key, x.first]), [["s1", true], ["x1", true], ["s3", true], ["s4", false], ["x2", true]]);
  const later = linesOf([...items, msg(5, true, "在路上", { cid: "x2" })], [out], null, now);
  assert.equal(later.at(-1)!.key, "x2");
  assert.equal(later.filter((x) => x.key === "x2").length, 1);
});
test("即時送來新訊息：移到最上面、未讀加一；自己傳的歸零；總部的事不動自己的清單", () => {
  const got = putHome(home(), { t: "msg", c: 2, m: msg(9, false, "你好"), peer: peer("乙", "乙"), u: 2 }, { sec: false, live: true });
  assert.equal(got.sure, true);
  assert.deepEqual(got.h.items.map((r) => [r.peer.id, r.unread, r.text]), [["乙", 1, "你好"], ["甲", 1, "舊的"]]);
  assert.equal(got.h.unread.all, 2);
  const mine = putHome(home(), { t: "msg", c: 1, m: msg(9, true, "好"), peer: peer("甲", "甲") }, { sec: false, live: true }).h;
  assert.deepEqual([mine.items[0]!.unread, mine.unread.center], [0, 0]);
  const box = putHome(home(), { t: "msg", c: 7, as: "sec", m: msg(1, false), peer: peer("丙", "丙") }, { sec: false, live: true });
  assert.equal(box.h.items.length, 2);
});
test("清單上沒有的人先放上去、再問一次；釘選的不換位置；看過了歸零", () => {
  const fresh = putHome(home(), { t: "msg", c: 5, m: msg(1, false), peer: peer("新", "新") }, { sec: false, live: true });
  assert.deepEqual([fresh.sure, fresh.h.items[0]!.peer.id], [false, "新"]);
  const pinned = putHome(home({ pins: [row(3, "釘", { pinned: true })] }), { t: "msg", c: 3, m: msg(9, false), peer: peer("釘", "釘") }, { sec: false, live: true }).h;
  assert.deepEqual([pinned.pins[0]!.unread, pinned.items[0]!.peer.id], [1, "甲"]);
  assert.equal(putHome(home(), { t: "read", c: 1, me: true, seq: 9 }, { sec: false, live: true }).h.items[0]!.unread, 0);
});
test("版本差幾次；重抓第一頁時，已經翻到的後面幾頁留著", () => {
  assert.deepEqual([verGap("a:3", "a:5"), verGap("a:3", "b:4"), verGap("", "a:1")], [2, null, null]);
  const old = home({ items: [row(1, "甲"), row(2, "乙"), row(3, "丙")], next: null });
  const kept = keepPages(old, home({ items: [row(3, "丙"), row(1, "甲")], next: "x" }));
  assert.deepEqual(kept.items.map((r) => r.peer.id), ["丙", "甲", "乙"]);
});
test("照片的大小：橫的一樣寬、直的照比例、不會太高", () => {
  assert.deepEqual(mediaBox(16 / 9), { w: 220, h: 124 });
  assert.deepEqual(mediaBox(0.5), { w: 130, h: 260 });
  assert.equal(mediaBox(0.2).h, 300);
});

test("「AI 某某」照時間排進對話裡；還有下一頁時，比最後一個對話更舊的先不列", () => {
  const ai = (id: string, min: number) => ({ id, face: { id, name: id, avatar: null }, text: "", at: at(min) });
  const ids = (list: readonly { id: unknown }[]) => list.map((x) => x.id);
  const rows = [row(1, "甲", { at: at(5) }), row(2, "乙", { at: at(3) })];
  assert.deepEqual(ids(withAi(rows, [ai("a", 4), ai("b", 1)], { more: false, old: false })), [1, "a", 2, "b"]);
  assert.deepEqual(ids(withAi(rows, [ai("a", 4), ai("b", 1)], { more: true, old: false })), [1, "a", 2]);
  assert.deepEqual(ids(withAi([...rows].reverse(), [ai("a", 4), ai("b", 9)], { more: true, old: true })), [2, "a", 1]);
  assert.deepEqual(ids(withAi([], [ai("a", 4)], { more: false, old: false })), ["a"]);
});
