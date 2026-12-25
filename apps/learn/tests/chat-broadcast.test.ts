/** 群發：名單對不對、每個人只收到一次、修改和收回真的換掉與拿乾淨、預約、誰看過；以及合併帳號、每週備份。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { gunzipSync } from "node:zlib";
import { BACKUP_DIR, backupRooms } from "../src/domains/chat/backup.ts";
import { catchUp } from "../src/domains/chat/broadcast-in.ts";
import { patrol } from "../src/domains/chat/broadcast.ts";
import { room, settle } from "../src/domains/chat/reach.ts";
import { Job } from "../src/kernel/jobs.ts";
import { mergeMember } from "../src/kernel/tables.ts";
import { start as begin } from "./chat-world.ts";

async function start() {
  const w = await begin();
  const deps = { roster: w.roster, id: w.id };
  const job = () => new Job(w.env, w.exec, deps, "test", 1, 12);
  /** 這位打開 App（問一次紅點），再打開和某人的對話，回看到的訊息。 */
  const sees = async (who: string, from = "@secretary"): Promise<string[]> => {
    w.env.MEMORY!.notes.clear();
    await w.as(who).get("/notices/pulse");
    await w.drain();
    const row = w.env.CHAT.raw.prepare("SELECT conv_id FROM chat_members WHERE sub = ? AND peer_sub = ?").get(who, from) as { conv_id: number } | undefined;
    return row ? (await w.as(who).get(`/chat/${row.conv_id}?open=1`)).body.items.map((m: any) => m.body) : [];
  };
  const cast = async (who: string, d: object) => {
    const r = await w.as(who).post("/chat/broadcast", { sender: "hq", body: "", parts: [], filter: {}, ...d });
    await w.drain(true);
    return r;
  };
  const sum = (sql: string, ...v: unknown[]) => Number(Object.values(w.env.CHAT.raw.prepare(sql).get(...(v as never[])) as object)[0]);
  return Object.assign(w, { job, sees, cast, sum });
}

test("總部發給全體：每個人只收到一次、響一次；之後才加入的人也收得到；發的人自己不收", async () => {
  const w = await start();
  await w.phone("partner");
  await w.sees("partner"); // 已經登記進名錄
  const r = await w.cast("secretary", { body: "明天停電，課程改線上", parts: [{ kind: "contact", id: "president", name: "" }] });
  assert.deepEqual([r.status, r.body.item.state, r.body.item.to, r.body.item.total], [200, "live", "全體會員", 10]);
  assert.equal(w.o.pushes.length, 1, "有開手機通知的人馬上響");
  assert.deepEqual(await w.sees("partner"), ["明天停電，課程改線上", "會長範例"]);
  assert.deepEqual(await w.sees("partner"), ["明天停電，課程改線上", "會長範例"], "再打開還是只有一次");
  assert.equal((await w.as("partner").get("/notices/pulse")).body.chat, 2);
  assert.deepEqual(await w.sees("newbie"), ["明天停電，課程改線上", "會長範例"], "第一次打開聊天的人也有");
  assert.deepEqual(await w.sees("secretary"), []);
  assert.deepEqual((await w.list("secretary", "?as=sec")).items, [], "沒聊過的人不會因為群發就排進總部的信箱");
  // 看過：人數、誰看過、誰還沒看
  const conv = w.sum("SELECT conv_id FROM chat_members WHERE sub = 'partner' AND peer_sub = '@secretary'");
  await w.as("partner").post(`/chat/${conv}/read`, { seq: 2 });
  await w.drain();
  const id = r.body.item.id;
  const log = (await w.as("secretary").get("/chat/broadcast?sender=hq")).body.items[0];
  assert.deepEqual([log.readN, log.pushN, log.by], [1, 1, "祕書範例"]);
  assert.deepEqual((await w.as("secretary").get(`/chat/broadcast/${id}/readers?seen=1`)).body.items.map((x: any) => x.peer.id), ["partner"]);
  const not = (await w.as("secretary").get(`/chat/broadcast/${id}/readers?seen=0`)).body.items.map((x: any) => x.peer.id);
  assert.ok(!not.includes("partner") && !not.includes("secretary") && not.includes("newbie"));
});

test("修改：已經放進對話的那一則換成新的、還沒打開的人直接看到新的，不再響一次；收回：全部拿乾淨，再按一次也可以", async () => {
  const w = await start();
  await w.phone("partner");
  const id = (await w.cast("secretary", { body: "七點上課", parts: [{ kind: "contact", id: "president", name: "" }] })).body.item.id;
  await w.sees("partner");
  await w.as("secretary").post(`/chat/broadcast/${id}/edit`, { body: "改成八點上課" });
  await w.drain(true);
  assert.deepEqual([await w.sees("partner"), await w.sees("newbie")], [["改成八點上課", "會長範例"], ["改成八點上課", "會長範例"]]);
  assert.equal(w.o.pushes.length, 1);
  const him = await w.live("partner");
  const conv = w.sum("SELECT conv_id FROM chat_members WHERE sub = 'partner' AND peer_sub = '@secretary'");
  await w.say("partner", conv, "收到");
  assert.equal((await w.as("partner").post(`/chat/broadcast/${id}/erase`, {})).status, 404, "不是秘書不能收回");
  await w.as("secretary").post(`/chat/broadcast/${id}/erase`, {});
  await w.drain(true);
  assert.deepEqual(him.events().filter((e) => e.t === "gone").map((e) => e.seqs), [[1, 2]], "開著的畫面馬上拿掉");
  assert.deepEqual((await w.as("partner").get(`/chat/${conv}`)).body.items.map((m: any) => m.body), ["收到"], "不用等他打開，背景就清好了");
  assert.deepEqual([await w.sees("newbie"), await w.sees("consumer")], [[], []], "還沒打開過的人永遠不會看到");
  assert.equal((await w.as("newbie").get("/notices/pulse")).body.chat, 0, "未讀數一起減掉");
  const again = await w.as("secretary").post(`/chat/broadcast/${id}/erase`, {});
  assert.deepEqual([again.status, again.body.item.state], [200, "erased"], "再按一次＝再清一遍，不是找不到");
  await w.drain(true);
  assert.equal(w.sum("SELECT sweep_left FROM chat_broadcasts WHERE id = ?", id), 0);
  assert.equal((await w.as("secretary").post(`/chat/broadcast/${id}/edit`, { body: "x" })).status, 400);
  assert.equal((await w.as("secretary").post(`/chat/broadcast/${id}/hide`, {})).status, 200);
  assert.deepEqual((await w.as("secretary").get("/chat/broadcast?sender=hq")).body.items, []);
});

test("用自己的身分：要有中心職務；照條件挑人；不寄給創辦人；沒有人符合就說", async () => {
  const w = await start();
  assert.deepEqual((await w.as("partner").get("/chat/broadcast/access")).body.senders, []);
  assert.equal((await w.cast("partner", { sender: "me", body: "hi" })).status, 403);
  assert.deepEqual((await w.as("president").get("/chat/broadcast/access")).body.senders, ["me"]);
  assert.equal((await w.cast("president", { sender: "hq", body: "hi" })).status, 403);
  const all = (await w.as("president").post("/chat/broadcast/count", { sender: "me", filter: {} })).body.n;
  assert.equal(all, 9, "十一位登記的，扣掉自己和創辦人");
  const f = { units: ["u1"], roles: ["*"] };
  assert.equal((await w.as("president").post("/chat/broadcast/count", { sender: "me", filter: f })).body.n, 3, "一中心而且有職務的：總召、秘書、音控");
  assert.equal((await w.cast("president", { sender: "me", body: "開會", filter: { units: ["u3"] } })).status, 400);
  const r = await w.cast("president", { sender: "me", body: "一中心開會", filter: f });
  assert.equal(r.body.item.to, "示範一中心；有職務的");
  assert.deepEqual([await w.sees("sound", "president"), await w.sees("partner", "president"), await w.sees("founder", "president")], [["一中心開會"], [], []]);
  const o = (await w.as("president").get("/chat/broadcast/options")).body;
  assert.deepEqual([o.all, o.units.map((x: any) => x.label), o.kinds.length], [11, ["示範一中心", "示範二中心"], 3]);
  assert.equal((await w.as("partner").get("/chat/broadcast/options")).status, 403);
  // 先傳給自己看：不算進紀錄
  assert.equal((await w.as("president").post("/chat/broadcast/test", { sender: "me", body: "試試看", parts: [] })).status, 200);
  assert.deepEqual(await w.sees("president"), ["試試看"]);
  assert.equal(w.sum("SELECT COUNT(*) FROM chat_broadcasts"), 1);
});

test("預約：時間到才發、只發一次；到時間前可以取消", async () => {
  const w = await start();
  const soon = new Date(Date.now() + 3600_000).toISOString();
  const a = (await w.cast("secretary", { body: "預約的", sendAt: soon })).body.item;
  const b = (await w.cast("secretary", { body: "取消的", sendAt: soon })).body.item;
  assert.deepEqual([a.state, await w.sees("partner")], ["sched", []]);
  assert.equal((await w.as("secretary").post(`/chat/broadcast/${b.id}/erase`, {})).body.item.state, "off");
  assert.equal((await w.cast("secretary", { body: "太久", sendAt: "2099-01-01T00:00:00.000Z" })).status, 400);
  w.env.CHAT.raw.prepare("UPDATE chat_broadcasts SET send_at = '2026-01-01T00:00:00.000Z'").run();
  w.env.MEMORY!.notes.clear();
  await Promise.all([patrol(w.job()), catchUp(w.job(), "partner"), catchUp(w.job(), "newbie")]);
  await w.drain(true);
  assert.deepEqual([await w.sees("partner"), await w.sees("newbie")], [["預約的"], ["預約的"]]);
  assert.equal(w.sum("SELECT COUNT(DISTINCT rev) FROM chat_broadcasts WHERE state = 'live'"), 1);
});

test("群發放進某個人的對話失敗：不影響其他人，下次會補上，不會漏", async () => {
  const w = await start();
  await w.sees("partner");
  await w.cast("secretary", { body: "第一則" });
  const real = w.env.CHAT_ROOM.get;
  (w.env.CHAT_ROOM as { get: unknown }).get = () => ({ fetch: async () => { throw new Error("連不上"); } });
  assert.deepEqual(await w.sees("partner").catch(() => []), []);
  (w.env.CHAT_ROOM as { get: unknown }).get = real;
  assert.deepEqual(await w.sees("partner"), ["第一則"]);
});

test("兩個帳號合併：和同一個人的兩個對話接成一間、照時間排；只有一邊聊過的換人；做到一半也看得到", async () => {
  const w = await start();
  const [a, b] = [await w.open("partner", "president"), await w.open("partner2", "president")];
  await w.say("partner", a, "一");
  await w.say("partner2", b, "二");
  await w.say("president", b, "三", { reply: 1 });
  await w.say("partner", a, "四");
  const only = await w.open("partner2", "sound");
  await w.say("sound", only, "只和舊帳號聊過");
  const both = await w.open("partner", "partner2");
  await w.say("partner", both, "自己和自己");
  await w.as("president").post(`/chat/${b}/pin`, { on: true });
  await w.as("newbie").post("/chat/friends", { id: "partner2" });
  // partner2 併進 partner
  const job = w.job();
  await mergeMember(w.env, w.app.tables, "partner2", "partner", "k1", new Date().toISOString());
  await w.app.domains.find((d) => d.name === "chat")!.merged!(job, "partner2", "partner");
  // 背景還沒做，就有人打開換過人的那一間：先改好再給他看
  assert.deepEqual((await w.as("partner").get(`/chat/${only}`)).body.items.map((m: any) => m.body), ["只和舊帳號聊過"]);
  await w.drain(true);
  await settle(w.job());
  assert.equal(w.sum("SELECT COUNT(*) FROM chat_joins"), 0);
  const page = (await w.as("president").get(`/chat/${a}`)).body;
  assert.deepEqual(page.items.map((m: any) => m.body), ["一", "二", "三", "四"]);
  assert.deepEqual(page.items[2].reply.seq, 2, "引用的編號跟著換");
  assert.equal(page.peer.name, "林示範");
  const list = await w.list("president");
  assert.deepEqual([list.pins.map((x: any) => x.id), list.pins[0].text], [[a], "四"], "釘選跟著留下的那一間");
  assert.equal((await w.as("president").get(`/chat/${b}`)).status, 404);
  assert.equal((await w.as("partner").get(`/chat/${both}`)).status, 404);
  const mine = await w.list("partner");
  assert.deepEqual([...mine.pins, ...mine.items].filter((x: any) => x.id).map((x: any) => x.peer.id).sort(), ["president", "sound"]);
  assert.ok(mine.items.some((x: any) => x.peer.id === "newbie"), "好友也一起過來");
  assert.equal((await w.as("partner").post("/chat/open", { to: "newbie" })).status, 200);
  assert.notEqual(await w.open("partner", "newbie"), b, "對話編號不可以重新用到舊的那幾間");
  await w.app.domains.find((d) => d.name === "chat")!.merged!(w.job(), "partner2", "partner");
  assert.equal((await w.as("president").get(`/chat/${a}`)).body.items.length, 4, "重做一次也不會變兩份");
});

test("每週備份：只存有變動的；收回的不留在新的備份裡；放回空房間和原本一樣；舊的八份以後才刪", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  const other = await w.open("partner", "newbie");
  await w.say("partner", id, "第一句");
  await w.say("partner", other, "另一間");
  const files = async () => (await w.env.MEDIA.list({ prefix: BACKUP_DIR })).objects.map((o) => o.key);
  const read = async (key: string) => gunzipSync(Buffer.from(await (await w.env.MEDIA.get(key))!.arrayBuffer())).toString().split("\n").map((x) => JSON.parse(x));
  await backupRooms(w.job());
  const first = await files();
  assert.equal(first.length, 1);
  assert.deepEqual((await read(first[0]!)).map((x: any) => x.conv), [id, other]);
  await backupRooms(w.job());
  assert.equal((await files()).length, 1, "沒有新訊息就不再存");
  await w.say("partner", id, "說錯了");
  await w.as("partner").post(`/chat/${id}/recall`, { seq: 2 });
  await w.drain();
  // 把上一次改成很久以前的：第九份開始才刪，而且只備份在那裡的要先重存一次
  for (let i = 0; i < 9; i++) await w.env.MEDIA.put(`${BACKUP_DIR}2026-01-0${i + 1}/x.jsonl.gz`, "x");
  w.env.CHAT.raw.prepare("UPDATE chat_backups SET day = '2026-01-01' WHERE conv_id = ?").run(other);
  await backupRooms(w.job());
  const now = await files();
  assert.deepEqual([now.some((k) => k.includes("2026-01-01")), now.some((k) => k.includes("2026-01-09"))], [false, true]);
  const newest = await read(now.filter((k) => !k.includes("2026-01-0")).sort().at(-1)!);
  assert.deepEqual(newest.map((x: any) => x.conv), [id, other]);
  // 還原：放進空的房間，內容、誰讀到哪裡都一樣
  w.env.CHAT.raw.prepare("INSERT INTO chat_convs (id, a_sub, b_sub, created_at) VALUES (77, 'x', 'y', '')").run();
  const kept = newest[0];
  assert.equal((await room<{ ok: boolean }>(w.job(), 77, "fill", kept)).ok, true);
  const copy = await room<any>(w.job(), 77, "export", {});
  assert.deepEqual([copy.msgs, copy.reads, copy.members], [kept.msgs, kept.reads, kept.members]);
});
