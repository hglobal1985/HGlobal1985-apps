/** 寫入的上限：內容多大、一分鐘幾次、七天傳多少、伺服器去連的外部網址、按兩次只算一次。 */
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { blankSync, type Speech, type SpeechFixed } from "../../../packages/shared/src/index.ts";
import { filesIn, readSource } from "../src/domains/imports/read.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { openPublic } from "../src/kernel/webpage.ts";
import { start as chat } from "./chat-world.ts";
import { mp3, speechWorld } from "./speech-world.ts";
import { world } from "./world.ts";

const real = net.fetch;
beforeEach(() => void (net.fetch = real));
after(() => void (net.fetch = real));
/** 假的外面：網址 → 轉去哪裡，或內容；沒寫的都連不上。回傳連過哪些。 */
function outside(map: Record<string, string | { to: string }>): string[] {
  const seen: string[] = [];
  net.fetch = (async (u: string, init?: RequestInit) => {
    seen.push(String(u));
    const x = map[String(u)];
    if (x === undefined) throw new Error("連不上");
    if (typeof x === "string") return new Response(x, { headers: { "content-type": "text/html" } });
    if (init?.redirect !== "manual") return net.fetch(x.to, init); // 沒有說要自己看的，就會直接跟過去
    return new Response(null, { status: 302, headers: { location: x.to } });
  }) as typeof net.fetch;
  return seen;
}

test("送來的內容太大、不是一包資料：當場說清楚，不會整包讀進記憶體、也不會變成系統錯誤", async () => {
  const w = await world();
  const send = (init: RequestInit) => w.as("partner").raw("/api/v3/lists", { method: "POST", ...init });
  const said = await send({ body: "{}", headers: { "content-length": "99000000" } });
  assert.equal(said.status, 413);
  // 沒有先說多大：邊讀邊數，超過就停
  let given = 0;
  const endless = new ReadableStream<Uint8Array>({ pull: (s) => void (given++, s.enqueue(new Uint8Array(1_000_000).fill(32))) });
  assert.equal((await send({ body: endless, duplex: "half" } as RequestInit)).status, 413);
  assert.ok(given < 20, `讀了 ${given} MB 才停`);
  // 上傳的圖、轉給會員中心的也一樣：訪客也送得到，不可以被一個人塞滿
  for (const [who, to] of [["guest", "/id/login/start"], ["super", "/images/cover"]] as const) {
    given = 0;
    const body = new ReadableStream<Uint8Array>({ pull: (s) => void (given++, s.enqueue(new Uint8Array(1_000_000).fill(32))) });
    assert.deepEqual([(await w.as(who).raw(`/api/v3${to}`, { method: "POST", body, duplex: "half" } as RequestInit)).status, given < 40], [413, true], to);
  }
  for (const body of ["null", "[]", "[null]", "5", '"x"', "{壞掉"]) assert.equal((await send({ body })).status, 400, body);
  assert.equal((await w.as("super").raw("/api/v3/images/cover", { method: "POST", body: "x", headers: { "content-length": "99000000" } })).status, 413);
});

test("一分鐘最多送幾次：登入的照會員算、背景自己送的另外算；沒登入的照網路位址算", async () => {
  const used = new Map<string, number>();
  const only = (max: number) => ({ limit: async ({ key }: { key: string }) => (used.set(key, (used.get(key) ?? 0) + 1), { success: used.get(key)! <= max }) });
  const w = await world({ env: { RL_WRITE: only(3), RL_GUEST: only(5) } as never });
  const like = (who: string, on: boolean, ip = "203.0.113.1") => w.as(who).post("/like", { kind: "play", id: "l-n1", on }, { "cf-connecting-ip": ip }).then((r) => r.status);
  const many = async (n: number, run: (i: number) => Promise<number>) => Array.from({ length: n }).reduce<Promise<number[]>>(async (p, _, i) => [...(await p), await run(i)], Promise.resolve([]));
  assert.deepEqual((await many(5, (i) => like("partner", i % 2 === 0))).slice(-2), [429, 429]);
  assert.equal((await w.as("partner").post("/lists", { title: "示範清單" })).status, 200, "按讚按太快，不會害別的按鈕不能用");
  assert.deepEqual((await many(6, (i) => like("guest", i % 2 === 0))).slice(-2), [200, 429]);
  assert.equal(await like("guest", true, "203.0.113.2"), 200, "別的地方來的不受影響");
  assert.equal((await w.as("newbie").get("/lists")).status, 200, "讀的不算");
});

test("上傳：一段少了、多了當場請他重傳；一般會員七天最多 100 GB，能編課程的人不限", async () => {
  const w = await world();
  const MB = 1024 * 1024;
  const p = w.as("partner");
  const up = (await p.post("/files/uploads", { name: "影片.mp4", type: "video/mp4", size: 40 * MB + 5 })).body as { id: string; part: number };
  const part = (n: number, size: number) => p.raw(`/api/v3/files/uploads/${up.id}/${n}`, { method: "PUT", body: new Uint8Array(size) }).then((r) => r.status);
  assert.deepEqual([await part(1, 10), await part(2, 6), await part(2, 4), await part(3, 5), await part(1, 40 * MB + 1)], [400, 400, 400, 400, 413]);
  assert.deepEqual([await part(1, 40 * MB), await part(2, 5)], [200, 200]);
  assert.equal((await p.post(`/files/uploads/${up.id}/done`)).status, 200);
  assert.equal((await w.as("newbie").raw(`/api/v3/files/uploads/${up.id}/1`, { method: "PUT", body: new Uint8Array(5) })).status, 404, "別人的上傳碰不到");
  for (const who of ["partner", "president", "founder"]) w.env.DB.raw.prepare("INSERT INTO uploads (id, member_id, name, bytes, key, hash, created_at, done_at) VALUES (?, ?, '大檔', ?, ?, 'x', '2026-12-01', '2026-12-01')").run(`big-${who}`, who, 100 * 1024 * MB, `k-${who}`);
  const one = (who: string) => w.as(who).raw("/api/v3/files/upload?name=a.txt", { method: "POST", body: "示範", headers: { "content-length": "6" } }).then((r) => r.status);
  assert.deepEqual([await one("partner"), await one("newbie"), await one("president"), await one("founder")], [413, 200, 200, 200]);
  assert.equal((await p.post("/files/uploads", { name: "另一個.mp4", size: 200 * MB })).body.error.code, "week_full");
});

test("伺服器去連的外部網址：轉到內部位址就停；沒有加密的舊網站照樣讀得到", async () => {
  const seen = outside({ "https://a.example/": { to: "https://b.example/pic" }, "https://b.example/pic": "圖", "https://bad.example/": { to: "https://169.254.169.254/x" }, "https://bad2.example/": { to: "http://b.example/pic" }, "https://loop.example/": { to: "https://loop.example/" } });
  assert.equal(await (await openPublic("https://a.example/"))!.text(), "圖");
  for (const x of ["https://bad.example/", "https://bad2.example/", "https://loop.example/", "https://127.0.0.1/", "https://office.internal/", "http://b.example/pic", "file:///etc/passwd", null, undefined]) assert.equal(await openPublic(x), null, String(x));
  assert.deepEqual(seen.filter((u) => /169|127\.0|internal|^http:|file:/.test(u)), []);
  assert.equal(seen.filter((u) => u.includes("loop")).length, 5, "轉圈圈的最多跟四次");

  const page = '<title>舊網站</title><a href="/a.pdf">年度報告.pdf</a>';
  const w = await world();
  const read = (url: string) => readSource(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5), { kind: "page", ref: url, url });
  outside({ "http://old.example/list": { to: "http://old.example/new" }, "http://old.example/new": page });
  assert.deepEqual((await read("https://old.example/list")).items.map((x) => x.title), ["年度報告"]);
  const inside = outside({ "https://trick.example/": { to: "http://192.168.0.1/admin" }, "http://trick.example/": { to: "http://192.168.0.1/admin" }, "http://192.168.0.1/admin": page });
  await assert.rejects(read("https://trick.example/"));
  assert.deepEqual(inside.filter((u) => u.includes("192.168")), []);
  assert.equal(filesIn(page, "https://old.example/list").length, 1);
});

test("登記手機通知：送通知的位址只收公開的網站", async () => {
  const w = await world();
  const keys = { p256dh: "B".repeat(87), auth: "a".repeat(22) };
  const add = (endpoint: string) => w.as("partner").post("/push/devices", { endpoint, keys }).then((r) => r.status);
  assert.equal(await add("https://push.example.com/abc"), 200);
  for (const bad of ["https://10.0.0.1/abc", "https://localhost/abc", "https://db.internal/abc", "http://push.example.com/abc", "https://user:pw@push.example.com/abc"]) assert.equal(await add(bad), 400, bad);
  assert.equal(w.all("SELECT 1 FROM push_devices").length, 1);
});

test("群發按兩次：大家只收到一則；收回以後可以再發；預約在不同時間的各算各的", async () => {
  const w = await chat();
  const cast = async (more: object = {}) => {
    const r = await w.as("secretary").post("/chat/broadcast", { sender: "hq", body: "明天停電", parts: [], filter: {}, ...more });
    await w.drain(true);
    return r.body.item?.id as number;
  };
  const first = await cast();
  assert.equal(await cast(), first);
  assert.notEqual(await cast({ body: "明天不停電了" }), first);
  assert.equal((await w.as("secretary").post(`/chat/broadcast/${first}/erase`)).status, 200);
  await w.drain(true);
  assert.notEqual(await cast(), first, "收回以後再發，是新的一則");
  const at = (h: number) => new Date(Date.now() + h * 3600_000).toISOString();
  const [a, b] = [at(2), at(3)];
  const [x, y, z] = [await cast({ body: "預約", sendAt: a }), await cast({ body: "預約", sendAt: b }), await cast({ body: "預約", sendAt: a })];
  assert.deepEqual([x === y, x === z], [false, true]);
  assert.equal((await w.as("secretary").post("/chat/broadcast", { sender: "hq", body: "x", parts: [null] })).status, 200, "夾著空的附件不會壞掉");
});

test("逐字稿：主人關起來的，別人不能送修改，也看不到內容；主人自己照樣可以改", async () => {
  const w = await speechWorld();
  const f = await w.add("partner", "錄音.mp3", { level: "public" }, mp3(120));
  const to = `/speech/file/${f.id}`;
  await w.as("partner").post(`${to}/start`);
  await w.settle();
  const [from, end, before, part] = (await w.as("partner").get<Speech>(to)).body.lines[0]!;
  const fix = { part, from, to: end, before, after: "這是改過的一句。" };
  await w.as("partner").put(to, { on: false });
  assert.equal((await w.as("newbie").put<SpeechFixed>(`${to}/text`, fix)).status, 403, "主人關起來了");
  assert.equal(w.all("SELECT 1 FROM transcript_fixes").length, 0);
  await w.as("partner").put(to, { on: true });
  assert.equal((await w.as("newbie").put<SpeechFixed>(`${to}/text`, fix)).body.how, "sent", "開放了就可以幫忙");
  await w.as("partner").put(to, { on: false });
  assert.equal((await w.as("partner").put<SpeechFixed>(`${to}/text`, { ...fix, after: "主人自己改。" })).body.how, "saved", "主人自己隨時可以改");
});

test("每個月自動開一門課：只有管理中心的人可以打開，這一堂的幫手不行", async () => {
  const w = await world({ env: { YOUTUBE_API_KEY: "示範" } });
  w.env.DB.raw.exec("INSERT INTO course_helpers (course_id, member_id, can_review, can_edit, by_id, created_at) VALUES ('c-class', 'newbie', 0, 1, 'super', '2026-12-01'); UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  outside({});
  net.fetch = (async (u: string) => Response.json(String(u).includes("/playlists?") ? { items: [{ snippet: { title: "示範清單" } }] } : { items: [] })) as typeof net.fetch;
  const body = (monthly: boolean, more = {}) => ({ url: "https://www.youtube.com/playlist?list=PLdemo0000000001", course: "c-class", label: "示範", block: "", rule: { ...blankSync(), monthly }, every: 7, weekday: 3, skip: [], ...more });
  assert.equal((await w.as("newbie").post("/imports/syncs", body(true))).status, 403);
  const made = await w.as("newbie").post("/imports/syncs", body(false));
  assert.equal(made.status, 200, JSON.stringify(made.body));
  const { id, ver } = made.body.item;
  assert.equal((await w.as("newbie").put(`/imports/syncs/${id}`, body(true, { ver }))).status, 403);
  const on = await w.as("secretary").put(`/imports/syncs/${id}`, body(true, { ver }));
  assert.deepEqual([on.status, on.body.error?.code ?? on.body.item.rule.monthly], (await w.as("secretary").get("/imports/syncs")).status === 200 ? [200, true] : [403, "forbidden"]);
  assert.equal((await w.as("super").put(`/imports/syncs/${id}`, body(true, { ver: (await w.as("super").get("/imports/syncs")).body.items[0].ver }))).status, 200);
  const now = (await w.as("super").get("/imports/syncs")).body.items[0];
  assert.equal((await w.as("newbie").put(`/imports/syncs/${id}`, body(true, { ver: now.ver, label: "換個名字" }))).status, 200, "總部開好以後，幫手改別的設定照樣可以");
});
