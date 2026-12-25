/** 聊天室裡面：舊網站建的房間換成新程式後訊息都還在、重送不會變兩則、收回、群發、備份放得回去。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { ChatInbox as OldInbox, ChatRoom as OldRoom } from "../../launch/src/chat-do.ts";
import { type ThingClass, fakeDo } from "../../../packages/devkit/src/index.ts";
import { ChatInbox, ChatRoom } from "../src/domains/chat/rooms.ts";

const old = (x: unknown) => x as ThingClass;
const now = (n = 0) => new Date(Date.UTC(2026, 11, 20, 1, 0, n)).toISOString();
type Fake = ReturnType<typeof fakeDo>;
async function call<T = any>(d: Fake, name: string, op: string, body: unknown): Promise<T> {
  const r = (await (await d.get(d.idFromName(name)).fetch(`https://chat/${op}`, { method: "POST", body: JSON.stringify(body) })).json()) as { data?: T; err?: { code: string } };
  if (r.err) throw new Error(r.err.code);
  return r.data as T;
}
const say = (d: Fake, who: string, text: string, o: Record<string, unknown> = {}) => call(d, "c7", "send", { sub: who, at: now(), msgs: [{ kind: "text", body: text, ...(o.cid ? { cid: o.cid } : {}) }], reply: o.reply ?? null, names: { amy: "林示範", bob: "王範例" }, meta: {} });

test("舊網站建的房間，換成新程式後訊息、已讀、收回、清掉的編號都還在", async () => {
  const d = fakeDo(old(OldRoom));
  await call(d, "c7", "init", { a: "amy", b: "bob" });
  // 舊程式一次只送一則，引用由伺服器先查好放在 meta。
  await call(d, "c7", "send", { sub: "amy", at: now(1), kind: "text", body: "早安" });
  await call(d, "c7", "send", { sub: "bob", at: now(2), kind: "image", body: "合照.jpg", ref: "file-1", meta: JSON.stringify({ reply: { seq: 1, name: "林示範", text: "早安" } }) });
  await call(d, "c7", "send", { sub: "amy", at: now(3), kind: "text", body: "打錯字" });
  await call(d, "c7", "recall", { sub: "amy", seq: 3, at: now(4) });
  await call(d, "c7", "bcast", { sub: "amy", at: now(5), bc: 9, msgs: [{ kind: "text", body: "大家好" }] });
  await call(d, "c7", "erase", { sub: "amy", bc: 9, by: "amy" });
  const before = d.raw("c7").prepare("SELECT seq, by_sub, kind, body, ref, meta, at FROM msgs ORDER BY seq").all();
  const kv = d.raw("c7").prepare("SELECT k, v FROM kv ORDER BY k").all();

  d.use(ChatRoom as unknown as ThingClass);
  const page = await call(d, "c7", "page", { sub: "bob" });
  assert.deepEqual(d.raw("c7").prepare("SELECT seq, by_sub, kind, body, ref, meta, at FROM msgs ORDER BY seq").all(), before);
  assert.deepEqual(d.raw("c7").prepare("SELECT k, v FROM kv WHERE k <> 'cid' ORDER BY k").all(), kv, "只多一個「欄位加過了」的記號");
  assert.deepEqual(page.msgs.map((m: any) => [m.seq, m.by_sub, m.body]), [[1, "amy", "早安"], [2, "bob", "合照.jpg"], [3, "amy", "打錯字"]]);
  assert.equal(JSON.parse(page.msgs[1].meta).reply.text, "早安");
  assert.ok(JSON.parse(page.msgs[2].meta).recalled);
  assert.equal(page.last, 4, "刪掉的編號不會再用");
  const next = await say(d, "bob", "新網站的第一則");
  assert.equal(next.msgs[0].seq, 5);
  // 睡著再醒來、同一間再開一次都不會出事。
  d.sleep();
  assert.equal((await call(d, "c7", "page", { sub: "amy" })).msgs.length, 4);
  await assert.rejects(call(d, "c7", "page", { sub: "eve" }), /not_found/);
});

test("舊網站的旗子換成新程式後接著數", async () => {
  const d = fakeDo(old(OldInbox));
  const ask = async (op: string) => ((await (await d.get("amy").fetch(`https://chat/${op}`, { method: "POST", body: "{}" })).json()) as { data: any }).data;
  await ask("bump");
  const was = String(await ask("bump"));
  d.use(ChatInbox as unknown as ThingClass);
  assert.equal((await ask("ver")).v, was);
  assert.equal((await ask("tell")).v, `${was.split(":")[0]}:3`);
});

test("同一則重送只會有一則；未讀數是實際數出來的", async () => {
  const d = fakeDo(ChatRoom as unknown as ThingClass);
  await assert.rejects(call(d, "c7", "page", { sub: "amy" }), /room_uninit/);
  await call(d, "c7", "init", { members: ["amy", "bob"] });
  const a = await say(d, "amy", "哈囉", { cid: "x1" });
  const b = await say(d, "amy", "哈囉", { cid: "x1" });
  assert.deepEqual([a.fresh, b.fresh, a.msgs[0].seq, b.msgs[0].seq], [1, 0, 1, 1]);
  await say(d, "amy", "在嗎", { cid: "x2" });
  const c = await say(d, "amy", "在嗎", { cid: "x2" });
  assert.deepEqual(c.unread, { amy: 0, bob: 2 });
  const r = await call(d, "c7", "read", { sub: "bob", seq: 1 });
  assert.deepEqual([r.moved, r.read, r.left], [true, 1, 1]);
  assert.equal((await call(d, "c7", "read", { sub: "bob", seq: 1 })).moved, false);
});

test("找字、跳日期、引用、收回只能收回自己的", async () => {
  const d = fakeDo(ChatRoom as unknown as ThingClass);
  await call(d, "c7", "init", { members: ["amy", "bob"] });
  await say(d, "amy", "Hello 這是一段很長很長很長很長很長很長很長很長很長很長的中文字，要找得到");
  await say(d, "bob", "hello hello", { reply: 1 });
  assert.deepEqual(await call(d, "c7", "find", { sub: "amy", q: "HELLO" }), [1, 2, 2]);
  assert.deepEqual(await call(d, "c7", "find", { sub: "amy", q: "很長很長很長很長很長很長很長很長很長很長的中文字" }), [1]);
  assert.equal(await call(d, "c7", "date", { sub: "amy", from: now(-5) }), 1);
  await assert.rejects(call(d, "c7", "recall", { sub: "amy", seq: 2, at: now() }), /not_mine/);
  const gone = await call(d, "c7", "recall", { sub: "bob", seq: 2, at: now() });
  assert.deepEqual([gone.done, gone.wasLast, gone.msg.seq], [true, true, 2]);
  const p = await call(d, "c7", "page", { sub: "amy", after: 2 });
  assert.deepEqual([p.recalled, p.msgs], [[2], []], "開著的畫面往回看，知道第 2 則被收回了");
});

test("沒讀的比一頁多：從第一則沒讀的開始；和總部的對話永遠停在最新的", async () => {
  const d = fakeDo(ChatRoom as unknown as ThingClass);
  for (const [name, members] of [["c1", ["amy", "bob"]], ["c2", ["@secretary", "bob"]]] as const) {
    await call(d, name, "init", { members });
    for (let i = 0; i < 4; i++) await call(d, name, "send", { sub: members[0], at: now(i), msgs: Array.from({ length: 50 }, (_, k) => ({ kind: "text", body: `第 ${i * 50 + k + 1} 則` })), names: {}, meta: {} });
    await call(d, name, "read", { sub: "bob", seq: 20 });
  }
  const a = await call(d, "c1", "page", { sub: "bob", open: true });
  assert.deepEqual([a.msgs[0].seq, a.msgs.at(-1).seq, a.more, a.read], [18, 200, true, 20]);
  const b = await call(d, "c2", "page", { sub: "bob", open: true });
  assert.deepEqual([b.msgs.length, b.msgs.at(-1).seq], [40, 200]);
  const up = await call(d, "c2", "page", { sub: "bob", before: b.msgs[0].seq });
  assert.equal(up.msgs.at(-1).seq, b.msgs[0].seq - 1, "往上翻接得起來，不重複也不漏");
});

test("備份：一頁一頁匯出，放回空的房間，內容一樣", async () => {
  const d = fakeDo(ChatRoom as unknown as ThingClass);
  await call(d, "c7", "init", { members: ["amy", "bob"] });
  for (let i = 0; i < 7; i++) await say(d, i % 2 ? "bob" : "amy", `第 ${i} 則`, { cid: `k${i}` });
  await call(d, "c7", "recall", { sub: "amy", seq: 3, at: now() });
  for (let after = 0; ; ) {
    const p = await call(d, "c7", "export", { after, limit: 3 });
    const r = await call(d, "c8", "fill", { ...p, after });
    assert.equal(r.ok, true);
    if (!p.more) break;
    after = p.msgs.at(-1).seq;
  }
  assert.deepEqual(await call(d, "c8", "export", { after: 0 }), await call(d, "c7", "export", { after: 0 }));
  assert.equal((await call(d, "c8", "fill", { msgs: [], after: 0, members: ["amy", "bob"] })).ok, false, "已經有訊息的房間不會被蓋掉");
});
