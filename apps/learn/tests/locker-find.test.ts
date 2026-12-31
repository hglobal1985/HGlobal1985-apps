/** 雲端檔案：網址（新的、舊的）、預覽卡、搜尋、動態牆、清單小卡、通知訂閱的人、聊天檔案、合併和刪除帳號。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { around, dayLike } from "../src/domains/locker/search.ts";
import { type Cand, groupOf, interestIn, lineUp } from "../src/domains/locker/rank.ts";
import { domains } from "../src/domains/index.ts";
import { mergeMember, removeMember } from "../src/kernel/tables.ts";
import { type At, CHANNEL_TUNE, type ChannelPage, type LockerFile, atUrl } from "../src/shared.ts";
import { pic, start } from "./locker-world.ts";

type W = Awaited<ReturnType<typeof start>>;
const at = async (w: W, path: string, who = "guest") => (await w.as(who).get(atUrl(path, ""))).body as At;
const code = (w: W, id: string): string => w.cards.find((c) => c.id === id)!.code!;
const head = async (w: W, path: string) => {
  const html = await (await w.as("guest").raw(path)).text();
  const get = (p: string) => new RegExp(`<meta property="og:${p}" content="([^"]*)"`).exec(html)?.[1] ?? "";
  return { html, title: get("title"), text: get("description"), image: get("image") };
};

test("分享網址：整櫃、資料夾、單一檔案、舊的流水號、很早以前的網址都打得開", async () => {
  const w = await start();
  const f = await w.add("partner", "講義.pdf");
  const dir = (await w.as("partner").post("/locker/folders", { name: "行銷 簡報" })).body.folder;
  const tw = code(w, "partner");
  assert.deepEqual([(await at(w, `/${tw}/LINE`)).kind, (await at(w, `/${tw}/line`)).id], ["locker", "partner"]);
  assert.equal((await at(w, `/${tw}/LINE/${encodeURIComponent(dir.slug)}`)).rest, `d/${dir.id}`);
  // 資料夾改過名字：停在上一層，不會打不開。
  assert.equal((await at(w, `/${tw}/LINE/${encodeURIComponent("沒有這個")}`)).rest, undefined);
  const one = await at(w, `/${tw}/${f.code}`);
  assert.deepEqual([one.kind, one.id, one.rest, one.first, one.to], ["locker", "partner", `f/${f.id}`, [`/locker/files/${f.id}`], null]);
  assert.equal((await at(w, `/${tw}/${f.code.toUpperCase()}`)).rest, `f/${f.id}`);
  w.env.DB.raw.prepare("INSERT INTO locker_codes (owner_id, code, file_id) VALUES ('partner', '2026a001', ?)").run(f.id);
  assert.equal((await at(w, `/${tw}/2026a001`)).rest, `f/${f.id}`);
  assert.equal((await at(w, `/f/${f.id}`)).rest, `f/${f.id}`);
  assert.equal((await at(w, `/locker/partner/${encodeURIComponent(dir.slug)}`)).to, `/${tw}/LINE/${encodeURIComponent(dir.slug)}`);
  w.env.DB.raw.prepare("INSERT INTO lockers (member_id, slug, created_at) VALUES ('partner', '林示範', '2026-01-01T00:00:00.000Z')").run();
  assert.equal((await at(w, `/album/${encodeURIComponent("Line儲存櫃")}/${encodeURIComponent("林示範")}`)).to, `/${tw}/LINE`);
  assert.equal((await at(w, `/${tw}/2026-222`)).kind === "locker", false, "沒有發過的編號不是檔案");
});

test("分享編號猜太多次就停十分鐘：猜對的也不給；別的網路、站內別的頁照常", async () => {
  const w = await start();
  const tw = code(w, "partner");
  const f = await w.add("partner", "只給有連結的.pdf", { level: "link" });
  const go = (path: string, ip = "9.9.9.9") => w.as("guest").get(`/at?path=${encodeURIComponent(path)}`, { "cf-connecting-ip": ip });
  assert.equal((await go(`/${tw}/${f.code}`)).body.rest, `f/${f.id}`);
  const bad = Array.from({ length: 21 }, (_, i) => `2025-22${"23456789fhkmrtwxy"[i % 17]}${"23"[Math.floor(i / 17)]}`);
  const seen = [];
  for (const x of bad) seen.push((await go(`/${tw}/${x}`)).status);
  assert.deepEqual([seen.slice(0, 19).includes(429), seen[19], seen[20]], [false, 429, 429]);
  assert.equal((await go(`/${tw}/${f.code}`)).status, 429, "暫停的時候，猜對的也不給");
  assert.equal((await go(`/${tw}/${f.code}`, "8.8.8.8")).body.rest, `f/${f.id}`);
  assert.equal((await go("/chat")).status, 200);
  const page = await w.as("guest").raw(`/${tw}/${f.code}`, { headers: { "cf-connecting-ip": "9.9.9.9", accept: "text/html" } });
  const html = await page.text();
  assert.deepEqual([page.status, html.includes("只給有連結的"), html.includes("升級中")], [200, false, false], "整頁照樣打開，由畫面說明原因");
  w.env.EVENTS.raw.exec("UPDATE reel_tries SET until = 1");
  assert.equal((await go(`/${tw}/${f.code}`)).status, 200);
});

test("預覽卡：公開和有連結的寫檔名、放縮圖；私密、團隊的不露檔名也不露圖", async () => {
  const w = await start();
  const tw = code(w, "partner");
  const open = await w.add("partner", "新年活動.png", {}, pic("a"));
  const secret = await w.add("partner", "秘密計畫.png", { level: "private" }, pic("b"));
  const team = await w.add("partner", "團隊名單.png", { level: "team" }, pic("c"));
  const a = await head(w, `/${tw}/${open.code}`);
  assert.equal(a.title, "新年活動.png");
  assert.match(a.text, /林示範的頻道/);
  assert.match(a.image, /\/api\/v2\/locker\/raw\?k=/);
  for (const [f, word] of [[secret, "秘密計畫"], [team, "團隊名單"]] as const)
    for (const path of [`/${tw}/${f.code}`, `/f/${f.id}`]) {
      const c = await head(w, path);
      assert.doesNotMatch(c.html, new RegExp(word), path);
      assert.doesNotMatch(c.image, /locker\/raw/, path);
    }
  assert.match((await head(w, `/${tw}/LINE`)).title, /林示範/);
});

test("搜尋：檔名、日期、圖上的字、文字檔內容；別人的私密檔案不會出現", async () => {
  const w = await start();
  await w.add("partner", "營養講義.pdf");
  await w.add("partner", "秘密營養.pdf", { level: "private" });
  await w.add("reviewer", "營養食譜.pdf");
  const poster = await w.add("partner", "海報.png", {}, pic("p"));
  w.env.DB.raw.prepare("INSERT INTO image_texts (image, kind, state, text, happened_on, at) SELECT file_key, 'poster', 'done', '寰宇示範中心營養講座歡迎大家一起來參加', '2026-12-11', created_at FROM locker_files WHERE id = ?").run(poster.id);
  const find = async (who: string, q: string, more = "") => {
    const r = (await w.as(who).get(`/locker/search?q=${encodeURIComponent(q)}${more}`)).body;
    return { ...r, names: r.files.map((f: LockerFile) => f.name).sort() };
  };
  assert.deepEqual((await find("partner", "營養")).names, ["海報.png", "營養講義.pdf", "秘密營養.pdf"]);
  assert.match((await find("partner", "講座")).files[0].snippet, /營養講座/);
  assert.deepEqual((await find("partner", "12/11")).names, ["海報.png"]);
  assert.deepEqual((await find("partner", "營養 講義")).names, ["營養講義.pdf"]);
  const all = await find("reviewer", "營養", "&scope=all");
  assert.deepEqual([all.scope, all.names], ["all", ["海報.png", "營養講義.pdf", "營養食譜.pdf"]]);
  assert.equal(all.files.find((f: { name: string }) => f.name === "營養講義.pdf").by, "林示範");
  // 訪客打開別人的頻道，只找得到公開的；超級管理員也找不到私密的。
  assert.deepEqual((await find("guest", "營養", "&owner=partner")).names, ["海報.png", "營養講義.pdf"]);
  assert.ok(!(await find("super", "營養", "&scope=all")).names.includes("秘密營養.pdf"));
  // 100% 這種特殊符號只是字。
  assert.deepEqual((await find("partner", "%")).names, []);
  assert.equal(dayLike("2026年12月"), "2026-12-%");
  assert.equal(dayLike("營養"), null);
  assert.equal(around("前面有很多很多很多很多很多很多很多很多字然後講座在這裡", ["講座"]).startsWith("…"), true);
});

test("動態牆：公開的才進來、看過的排後面、往下滑不重複；中途改成私密的不會出現", async () => {
  const w = await start();
  const ids: string[] = [];
  for (let i = 0; i < 14; i++) ids.push((await w.add(i % 2 ? "partner" : "reviewer", `第${i}個.pdf`)).id);
  await w.add("partner", "私密.pdf", { level: "private" });
  await w.add("partner", "聊天.pdf", { chat: true });
  const g = w.as("guest");
  const all: string[] = [];
  let next: string | null = "";
  for (let i = 0; i < 9 && next !== null; i++) {
    const p = (await g.get(`/channel${next ? `?after=${next}` : ""}`)).body as ChannelPage;
    all.push(...p.items.map((x) => x.id));
    next = p.next;
    // 看到一半，主人把一個還沒出現的改成私密。
    if (i === 0) {
      const later = ids.find((id) => !all.includes(id));
      const mine = later && w.one("SELECT owner_id FROM locker_files WHERE id = ?", later).owner_id;
      if (later) (await w.as(mine).post("/locker/level", { files: [later], level: "private" }), ids.splice(ids.indexOf(later), 1));
    }
  }
  assert.deepEqual([...all].sort(), [...ids].sort());
  const me = w.as("consumer");
  await me.post("/channel/events", { events: [{ id: ids[0], kind: "dwell", sec: 12 }, { id: ids[0], kind: "open" }, { id: "../壞的", kind: "show" }] });
  await w.drain();
  assert.deepEqual({ ...(w.env.EVENTS.raw.prepare("SELECT member_id, file_id, sec, opened FROM channel_seen").get() as object) }, { member_id: "consumer", file_id: ids[0], sec: 12, opened: 1 });
  w.env.MEMORY!.notes.clear();
  const mine: string[] = [];
  for (let n: string | null = ""; n !== null; ) {
    const p = (await me.get(`/channel${n ? `?after=${n}` : ""}`)).body as ChannelPage;
    mine.push(...p.items.map((x) => x.id));
    n = p.next;
  }
  assert.equal(mine.at(-1), ids[0], "看過的在最後面");
  await g.post("/channel/events", { events: [{ id: ids[1], kind: "show" }] });
  await w.drain();
  assert.equal((w.env.EVENTS.raw.prepare("SELECT COUNT(*) AS n FROM channel_seen").get() as { n: number }).n, 1, "訪客不記");
});

test("LINE頻道：每個人看到的清單一樣，打不開的寫原因、不給圖和網址；私密、只給連結、只給指定的人的不列", async () => {
  const w = await start();
  // 找課平常不放這一區，後台打開才有。
  await w.as("super").put("/admin/settings/heads", { change: { cloud: true } });
  await w.add("partner", "公開.pdf");
  await w.add("partner", "團隊.pdf", { level: "team" });
  await w.add("founder", "白金.pdf");
  await w.add("partner", "全部會員.pdf", { level: "custom", rule: { members: true } });
  for (const [name, more] of [["私密.pdf", { level: "private" }], ["連結.pdf", { level: "link" }], ["指定.pdf", { level: "custom", rule: { people: ["reviewer"] } }]] as const) await w.add("partner", name, more);
  for (const who of ["guest", "consumer"]) {
    const { items } = (await w.as(who).get("/channel")).body as ChannelPage;
    assert.deepEqual(items.map((x) => x.name).sort(), ["公開.pdf", "全部會員.pdf", "團隊.pdf", "白金.pdf"].sort(), who);
    assert.ok(!items[0]!.lock, "打得開的排前面");
    for (const x of items.filter((y) => y.lock)) assert.deepEqual([x.image, x.play, x.ref, x.link, x.code], [null, undefined, undefined, undefined, ""]);
    const cloud = (await w.as(who).get("/find")).body.heads.find((h: { key: string }) => h.key === "cloud").tiles as { title: string; lock?: string; pic: unknown }[];
    assert.deepEqual(cloud.map((x) => x.title).sort(), items.map((x) => x.name).sort(), "找課那一區一樣");
    assert.ok(cloud.every((x) => !x.lock || x.pic === null));
  }
  const g = ((await w.as("guest").get("/channel")).body as ChannelPage).items;
  assert.deepEqual(g.filter((x) => !x.lock).map((x) => x.name), ["公開.pdf"]);
  assert.match(g.find((x) => x.name === "團隊.pdf")!.lock!, /團隊.*登入/);
  assert.match(g.find((x) => x.name === "全部會員.pdf")!.lock!, /登入就可以打開/);
});

test("推薦規則：喜歡的種類往前、同一個人不連續太多個", () => {
  const now = Date.parse("2026-12-25T00:00:00Z");
  const x = (id: string, owner: string, kind: string, tags: string[] = []): Cand => ({ id, owner, kind, tags, at: now - 1000, pop: 0 });
  const items = [x("a1", "a", "video"), x("a2", "a", "video"), x("a3", "a", "video"), x("a4", "a", "video"), x("b1", "b", "image", ["食譜"]), x("c1", "c", "image")];
  const s = { ...CHANNEL_TUNE, explorePct: 0 };
  const by = new Map(items.map((i) => [i.id, i]));
  const line = (t: Parameters<typeof interestIn>[1]) => lineUp(s, items, { interest: interestIn(s, t, by, now), seen: new Set(), now, rand: () => 0.99 }).map((i) => i.id);
  assert.equal(line([{ id: "b1", at: now, liked: true }])[0], "b1");
  const free = line([]);
  let [run, most, last] = [0, 0, ""];
  for (const id of free) ((run = by.get(id)!.owner === last ? run + 1 : 1), (last = by.get(id)!.owner), (most = Math.max(most, run)));
  assert.ok(most <= s.maxSameOwner || free.slice(-most).every((id) => by.get(id)!.owner === "a"), free.join());
  assert.deepEqual(["youtube", "pdf", "web", "image"].map(groupOf), ["video", "file", "link", "image"]);
});

test("放進清單的檔案：看不到的、刪掉的不列", async () => {
  const w = await start();
  const [a, b, d] = [await w.add("partner", "公開.pdf"), await w.add("partner", "私密.pdf", { level: "private" }), await w.add("partner", "刪掉.pdf")];
  await w.as("partner").post("/locker/delete", { files: [d.id] });
  const tiles = async (who: string): Promise<string[]> => {
    const viewer = who === "guest" ? null : { ...w.cards.find((c) => c.id === who)!, sid: "s", unsure: false, needsSetup: false, waiting: [] };
    const c = { ...w, db: w.env.DB, env: w.env, roster: w.roster, viewer, unknown: false, viewing: false, mem: w.env.MEMORY, ms: Date.now(), now: new Date().toISOString(), settings: async () => ({}), chat: w.env.CHAT } as never;
    return (await domains.find((x) => x.name === "locker")!.tiles!.file!(c, [a, b, d].map((f) => ({ kind: "file" as const, id: f.id })))).map((t) => t.title).sort();
  };
  assert.deepEqual(await tiles("guest"), ["公開.pdf"]);
  assert.deepEqual(await tiles("partner"), ["公開.pdf", "私密.pdf"]);
});

test("訂閱的人：十分鐘後通知一次，只通知公開和團隊看得到的；中途改成私密的不通知", async () => {
  const w = await start();
  assert.equal((await w.as("consumer").post("/follow", { kind: "channel", id: "partner", on: true })).status, 200);
  const [a, b] = [await w.add("partner", "新影片.pdf"), await w.add("partner", "改私密.pdf")];
  await w.add("partner", "一開始就私密.pdf", { level: "private" });
  await w.as("partner").post("/locker/level", { files: [b.id], level: "private" });
  await w.due();
  const got = w.all("SELECT member_id, body, link FROM notices WHERE type = 'channel_new'");
  assert.deepEqual(got.map((n) => [n.member_id, n.body, n.link]), [["consumer", "新內容：新影片.pdf", `/f/${a.id}`]]);
  await w.as("partner").post("/locker/level", { files: [a.id], level: "link" });
  await w.as("partner").post("/locker/level", { files: [a.id], level: "public" });
  await w.due();
  assert.equal(w.all("SELECT 1 FROM notices WHERE type = 'channel_new'").length, 1, "同一個檔案不會再通知一次");
  const page = (await w.as("consumer").get("/channel/of/partner")).body;
  assert.deepEqual([page.on, page.n, page.faces[0].id], [true, 1, "consumer"]);
});

test("聊天傳檔：存在自己的「聊天檔案」、只有自己看得到，對方在聊天室裡看得到；文字裡的網址也收進去", async () => {
  const w = await start();
  const me = w.as("partner");
  const conv = (await me.post("/chat/open", { to: "newbie" })).body.id;
  const f = await w.add("partner", "聊天照片.png", { chat: true }, pic("chat"));
  assert.deepEqual([f.level, f.source, f.folder.startsWith("chat-")], ["private", "chat", true]);
  // 最外層的舊檔案傳過一次，就收進「聊天檔案」；放在別的資料夾的不動。
  const [out, dir] = [await w.add("partner", "外面.pdf"), (await me.post("/locker/folders", { name: "我的" })).body.folder];
  const kept = await w.add("partner", "放好的.pdf", { folder: dir.id });
  const sent = await me.post(`/chat/${conv}/send`, { items: [{ file: f.id }, { file: out.id }, { file: kept.id }, { text: "看這個 https://example.com/a 和 https://example.com/b。" }] });
  assert.equal(sent.status, 200);
  await w.drain(true);
  const where = Object.fromEntries(w.all("SELECT name, folder_id FROM locker_files").map((x) => [x.name, x.folder_id]));
  assert.ok(String(where["外面.pdf"]).startsWith("chat-") && where["放好的.pdf"] === dir.id);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files WHERE url IS NOT NULL AND level = 'private' AND source = 'chat'").n, 2);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_folders WHERE id LIKE 'chat-%'").n, 1);
  // 對方：聊天室裡看得到照片，直接打開檔案頁就不行。
  const other = (await w.as("newbie").get(`/chat/${conv}?open=1`)).body;
  const got = other.items.find((m: { file?: { id: string } }) => m.file?.id === f.id).file;
  assert.deepEqual([got.kind, got.name], ["image", "聊天照片.png"]);
  assert.equal((await w.as("newbie").raw(got.url)).status, 200);
  assert.equal(await w.see("newbie", f.id), 403);
  // 不能拿別人的檔案去傳；刪掉以後聊天裡寫「已刪除」。
  assert.equal((await w.as("newbie").post(`/chat/${conv}/send`, { items: [{ file: f.id }] })).status, 404);
  await me.post("/locker/delete", { files: [f.id] });
  const after = (await w.as("newbie").get(`/chat/${conv}?open=1`)).body.items.find((m: { file?: { id: string } }) => m.file?.id === f.id).file;
  assert.equal(after.gone, true);
  // 「聊天檔案」不能刪、不能改成公開。
  const chat = w.one("SELECT id FROM locker_folders WHERE id LIKE 'chat-%'").id;
  assert.equal((await me.del(`/locker/folders/${chat}`)).status, 400);
  assert.equal((await me.post("/locker/level", { folders: [chat], level: "public" })).status, 400);
});

test("合併帳號：檔案、資料夾、分享編號都過來；併進創辦人的一律變白金以上。刪除帳號：檔案一起刪", async () => {
  const w = await start();
  const here = domains.find((d) => d.name === "locker")!;
  const base = () => ({ db: w.env.DB, env: w.env, roster: w.roster, mem: w.env.MEMORY, now: new Date().toISOString(), ms: Date.now(), settings: async (k: string) => ({ locker: { minRank: "Percent_3", tiers: [], bonus: [] } })[k], events: w.env.EVENTS, chat: w.env.CHAT }) as never;
  const join = async (from: string, to: string) => {
    await mergeMember(w.env, here.tables, from, to, `m-${from}`, new Date().toISOString());
    await here.merged!(base(), from, to);
  };
  const a = await w.add("partner2", "甲.pdf");
  await w.add("partner2", "聊天甲.pdf", { chat: true });
  const b = await w.add("partner", "乙.pdf", { level: "custom", rule: { people: ["partner2"] } });
  await w.add("partner", "聊天乙.pdf", { chat: true });
  w.env.DB.raw.prepare("UPDATE locker_files SET code = ? WHERE id = ?").run(a.code, b.id);
  w.env.DB.raw.prepare("UPDATE locker_codes SET code = ? WHERE file_id = ?").run(a.code, b.id);
  await join("partner2", "partner");
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files WHERE owner_id = 'partner'").n, 4);
  assert.equal(w.one("SELECT COUNT(DISTINCT code) AS n FROM locker_files").n, 4);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_folders WHERE id LIKE 'chat-%'").n, 1);
  assert.match(w.one("SELECT rule_json FROM locker_files WHERE id = ?", b.id).rule_json, /"partner"/);
  await join("partner", "founder");
  assert.equal(w.one("SELECT COUNT(*) AS n FROM locker_files WHERE level <> 'platinum'").n, 0);
  await here.gone!(base(), "founder");
  await removeMember(w.env, here.tables, "founder");
  assert.deepEqual([w.one("SELECT COUNT(*) AS n FROM locker_files").n, w.one("SELECT COUNT(*) AS n FROM locker_folders").n], [0, 0]);
});
