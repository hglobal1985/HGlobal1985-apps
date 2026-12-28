/** 聊天：加好友、傳、已讀、收回、即時送到、響手機、總部信箱、分享、搜尋。都從大門進去，權限照正式的走。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { start } from "./chat-world.ts";
import { patience } from "../src/domains/chat/post.ts";

test("沒關係的人不能直接聊；同中心、好友可以；加好友一次就雙方都是", async () => {
  const w = await start();
  const no = await w.as("consumer").post("/chat/open", { to: "newbie" });
  assert.deepEqual([no.status, no.body.error.message], [403, "要先加好友才能聊天"]);
  assert.equal((await w.as("consumer").post("/chat/open", { to: "consumer" })).status, 400, "不能和自己聊");
  assert.equal((await w.as("consumer").post("/chat/open", { to: "沒有這個人" })).status, 404);
  assert.ok(await w.open("partner", "president"), "同一個中心、又是上線");
  // 掃條碼、貼網址、打編號都可以；先看是誰，再加
  const code = w.cards.find((x) => x.id === "newbie")!.code;
  const seen = (await w.as("consumer").get(`/chat/friends?code=${encodeURIComponent(`https://learn.hglobal1985.com/chat/${code}`)}`)).body;
  assert.deepEqual([seen.peer.name, seen.friend, seen.can], ["新人範例", false, false]);
  assert.equal((await w.as("consumer").post("/chat/friends", { code })).body.friend, true);
  assert.ok(await w.open("newbie", "consumer"), "被加的人也可以直接聊");
  // 沒有會員編號的人用短碼；自己的條碼不能加
  const short = (await w.as("outsider").get("/chat/code")).body.short;
  assert.equal((await w.as("newbie").post("/chat/friends", { code: `https://learn.hglobal1985.com/chat/add?c=${short}` })).body.peer.id, "outsider");
  assert.equal((await w.as("newbie").post("/chat/friends", { code })).status, 400);
  assert.equal((await w.as("newbie").post("/chat/friends", { code: "TW9999999" })).status, 404);
  assert.equal((await w.as("newbie").post("/chat/friends", { id: "@secretary" })).status, 400);
});

test("掃碼加好友：雙方互為好友、互相訂閱，直接能聊；復原只收回這一次加的；只有編號時不替對方訂閱", async () => {
  const w = await start();
  const subs = async (who: string) => ((await w.as("partner").get(`/followers?kind=channel&id=${who}`)).body.items as { id: string }[]).map((x) => x.id);
  const short = (await w.as("outsider").get("/chat/code")).body.short;
  const r = await w.as("newbie").post("/chat/meet", { code: `https://learn.hglobal1985.com/chat/add?c=${short}&s=1` });
  assert.deepEqual([r.status, r.body.peer.id, r.body.both, !!r.body.undo], [200, "outsider", true, true]);
  assert.deepEqual([await subs("outsider"), await subs("newbie")], [["newbie"], ["outsider"]]);
  assert.ok(await w.open("outsider", "newbie"));
  assert.equal((await w.as("newbie").post("/chat/meet", { code: short })).body.undo, null, "再掃一次什麼都沒變");
  assert.equal((await w.as("newbie").post(`/undo/${r.body.undo.id}`)).status, 200);
  assert.deepEqual([await subs("outsider"), await subs("newbie")], [[], []]);
  assert.equal((await w.as("newbie").get("/chat/friends?id=outsider")).body.friend, false);
  const code = w.cards.find((x) => x.id === "newbie")!.code;
  assert.equal((await w.as("consumer").post("/chat/meet", { code })).body.both, false);
  assert.deepEqual([await subs("newbie"), await subs("consumer")], [["consumer"], []]);
  assert.equal((await w.as("newbie").post("/chat/meet", { code })).status, 400, "自己的條碼");
});

test("寰宇系統創辦人：沒到鑽石不能主動加他好友，到了就可以；超級管理員不受限", async () => {
  const w = await start();
  const no = await w.as("newbie").post("/chat/friends", { id: "founder" });
  assert.deepEqual([no.status, no.body.error.code], [403, "founder_diamond_only"]);
  assert.match(no.body.error.message, /鑽石/);
  assert.equal((await w.as("super").post("/chat/friends", { id: "founder" })).status, 200);
  const ds = w.cards.find((x) => x.rankName === "鑽石")!;
  // 鑽石以上每一級都可以，包含皇冠大使、創辦人皇冠大使（杜杜龍 2026-12-27）；差一點就不行。
  for (const [rankName, rankLevel, ok] of [["創辦人翡翠", ds.rankLevel - 1, 403], ["鑽石", ds.rankLevel, 200], ["皇冠大使", ds.rankLevel + 180, 200], ["創辦人皇冠大使", ds.rankLevel + 200, 200]] as const) {
    w.card("newbie", { rankName, rankLevel });
    assert.equal((await w.as("newbie").post("/chat/friends", { id: "founder" })).status, ok, rankName);
  }
});

test("夫妻共用會員編號：請他給有 -1、-2 的那一個，不可以隨便加到其中一位", async () => {
  const w = await start({});
  const code = "TW5555555";
  const pair: Record<string, string[]> = { [code]: ["partner", "partner2"], [`${code}-1`]: ["partner"], [`${code}-2`]: ["partner2"] };
  w.roster.byCode = async (x) => ({ members: pair[x] ?? [], code: null });
  const both = await w.as("newbie").post("/chat/friends", { code });
  assert.equal(both.status, 409);
  assert.equal((await w.as("newbie").post("/chat/friends", { code: `${code}-2` })).body.peer.id, "partner2");
});

test("傳、未讀、已讀、收回：清單和聊天室兩邊一致；重送只有一則", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  assert.equal(await w.open("president", "partner"), id, "兩邊是同一個對話");
  const cid = "phone-0001";
  const a = await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "早安", cid }] });
  assert.deepEqual([a.status, a.body.items[0].seq, a.body.items[0].mine, a.body.items[0].cid], [200, 1, true, cid]);
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "早安", cid }] })).body.items[0].seq, 1, "斷線重送的還是同一則");
  await w.say("partner", id, "今天的課幾點？");
  let row = (await w.list("president")).items.find((x: any) => x.id === id);
  assert.deepEqual([row.peer.name, row.text, row.unread, row.mine], ["林示範", "今天的課幾點？", 2, false]);
  assert.equal((await w.as("president").get("/notices/pulse")).body.chat, 2);
  assert.deepEqual((await w.as("president").get("/notices/pulse")).body.say.text, "今天的課幾點？");
  // 打開：從第一則沒讀的開始；真的看到才算已讀
  const page = (await w.as("president").get(`/chat/${id}?open=1`)).body;
  assert.deepEqual([page.items.map((m: any) => m.body), page.read, page.last, page.peer.name], [["早安", "今天的課幾點？"], 0, 2, "林示範"]);
  assert.deepEqual((await w.as("president").post(`/chat/${id}/read`, { seq: 2 })).body, { read: 2, unread: 0 });
  await w.drain();
  assert.equal((await w.as("partner").get(`/chat/${id}`)).body.peerRead, 2);
  // 回覆、收回
  const r = await w.say("president", id, "晚上七點", { reply: 2 });
  assert.deepEqual(r.body.items[0].reply, { seq: 2, name: "林示範", text: "今天的課幾點？" });
  assert.equal((await w.as("partner").post(`/chat/${id}/recall`, { seq: 3 })).status, 403, "別人的不能收回");
  assert.equal((await w.as("president").post(`/chat/${id}/recall`, { seq: 3 })).body.item.recalled, true);
  await w.drain();
  row = (await w.list("partner")).items.find((x: any) => x.id === id);
  assert.deepEqual([row.text, (await w.list("president")).items.find((x: any) => x.id === id).text], ["會長範例已收回訊息", "你已收回訊息"]);
  const last = (await w.as("partner").get(`/chat/${id}`)).body.items.at(-1);
  assert.deepEqual([last.recalled, last.body, last.reply], [true, "", undefined], "收回的內容一個字都不可以送出去");
  // 清單沒有變化：只回「沒變」，不讀清單
  const v = (await w.list("partner")).v;
  const before = w.env.CHAT.trips;
  assert.deepEqual(await w.list("partner", `?v=${encodeURIComponent(v)}`), { same: true, v });
  assert.ok(w.env.CHAT.trips - before <= 1, "沒變的時候最多問一次群發");
});

test("不是這個對話的人看不到；用別人的身分看時，聊天一律不給", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  await w.say("partner", id, "只給會長看的");
  for (const path of [`/chat/${id}`, `/chat/${id}/find?q=會長`, "/chat/999", "/chat/abc"]) assert.equal((await w.as("newbie").get(path)).status, 404, path);
  assert.equal((await w.as("newbie").post(`/chat/${id}/send`, { items: [{ text: "插話" }] })).status, 404);
  assert.equal((await w.as("newbie").post(`/chat/${id}/read`, { seq: 1 })).status, 404);
  assert.equal((await w.as("newbie").post("/chat/share", { to: ["partner"], from: { id, seqs: [1] } })).status, 404, "不能把看不到的訊息分享出來");
  assert.equal((await w.as("guest").get("/chat")).status, 401);
  assert.equal((await w.as("super").get(`/chat/${id}`)).status, 404, "超級管理員也不能看別人的聊天");
  // 超級管理員用會員的身分看畫面：聊天首頁、聊天室、即時連線、紅點都不給
  const as = { "x-view-as": "partner" };
  for (const path of ["/chat", `/chat/${id}`, "/chat/search?q=a", "/chat/line"]) assert.equal((await w.as("super").get(path, as)).status, 403, path);
  assert.equal((await w.live("super", as)).status, 403);
  assert.equal((await w.as("super").get("/notices/pulse", as)).body.chat, 0);
});

test("即時連線：訊息、已讀、收回馬上送到兩邊；正在看的不響手機；別的網站連不進來", async () => {
  const w = await start();
  await w.phone("president");
  const id = await w.open("partner", "president");
  const [me, him] = [await w.live("partner"), await w.live("president")];
  assert.deepEqual([me.status, him.status, him.got.length], [101, 101, 1], "一連上就先告訴現在的版本");
  await w.say("partner", id, "在嗎");
  const got = him.events().find((e) => e.t === "msg")!;
  assert.deepEqual([got.c, got.m.body, got.m.mine, got.peer.name, got.u], [id, "在嗎", false, "林示範", 1]);
  assert.equal(me.events().find((e) => e.t === "msg")!.m.mine, true, "自己別支手機也會出現");
  assert.equal(w.o.pushes.length, 1, "沒有正在看：響手機");
  // 正在看這一間，而且真的看到了：不響
  him.say(`look:${id}`);
  patience.look = 400; // 電腦忙的時候，「讀到了」可能晚一點才到
  await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "我到了" }] });
  await w.as("president").post(`/chat/${id}/read`, { seq: 2 });
  await w.drain();
  patience.look = 5;
  assert.equal(w.o.pushes.length, 1, "正在看而且讀到了：不響");
  assert.ok(me.events().some((e) => e.t === "read" && e.me === false && e.seq === 2), "對方讀了，我馬上看到");
  // 開著聊天室但其實沒在看（沒有回報讀到）：還是要響
  await w.say("partner", id, "你還在嗎");
  assert.equal(w.o.pushes.length, 2);
  await w.as("partner").post(`/chat/${id}/recall`, { seq: 3 });
  await w.drain();
  assert.ok(him.events().some((e) => e.t === "fix" && e.m.recalled && e.m.body === ""));
  // 還沒看就收回：那一張通知換成「已收回訊息」；看過才收回的不用再送
  const bell = w.o.pushes.at(-1)!;
  assert.deepEqual([w.o.pushes.length, bell.kind, bell.body, bell.id], [3, "unsend", "已收回訊息", `c-${id}-3`]);
  await w.as("partner").post(`/chat/${id}/recall`, { seq: 2 });
  await w.drain();
  assert.equal(w.o.pushes.length, 3);
  // 清單的版本和手上的接得起來，不用重抓
  const n = him.got.map((x) => Number(x.v.split(":")[1]));
  assert.deepEqual(n, n.map((_, i) => n[0]! + i));
  assert.equal((await w.live("president", { origin: "https://bad.example" })).status, 403);
  assert.equal((await w.as("guest").raw("/api/v3/chat/live", { headers: { upgrade: "websocket", origin: "https://learn.test" } })).status, 401);
});

test("寰宇總部：每一位秘書都看得到、都能回，會員看到的永遠是總部；不是秘書不能用這個身分", async () => {
  const w = await start();
  await w.phone("secretary");
  const id = await w.open("consumer", "@secretary");
  await w.say("consumer", id, "請問怎麼報名？");
  assert.equal((await w.list("consumer")).top.hq.text, "請問怎麼報名？", "總部固定在最上面");
  assert.equal(w.o.pushes.length, 1);
  assert.equal((await w.list("consumer")).top.box, null);
  const box = await w.list("secretary");
  assert.deepEqual([box.top.box.unread, box.top.box.text], [1, "請問怎麼報名？"]);
  const mails = await w.list("secretary", "?as=sec");
  assert.deepEqual([mails.items.length, mails.items[0].peer.name, mails.items[0].unread], [1, "消費者範例", 1]);
  assert.equal((await w.as("partner").get("/chat?as=sec")).status, 403);
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "假冒" }], as: "sec" })).status, 403);
  const r = await w.say("secretary", id, "首頁點「報名」就可以", { as: "sec" });
  assert.equal(r.body.items[0].by, "祕書範例", "秘書之間看得到是誰回的");
  const seen = (await w.as("consumer").get(`/chat/${id}`)).body;
  assert.deepEqual([seen.peer.name, seen.items.at(-1).body, "by" in seen.items.at(-1)], ["寰宇總部", "首頁點「報名」就可以", false]);
  // 換一組秘書：新的人看得到以前的，舊的人馬上不能用
  assert.equal((await w.as("super").put("/admin/chat/secretaries", { ids: ["reviewer"] })).body.secretaries[0].name, "審核範例");
  assert.equal((await w.as("reviewer").get(`/chat/${id}?as=sec`)).body.items.length, 2);
  assert.equal((await w.as("secretary").post(`/chat/${id}/send`, { items: [{ text: "還在" }], as: "sec" })).status, 403);
  assert.equal((await w.as("super").put("/admin/chat/secretaries", { ids: [] })).status, 400, "至少一位");
  assert.equal((await w.as("partner").get("/admin/chat")).status, 403);
});

test("分類與釘選：中心、上下線照名冊分；自己加的可以移出，系統分的不行；最多釘選五個", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  await w.say("partner", id, "hi");
  const names = async (tab: string) => (await w.list("partner", `?tab=${tab}`)).items.map((x: any) => x.peer.name);
  assert.deepEqual((await names("team")).sort(), ["新人範例", "會長範例", "陳示範"].sort(), "上線和下線合成「團隊」");
  assert.equal((await names("up")).length, 3, "還沒更新的畫面照樣能用");
  assert.ok((await names("center")).includes("音控範例"));
  assert.equal((await w.as("partner").post("/chat/tag", { id: "president", tab: "team", on: false })).status, 400);
  assert.deepEqual((await w.as("partner").post("/chat/tag", { id: "consumer", tab: "team", on: true })).body.own, ["team"]);
  assert.ok((await names("team")).includes("消費者範例"));
  assert.equal((await w.as("partner").post("/chat/open", { to: "consumer" })).status, 403, "自己加的分類只影響清單，不能拿來跳過加好友");
  assert.equal((await w.as("partner").post(`/chat/${id}/pin`, { on: true })).body.pinned, true);
  const home = await w.list("partner");
  assert.deepEqual([home.pins.map((x: any) => x.id), home.items.some((x: any) => x.id === id)], [[id], false], "釘選的只出現在上面");
  for (const x of ["partner2", "sound", "founder", "newbie"]) assert.equal((await w.as("partner").post(`/chat/${await w.open("partner", x)}/pin`, { on: true })).status, 200);
  assert.equal((await w.as("partner").post(`/chat/${await w.open("partner", "secretary")}/pin`, { on: true })).status, 400);
  assert.equal((await w.as("partner").post(`/chat/${await w.open("partner", "@secretary")}/pin`, { on: true })).status, 400, "總部本來就固定");
});

test("分享：聊天裡的幾則轉給好幾位，附一句話；人多在背景送，重做不會收到兩次；名片只能傳真的會員", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "課表" }, { text: "https://example.com/a" }, { person: "newbie" }] });
  await w.drain();
  const r = await w.as("partner").post("/chat/share", { to: ["partner2", "newbie", "consumer", "partner"], from: { id, seqs: [1, 2, 3] }, note: "給你參考" });
  assert.deepEqual(r.body, { sent: 2, later: false }, "沒有關係的和自己都略過");
  await w.drain();
  const got = (await w.as("newbie").get(`/chat/${await w.open("newbie", "partner")}`)).body.items;
  assert.deepEqual(got.map((m: any) => [m.kind, m.body]), [["text", "課表"], ["text", "https://example.com/a"], ["contact", "新人範例"], ["text", "給你參考"]]);
  assert.equal(got[2].person.name, "新人範例");
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [{ person: "@secretary" }] })).status, 404);
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [{ file: "別人的檔案" }] })).status, 404);
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [] })).status, 400);
  assert.equal((await w.as("partner").post(`/chat/${id}/send`, { items: [{ text: "字".repeat(5001) }] })).status, 400);
  // 人多：先記下來，背景送完就刪
  const texts = Array.from({ length: 20 }, (_, i) => ({ text: `第 ${i + 1} 段` }));
  const many = await w.as("partner").post("/chat/share", { to: ["partner2", "newbie", "president"], items: texts });
  assert.deepEqual(many.body, { sent: 3, later: true });
  await w.drain(true);
  assert.equal((await w.as("partner2").get(`/chat/${await w.open("partner2", "partner")}`)).body.last, 24);
  assert.equal(w.env.CHAT.raw.prepare("SELECT COUNT(*) AS n FROM chat_shares").get()!.n, 0);
});

test("搜尋：找得到人和訊息內容；會員中心沒回答時，用上次記得的名字找，不說沒有這個人", async () => {
  const w = await start();
  const id = await w.open("partner", "president");
  await w.say("partner", id, `很長的一段話，${"，".repeat(40)}營養早餐食譜在這裡`);
  await w.as("president").get("/notices/pulse");
  const r = (await w.as("partner").get(`/chat/search?msgs=1&q=${encodeURIComponent("早餐")}`)).body;
  assert.deepEqual([r.msgs[0].id, r.msgs[0].seq, r.msgs[0].peer.name], [id, 1, "會長範例"]);
  assert.match(r.msgs[0].text, /早餐/);
  assert.deepEqual((await w.as("newbie").get(`/chat/search?msgs=1&q=${encodeURIComponent("早餐")}`)).body.msgs, [], "別人的對話找不到");
  const find = async () => (await w.as("partner").get(`/chat/search?q=${encodeURIComponent("會長")}`)).body.people.map((p: any) => p.peer.name);
  assert.deepEqual(await find(), ["會長範例"]);
  assert.deepEqual((await w.as("partner").get(`/chat/search?q=${encodeURIComponent("消費者")}`)).body.people, [], "沒有關係的人不列出來");
  w.env.MEMORY!.notes.clear();
  w.down();
  assert.deepEqual(await find(), ["會長範例"]);
  const home = await w.list("partner");
  assert.equal(home.items.find((x: any) => x.id === id).peer.name, "會長範例");
  assert.deepEqual((await w.as("partner").get(`/chat/${id}/find?q=${encodeURIComponent("早餐")}`)).body.seqs, [1]);
});

test("官方 LINE 那一列：只列存好的網址；打開就算看過；沒綁定的說怎麼開始", async () => {
  const w = await start();
  assert.deepEqual((await w.as("newbie").get("/chat/line")).body, { bound: false, items: [], next: null });
  w.env.DB.raw.prepare("INSERT INTO line_binds (line_id, member_id, created_at) VALUES ('U1', 'partner', '2026-01-01')").run();
  const add = w.env.CHAT.raw.prepare("INSERT INTO chat_line_log (line_user_id, dir, body, at) VALUES (?, ?, ?, ?)");
  const now = new Date().toISOString();
  add.run("U1", "out", "很久以前 https://learn.hglobal1985.com/f/1", "2026-01-01T00:00:00.000Z");
  add.run("U1", "in", "https://example.com/我傳的", now);
  add.run("U1", "out", "存好了 https://learn.hglobal1985.com/f/2 可以打開", now);
  add.run("U1", "out", "請選誰看得到", now);
  add.run("U2", "out", "別人的 https://learn.hglobal1985.com/f/3", now);
  const row = (await w.list("partner")).top.helpers.find((x: any) => x.key === "line");
  assert.deepEqual([row.unread, row.text], [1, "https://learn.hglobal1985.com/f/2"]);
  assert.equal((await w.as("partner").get("/notices/pulse")).body.chat, 1);
  assert.deepEqual((await w.as("partner").get("/chat/line")).body.items.map((x: any) => x.text), ["https://learn.hglobal1985.com/f/1", "https://learn.hglobal1985.com/f/2"]);
  await w.drain();
  assert.equal((await w.as("partner").get("/notices/pulse")).body.chat, 0);
});

test("一般使用的查詢都用得到索引，不會把整張表掃過去", async () => {
  const w = await start();
  // 總部信箱：一次給全體、一次給一部分人的群發都要走到。
  for (const filter of [{}, { units: ["u1"], roles: ["*"] }]) await w.as("secretary").post("/chat/broadcast", { sender: "hq", body: "大家好", parts: [], filter });
  await w.drain(true);
  w.env.CHAT.scans.clear(); // 發送是偶爾一次的動作，不算「一般使用」。
  const id = await w.open("partner", "president");
  await w.say("partner", id, "hi");
  await w.say("consumer", await w.open("consumer", "@secretary"), "hi");
  for (const who of ["partner", "secretary"]) for (const path of ["/chat", "/chat?tab=friend", "/chat?sort=unread", "/notices/pulse", "/chat/search?q=a&msgs=1"]) await w.as(who).get(path);
  await w.as("secretary").get("/chat?as=sec");
  await w.as("president").post(`/chat/${id}/read`, { seq: 1 });
  await w.drain(true);
  // 秘書名單（最多二十位）和「還沒接好的聊天室」（平常是空的）本來就是整張看。
  assert.deepEqual([...w.env.CHAT.scans].filter(([, t]) => t.some((x) => !["chat_secretaries", "chat_joins"].includes(x))), []);
});
