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

test("總部發給全體：每個人只收到一次、響一次；之後才加入的人也收得到；發的人自己和大家一模一樣", async () => {
  const w = await start();
  await w.phone("partner");
  assert.equal((await w.as("secretary").post("/push/devices", await w.o.device(2))).status, 200);
  await w.sees("partner"); // 已經登記進名錄
  await w.sees("secretary");
  const r = await w.cast("secretary", { body: "明天停電，課程改線上", parts: [{ kind: "contact", id: "president", name: "" }] });
  assert.deepEqual([r.status, r.body.item.state, r.body.item.to, r.body.item.total], [200, "live", "全體會員", 11]);
  assert.equal(w.o.pushes.length, 2, "有開手機通知的人馬上響，發的人自己也響");
  assert.equal((await w.as("secretary").get("/notices/pulse")).body.chat, 2, "發的人自己也有未讀的數字");
  assert.deepEqual(await w.sees("partner"), ["明天停電，課程改線上", "會長範例"]);
  assert.deepEqual(await w.sees("partner"), ["明天停電，課程改線上", "會長範例"], "再打開還是只有一次");
  assert.equal((await w.as("partner").get("/notices/pulse")).body.chat, 2);
  assert.deepEqual(await w.sees("newbie"), ["明天停電，課程改線上", "會長範例"], "第一次打開聊天的人也有");
  assert.deepEqual(await w.sees("secretary"), ["明天停電，課程改線上", "會長範例"]);
  // 看過：人數、誰看過、誰還沒看
  const conv = w.sum("SELECT conv_id FROM chat_members WHERE sub = 'partner' AND peer_sub = '@secretary'");
  await w.as("partner").post(`/chat/${conv}/read`, { seq: 2 });
  await w.drain();
  const id = r.body.item.id;
  const log = (await w.as("secretary").get("/chat/broadcast?sender=hq")).body.items[0];
  assert.deepEqual([log.total, log.pushN, log.putN, log.readN, log.by], [11, 2, 3, 1, "祕書範例"]);
  assert.deepEqual((await w.as("secretary").get(`/chat/broadcast/${id}/readers?seen=1`)).body.items.map((x: any) => x.peer.id), ["partner"]);
  const not = (await w.as("secretary").get(`/chat/broadcast/${id}/readers?seen=0`)).body.items.map((x: any) => x.peer.id);
  assert.ok(!not.includes("partner") && not.includes("secretary") && not.includes("newbie"));
});

test("總部信箱：每一位會員一列，顯示最新的群發，標已讀未讀；寫來還沒看的在最上面；往下一頁一頁接得上", async () => {
  const w = await start();
  const box = async (q = "") => {
    const out: any[] = [];
    for (let after = ""; ; ) {
      const p = await w.list("secretary", `?as=sec${q}${after && `&after=${encodeURIComponent(after)}`}`);
      out.push(...(p.pins ?? []), ...p.items);
      if (!p.next) return out;
      after = p.next;
    }
  };
  const look = (list: any[]) => Object.fromEntries(list.map((x) => [x.peer.id, x.unread ? `${x.unread}則:${x.text}` : `${x.text}:${x.seen ? "已讀" : "未讀"}`]));
  // 只發給一中心有職務的，再發給全體
  const talk = await w.open("newbie", "@secretary");
  await w.say("newbie", talk, "請問怎麼報名");
  await w.as("secretary").post(`/chat/${talk}/read`, { seq: 1, as: "sec" });
  await w.drain();
  await w.cast("secretary", { body: "幹部開會", filter: { units: ["u1"], roles: ["*"] } });
  const some = await box();
  assert.equal(new Set(some.map((x) => x.peer.id)).size, some.length, "一個人只有一列");
  assert.deepEqual([look(some).sound, look(some).newbie, look(some).partner], ["幹部開會:未讀", "請問怎麼報名:已讀", undefined], "不是對象、沒聊過的不列");
  assert.equal(some.at(-1).peer.id, "newbie", "照時間：群發的在前，早一點寫來的在後");
  const all = (await w.cast("secretary", { body: "年終大會", filter: {} })).body.item;
  const list = await box();
  assert.deepEqual([list.length, new Set(list.map((x) => x.peer.id)).size], [11, 11], "每一位會員都有一列，不重複");
  assert.ok(list.every((x) => x.text === "年終大會" && x.seen === false && x.at === all.liveAt), "和誰有沒有打開網站無關");
  // 看過的變已讀；寫來還沒看的跑到最上面，留著他寫的話
  await w.sees("partner");
  const conv = w.sum("SELECT conv_id FROM chat_members WHERE sub = 'partner' AND peer_sub = '@secretary'");
  await w.as("partner").post(`/chat/${conv}/read`, { seq: 1 });
  await w.sees("sound");
  await w.say("sound", w.sum("SELECT conv_id FROM chat_members WHERE sub = 'sound' AND peer_sub = '@secretary'"), "我會到");
  const now = await box();
  assert.deepEqual([now[0].peer.id, look(now).sound, look(now).partner, look(now).newbie], ["sound", "1則:我會到", "年終大會:已讀", "年終大會:未讀"]);
  assert.equal(now.length, 11);
  assert.deepEqual((await box("&sort=unread")).map((x) => x.peer.id), ["sound"]);
  assert.equal((await box("&sort=read")).length, 10);
  // 總部點進一位還沒打開過網站的人：看到的和清單上一樣，之後他自己來也不會多一份
  const him = (await w.as("secretary").post("/chat/open", { to: "consumer", as: "sec" })).body.id;
  assert.deepEqual((await w.as("secretary").get(`/chat/${him}?open=1&as=sec`)).body.items.map((m: any) => m.body), ["年終大會"]);
  assert.deepEqual(await w.sees("consumer"), ["年終大會"]);
  // 收回以後回到前一次的樣子
  await w.as("secretary").post(`/chat/broadcast/${all.id}/erase`, {});
  await w.drain(true);
  const back = look(await box());
  assert.deepEqual([back.sound, back.newbie, back.partner], ["1則:我會到", "請問怎麼報名:已讀", undefined]);
});

test("總部信箱人很多時：每一頁只讀一小段，全部接得起來、不重複", async () => {
  const w = await start();
  const add = w.env.CHAT.raw.prepare("INSERT INTO chat_bc_to (bc, sub) VALUES (?, ?)");
  const cast = (id: number, at: string) => w.env.CHAT.raw.prepare("INSERT INTO chat_broadcasts (id, by_sub, sender, parts_json, state, rev, total, created_at, send_at, live_at) VALUES (?1, 'secretary', '@secretary', ?2, 'live', ?1, 1, ?3, ?3, ?3)").run(id, JSON.stringify([{ kind: "text", body: `第${id}次`, p: 0 }]), at);
  cast(1, "2026-01-01T00:00:00.000Z");
  cast(2, "2026-01-02T00:00:00.000Z");
  for (let i = 0; i < 100; i++) add.run(1, `m${String(i).padStart(3, "0")}`);
  for (let i = 50; i < 90; i++) add.run(2, `m${String(i).padStart(3, "0")}`);
  const got: any[] = [];
  let pages = 0;
  for (let after = ""; ; pages++) {
    const p = await w.list("secretary", `?as=sec${after && `&after=${encodeURIComponent(after)}`}`);
    assert.ok(p.items.length <= 30);
    got.push(...p.items);
    if (!p.next) break;
    after = p.next;
  }
  assert.deepEqual([got.length, new Set(got.map((x) => x.peer.id)).size, pages < 6], [100, 100, true]);
  assert.deepEqual([got.slice(0, 40).every((x) => x.text === "第2次"), got.slice(40).every((x) => x.text === "第1次")], [true, true]);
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

test("用自己的身分：只能發給自己名單裡的人；照條件挑；不寄給創辦人；沒有人符合就說", async () => {
  const w = await start();
  assert.equal((await w.cast("president", { sender: "hq", body: "hi" })).status, 403);
  const all = (await w.as("president").post("/chat/broadcast/count", { sender: "me", filter: {} })).body.n;
  assert.equal(all, 6, "同中心和下線：總召、秘書、音控、兩位夥伴、新人；沒有自己、創辦人，也沒有不認識的審核和消費者");
  const f = { units: ["u1"], roles: ["*"] };
  assert.equal((await w.as("president").post("/chat/broadcast/count", { sender: "me", filter: f })).body.n, 3, "一中心而且有職務的：總召、秘書、音控");
  assert.equal((await w.cast("president", { sender: "me", body: "開會", filter: { units: ["u3"] } })).status, 400);
  assert.equal((await w.cast("president", { sender: "me", body: "開會", filter: { roles: ["reviewer"] } })).status, 400, "二中心的審核不在他的名單裡，挑了也發不出去");
  const r = await w.cast("president", { sender: "me", body: "一中心開會", filter: f });
  assert.equal(r.body.item.to, "示範一中心；有職務的");
  assert.deepEqual([await w.sees("sound", "president"), await w.sees("partner", "president"), await w.sees("founder", "president")], [["一中心開會"], [], []]);
  const o = (await w.as("president").get("/chat/broadcast/options?sender=me")).body;
  assert.deepEqual([o.all, o.units.map((x: any) => x.label)], [6, ["示範一中心", "示範二中心"]], "選項的人數也只算自己名單裡的");
  // 自己加的分類不算名單
  assert.equal((await w.as("president").post("/chat/tag", { id: "consumer", tab: "up", on: true })).status, 200);
  assert.equal((await w.as("president").post("/chat/broadcast/count", { sender: "me", filter: {} })).body.n, 6);
  // 先傳給自己看：不算進紀錄，也不算次數
  assert.equal((await w.as("president").post("/chat/broadcast/test", { sender: "me", body: "試試看", parts: [] })).status, 200);
  assert.deepEqual(await w.sees("president"), ["試試看"]);
  assert.equal(w.sum("SELECT COUNT(*) FROM chat_broadcasts"), 1);
  assert.equal((await w.as("president").get("/chat/broadcast/access")).body.me.left, 2);
});

test("沒到 15%：看得到原因和現在的獎銜，人數、選項、發送都擋；門檻和次數在後台改；超級管理員不受獎銜限制", async () => {
  const w = await start();
  const me = (await w.as("newbie").get("/chat/broadcast/access")).body.me;
  assert.equal(me.why, "15% 以上才能使用。你現在的獎銜是「3%」。");
  assert.match((await w.as("consumer").get("/chat/broadcast/access")).body.me.why, /你現在還沒有獎銜/);
  for (const r of [await w.as("newbie").post("/chat/broadcast/count", { sender: "me", filter: {} }), await w.as("newbie").get("/chat/broadcast/options?sender=me"), await w.cast("newbie", { sender: "me", body: "hi" })]) assert.deepEqual([r.status, r.body.error.message], [403, me.why]);
  const page = (await w.as("super").get("/admin/chat")).body;
  assert.deepEqual(page.bc, { rank: "Percent_15", perDay: 3 });
  assert.equal((await w.as("super").put("/admin/chat/bc", { rank: "沒有這個", perDay: 3, ver: page.amg.ver })).status, 400);
  assert.equal((await w.as("super").put("/admin/chat/bc", { rank: "Percent_3", perDay: 0, ver: page.amg.ver })).status, 400);
  assert.equal((await w.as("partner").put("/admin/chat/bc", { rank: "Percent_3", perDay: 1, ver: page.amg.ver })).status, 403);
  const next = (await w.as("super").put("/admin/chat/bc", { rank: "Percent_3", perDay: 1, ver: page.amg.ver })).body;
  assert.deepEqual(next.bc, { rank: "Percent_3", perDay: 1 });
  assert.equal((await w.as("newbie").get("/chat/broadcast/access")).body.me.why, "");
  w.cards.find((x) => x.id === "super")!.rankLevel = 0;
  assert.equal((await w.as("super").get("/chat/broadcast/access")).body.me.why, "");
});

test("用自己的名義一天三次：預約也算、取消的不算、收回的算；隔天重來；總部和中心的不算在裡面", async () => {
  const w = await start();
  const send = (n: number, more: object = {}) => w.cast("president", { sender: "me", body: `第${n}次`, ...more });
  const left = async () => (await w.as("president").get("/chat/broadcast/access")).body.me.left;
  assert.equal((await w.cast("president", { sender: "c-u1", body: "中心" })).status, 200);
  assert.equal(await left(), 3);
  const one = (await send(1)).body.item.id;
  await w.as("president").post(`/chat/broadcast/${one}/erase`, {});
  const later = (await send(2, { sendAt: new Date(Date.now() + 86_400_000).toISOString() })).body.item;
  assert.deepEqual([later.state, await left()], ["sched", 1]);
  await w.as("president").post(`/chat/broadcast/${later.id}/erase`, {});
  assert.equal(await left(), 2);
  assert.deepEqual([(await send(3)).status, (await send(4)).status], [200, 200]);
  const full = await send(5);
  assert.deepEqual([full.status, full.body.error.code], [403, "bc_full"]);
  assert.equal((await w.cast("president", { sender: "c-u1", body: "中心還可以" })).status, 200);
  w.env.CHAT.raw.exec("UPDATE chat_broadcasts SET created_at = '2026-01-01T00:00:00.000Z'");
  assert.equal((await send(6)).status, 200);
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
