/** 匯入：播放清單、雲端資料夾、網頁檔案，自動檢查，重複的影片。 */
import assert from "node:assert/strict";
import { after, beforeEach, test } from "node:test";
import { blankSync, type DupView, type FoundList, type StudioCourse, type SyncDone, dayIn, type SyncRow, type TodayPage } from "../src/shared.ts";
import { asSystem } from "../src/domains/imports/system.ts";
import { filesIn, fileTitle } from "../src/domains/imports/read.ts";
import { centerIn, nextRun, runSync } from "../src/domains/imports/sync.ts";
import { sameGjTitle, sameStills, sameTitle } from "../src/domains/imports/dups.ts";
import { net } from "../src/kernel/net.ts";
import { Job } from "../src/kernel/jobs.ts";
import { type World, world } from "./world.ts";

const real = net.fetch;
after(() => void (net.fetch = real));

type V = { id: string; title: string; on: string; sec?: number };
let videos: V[] = [];
let down = 0;
let stills = new Map<string, string>();
const json = (x: unknown) => new Response(JSON.stringify(x), { headers: { "content-type": "application/json" } });
const vid = (n: number) => `clip${String(n).padStart(7, "0")}`;
beforeEach(() => {
  down = 0;
  stills = new Map();
  videos = [{ id: vid(1), title: "一月會議", on: "2026-01-05" }, { id: vid(2), title: "二月會議", on: "2026-02-05" }, { id: vid(3), title: "三月會議", on: "2026-03-05" }];
  net.fetch = (async (input: string) => {
    const u = new URL(input);
    if (down) return new Response("", { status: down });
    if (u.pathname.endsWith("/playlistItems")) return json({ items: [...videos, { id: "gone0000001" }].map((v) => ({ contentDetails: { videoId: v.id } })) });
    if (u.pathname.endsWith("/playlists")) return json({ items: [{ snippet: { title: "每月會議" } }] });
    if (u.pathname.endsWith("/videos")) {
      const ask = new Set((u.searchParams.get("id") ?? "").split(","));
      return json({ items: videos.filter((v) => ask.has(v.id)).map((v) => ({ id: v.id, snippet: { title: v.title, publishedAt: `${v.on}T04:00:00Z` }, contentDetails: { duration: `PT${v.sec ?? 600}S` }, status: { embeddable: true } })) });
    }
    if (u.hostname === "i.ytimg.com") return new Response(stills.get(u.pathname.split("/")[2]!) ?? "", { status: stills.has(u.pathname.split("/")[2]!) ? 200 : 404 });
    if (u.pathname === "/drive/v3/files") return json({ files: [{ id: "driveFile0001", name: "202611 溝通會(公益).pdf", mimeType: "application/pdf", createdTime: "2026-11-20T01:00:00Z" }, { id: "driveFile0002", name: "公告內容", mimeType: "application/vnd.google-apps.document", createdTime: "2026-11-21T01:00:00Z" }] });
    if (u.pathname.startsWith("/drive/v3/files/")) return json({ name: "簡報" });
    if (u.hostname === "files.example.com") return new Response('<title>公開文件</title><a href="/a_20260101000000.pdf">年度報告.pdf</a>');
    return new Response("", { status: 404 });
  }) as typeof net.fetch;
});
/** 時間到了：排程和它排的工作都做完。 */
async function cron(w: World, name: string) {
  await w.app.queue({ messages: [{ id: "", body: { cron: name }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, w.env, w.exec);
  await w.drain(true);
}
const LIST = "https://www.youtube.com/playlist?list=PLdemo000001";
const titles = (x: StudioCourse) => x.doc.order.map((id) => (id.startsWith("#") ? `#${x.doc.blocks[id.slice(1)]?.title ?? id.slice(1)}` : x.doc.lessons[id]!.title));
const env = { YOUTUBE_API_KEY: "k", GOOGLE_DRIVE_API_KEY: "k" };
const open = async (w: World, id: string) => (await w.as("super").get(`/studio/courses/${id}`)).body as StudioCourse;
const add = async (w: World, more: Record<string, unknown> = {}) => w.as("super").post("/imports/syncs", { url: LIST, course: "c-new", label: "會議", block: "", rule: blankSync(), every: 7, weekday: 3, skip: [], ...more });

test("讀播放清單：名稱、日期、標出別張卡已經有的；讀不到的說有幾支；訪客和一般會員不行", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const one = (await s.post("/imports/read", { url: LIST, course: "c-new" })).body as FoundList;
  assert.deepEqual([one.kind, one.name, one.items.length, one.items[0]!.on, one.items[0]!.ref], ["list", "每月會議", 3, "2026-01-05", `yt:${vid(1)}`]);
  assert.match(one.note, /有 1 支讀不到/);
  assert.equal((await w.as("consumer").post("/imports/read", { url: LIST })).status, 403);
  assert.equal((await s.post("/imports/read", { url: "https://www.youtube.com/watch?v=abcdefghijk" })).status, 400);
  down = 404;
  const gone = await s.post("/imports/read", { url: LIST });
  assert.deepEqual([gone.status, gone.body.error.code], [404, "list_gone"]);
});

test("設好就先加一次；下次只加新的；刪掉的不加回來，除非按「加回來」；改規則只改沒被人改過的名稱", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const had = titles(await open(w, "c-new")).length;
  const made = (await add(w, { skip: [`yt:${vid(3)}`] })).body as SyncDone;
  assert.deepEqual([made.added, made.item.course?.id, made.item.last?.ok, made.item.weekday], [2, "c-new", true, 3]);
  const x = await open(w, "c-new");
  assert.equal(titles(x).length, had + 2);
  assert.equal(x.edited?.by !== "自動加入", true);
  // 有一支新的；二月那一支被刪掉
  const feb = Object.values(x.doc.lessons).find((l) => l.title === "二月會議")!;
  await s.post("/studio/courses/c-new/publish", { edits: { [`l:${feb.id}`]: [feb, null], order: [x.doc.order, x.doc.order.filter((i) => i !== feb.id)] }, keep: [] });
  videos.push({ id: vid(4), title: "四月會議", on: "2026-04-05" });
  const run = (await s.post(`/imports/syncs/${made.item.id}/run`, {})).body as SyncDone;
  assert.deepEqual([run.added, run.item.gone], [1, 1]);
  assert.equal(titles(await open(w, "c-new")).includes("二月會議"), false);
  assert.ok(run.undo, "手動檢查加進來的可以復原");
  const back = (await s.post(`/imports/syncs/${made.item.id}/run`, { back: true })).body as SyncDone;
  assert.equal(back.added, 2, "二月，還有一開始沒有勾的三月");
  // 改規則：四月的名稱被人改過，不動
  const y = await open(w, "c-new");
  const apr = Object.values(y.doc.lessons).find((l) => l.title === "四月會議")!;
  await s.post("/studio/courses/c-new/publish", { edits: { [`l:${apr.id}.title`]: ["四月會議", "精華"] }, keep: [] });
  const put = await s.put(`/imports/syncs/${made.item.id}`, { ...made.item, block: "", ver: made.item.ver, rule: { ...blankSync(), name: "2026 {標題}" } });
  assert.equal(put.status, 200);
  assert.equal((await s.put(`/imports/syncs/${made.item.id}`, { ...made.item, ver: "old" })).status, 409);
  await s.post(`/imports/syncs/${made.item.id}/run`, {});
  const names = titles(await open(w, "c-new"));
  assert.ok(names.includes("精華") && names.includes("2026 一月會議") && !names.includes("2026 四月會議"));
});

test("時間到了自動檢查：寫「自動加入」、不通知、讀不到記下原因，連續三次才提醒", async () => {
  const w = await world({ env });
  const made = (await add(w)).body as SyncDone;
  videos.push({ id: vid(9), title: "九月會議", on: "2026-09-05" });
  const outs = (await w.all("SELECT COUNT(*) n FROM jobs WHERE kind = 'studio.tell'"))[0]!.n;
  await w.drain(true);
  w.env.DB.raw.exec("UPDATE syncs SET next_at = '2020-01-01T00:00:00.000Z'");
  await cron(w, "imports.syncs");
  const row = await w.one("SELECT * FROM syncs WHERE id = ?", made.item.id);
  assert.deepEqual([row!.last_added, row!.fails, String(row!.next_at) > new Date().toISOString()], [1, 0, true]);
  const old = (await w.as("super").get("/studio/courses/c-new/versions")).body.items[0];
  assert.deepEqual([old.by, old.note], ["自動加入", "從「會議」加入"]);
  assert.equal((await w.all("SELECT COUNT(*) n FROM jobs WHERE kind = 'studio.tell'"))[0]!.n, outs, "不通知訂閱的人");
  down = 403;
  for (let i = 0; i < 3; i++) await runSync(asSystem(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5)), made.item.id).catch(() => undefined);
  const bad = await w.one("SELECT fails, last_note FROM syncs WHERE id = ?", made.item.id);
  assert.deepEqual([bad!.fails, /查詢次數用完/.test(String(bad!.last_note))], [3, true]);
});

test("課程丟進回收桶：自動檢查先停，時間留著；救回來就繼續", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const id = (await add(w)).body.item.id as string;
  videos.push({ id: vid(4), title: "四月會議", on: "2026-04-05" });
  assert.equal((await s.del("/studio/courses/c-new")).status, 200);
  const due = "2020-01-01T00:00:00.000Z";
  w.env.DB.raw.exec(`UPDATE syncs SET next_at = '${due}' WHERE id = '${id}'`);
  const sql = () => String(w.one("SELECT next_at FROM syncs WHERE id = ?", id).next_at);
  await cron(w, "imports.syncs");
  assert.equal(sql(), due, "在回收桶裡不排、也不改時間");
  assert.equal((await s.post("/studio/trash/c-new/back", {})).status, 200);
  await cron(w, "imports.syncs");
  assert.notEqual(sql(), due);
  assert.ok(titles(await open(w, "c-new")).some((t) => t.includes("四月會議")), "救回來就接著加新的");
});

test("雲端資料夾、網頁檔案：存成連結、照規則取名；拿掉設定可以連教材一起刪、可以復原", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const drive = (await add(w, { url: "https://drive.google.com/drive/folders/demoFolder000001", rule: { ...blankSync(), name: "{年}年{月}月 簡報{括號}", types: ["pdf"] } })).body as SyncDone;
  const x = await open(w, "c-new");
  const l = Object.values(x.doc.lessons).find((v) => v.title === "2026年11月 簡報（公益）")!;
  assert.deepEqual([drive.item.kind, l.on, l.files[0]!.url, l.files[0]!.type], ["drive", "2026-11-20", "https://drive.google.com/file/d/driveFile0001/view", "pdf"], "是 PDF 就記成 PDF，圖示才會對");
  // 以前只看網址、記成「雲端硬碟」的：自動檢查時改對，名稱、順序都不動。
  w.all("UPDATE attachments SET type = 'google_drive' WHERE id = ?", l.files[0]!.id);
  assert.equal(drive.added, 1, "只要 PDF：Google 文件不加");
  assert.deepEqual(((await s.post(`/imports/syncs/${drive.item.id}/run`, {})).body as SyncDone).added, 0, "以後自動檢查也不加");
  assert.equal((await open(w, "c-new")).doc.lessons[l.id]!.files[0]!.type, "pdf");
  assert.deepEqual(["2026-12-21 | 產品培訓", "2026年3月5日 上課", "2026-13-40 亂寫", "202611 溝通會", "第 2026-1-2 次"].map(dayIn), ["2026-12-21", "2026-03-05", null, null, null], "檔名開頭的日期才是資料的日期");
  const page = (await add(w, { url: "https://files.example.com/list", rule: { ...blankSync(), place: "top" } })).body as SyncDone;
  assert.deepEqual([page.item.kind, page.added, titles(await open(w, "c-new"))[0]], ["page", 1, "年度報告"]);
  const gone = await s.del(`/imports/syncs/${page.item.id}?lessons=1`);
  assert.equal(gone.body.lessons, 1);
  assert.equal(titles(await open(w, "c-new")).includes("年度報告"), false);
  await s.post(`/undo/${gone.body.undo.id}`, {});
  assert.equal(titles(await open(w, "c-new")).includes("年度報告"), true);
  assert.equal(((await s.get("/imports/syncs")).body.items as SyncRow[]).length, 2);
  await s.put("/imports/syncs/order", { ids: [page.item.id, drive.item.id] });
  assert.deepEqual(((await s.get("/imports/courses/c-new")).body.items as SyncRow[]).map((r) => r.id), [page.item.id, drive.item.id]);
});

test("只要簡報和 PDF：資料夾後來多了圖片，按「現在檢查」也不會加；加錯的拿得掉、紀錄也清掉", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const [FILE, real] = [(id: string, name: string, mimeType: string) => ({ id, name, mimeType, createdTime: "2026-11-20T01:00:00Z" }), net.fetch];
  let files = [FILE("driveFile0001", "甲.pdf", "application/pdf"), FILE("driveFile0002", "乙.pptx", "application/vnd.openxmlformats-officedocument.presentationml.presentation")];
  net.fetch = (async (input: string) => (new URL(input).pathname === "/drive/v3/files" ? json({ files }) : real(input))) as typeof net.fetch;
  const { item } = (await add(w, { url: "https://drive.google.com/drive/folders/demoFolder000002" })).body as SyncDone;
  assert.deepEqual([...item.rule.types].sort(), ["pdf", "ppt"], "沒有挑過的，也把現在這幾種記下來");
  files = [...files, FILE("driveFile0003", "丙.jpg", "image/jpeg"), FILE("driveFile0004", "丁.pdf", "application/pdf")];
  // 以前存成空的那一份：照已經加進來的那幾種補上。
  w.all("UPDATE syncs SET rule_json = json_set(rule_json, '$.types', json('[]')) WHERE id = ?", item.id);
  const ran = (await s.post(`/imports/syncs/${item.id}/run`, {})).body as SyncDone;
  assert.equal(ran.added, 1);
  assert.deepEqual([...ran.item.rule.types].sort(), ["pdf", "ppt"]);
  assert.match(ran.item.last!.note, /另外 1 個不是打勾的檔案類型/);
  const has = async () => titles(await open(w, "c-new")).filter((t) => ["甲", "乙", "丙", "丁"].includes(t)).sort();
  assert.deepEqual(await has(), ["丁", "乙", "甲"].sort());
  // 圖片已經加進來了，才改成不要圖片。
  const set = (types: string[]) => w.all("UPDATE syncs SET rule_json = json_set(rule_json, '$.types', json(?)) WHERE id = ?", JSON.stringify(types), item.id);
  set(["ppt", "pdf", "image"]);
  assert.equal(((await s.post(`/imports/syncs/${item.id}/run`, {})).body as SyncDone).added, 1);
  set(["ppt", "pdf"]);
  w.all("INSERT INTO jobs (id, kind, key, lane, payload_json, status, run_at, tries, created_at) VALUES ('j1', 'imports.trim', 'trim1', 'heavy', ?, 'wait', '2020-01-01T00:00:00.000Z', 0, '2020-01-01T00:00:00.000Z')", JSON.stringify({ id: item.id }));
  await w.app.queue({ messages: [{ id: "", body: { job: "trim1" }, attempts: 1, timestamp: new Date(), ack() {}, retry() {} }] } as never, w.env, w.exec);
  await w.drain(true);
  assert.deepEqual(await has(), ["丁", "乙", "甲"].sort());
  set(["ppt", "pdf", "image"]);
  assert.equal(((await s.post(`/imports/syncs/${item.id}/run`, {})).body as SyncDone).added, 1, "以後再勾圖片，加得回來");
});

test("匯入錯了：某一次加的整次拿掉、可以復原、不會再加回來；檔案類型改少時，已經加的那幾種一起拿掉", async () => {
  const w = await world({ env });
  const s = w.as("super");
  const [FILE, real] = [(id: string, name: string, mimeType: string) => ({ id, name, mimeType, createdTime: "2026-11-20T01:00:00Z" }), net.fetch];
  let files = [FILE("driveFile0001", "甲.pdf", "application/pdf"), FILE("driveFile0002", "乙.jpg", "image/jpeg")];
  net.fetch = (async (input: string) => (new URL(input).pathname === "/drive/v3/files" ? json({ files }) : real(input))) as typeof net.fetch;
  const { item } = (await add(w, { url: "https://drive.google.com/drive/folders/demoFolder000003", rule: { ...blankSync(), types: ["pdf", "image"] } })).body as SyncDone;
  const has = async () => titles(await open(w, "c-new")).filter((t) => ["甲", "乙", "丙"].includes(t)).sort().join("");
  const card = async () => ((await s.get("/imports/courses/c-new")).body.items as SyncRow[]).find((r) => r.id === item.id)!;
  // 第一次的時間往前推，兩次才分得開。
  w.all("UPDATE lessons SET created_at = strftime('%Y-%m-%dT%H:%M:%fZ', created_at, '-5 minutes') WHERE id IN (SELECT lesson_id FROM sync_items WHERE sync_id = ?)", item.id);
  files = [...files, FILE("driveFile0003", "丙.pdf", "application/pdf")];
  assert.equal(((await s.post(`/imports/syncs/${item.id}/run`, {})).body as SyncDone).added, 1);
  const two = (await card()).batches;
  assert.deepEqual(two.map((x) => x.n), [1, 2], "每一次各一筆，新的在前");
  const before = titles(await open(w, "c-new")).length;
  const gone = await s.post(`/imports/syncs/${item.id}/out`, { at: two[0]!.at });
  assert.deepEqual([gone.body.n, await has(), titles(await open(w, "c-new")).length], [1, "乙甲", before - 1], "只拿掉那一次加的，別的都不動");
  assert.equal(((await s.post(`/imports/syncs/${item.id}/run`, {})).body as SyncDone).added, 0, "拿掉的不會再加回來");
  await s.post(`/undo/${gone.body.undo.id}`, {});
  assert.equal(await has(), "丙乙甲");
  // 只留 PDF：圖片一起拿掉；復原以後紀錄也回來。
  const now = await card();
  const kept = (await s.put(`/imports/syncs/${item.id}`, { label: now.label, block: "", rule: { ...now.rule, types: ["pdf"] }, every: 7, weekday: null, ver: now.ver })).body as { item: SyncRow };
  assert.deepEqual(kept.item.rule.types, ["pdf"]);
  assert.equal(((await s.get(`/imports/syncs/${item.id}/found`)).body as FoundList).mine?.length, 3);
  const out = await s.post(`/imports/syncs/${item.id}/out`, { other: true });
  assert.deepEqual([out.body.n, await has()], [1, "丙甲"]);
  await s.post(`/undo/${out.body.undo.id}`, {});
  assert.equal(await has(), "丙乙甲");
  assert.equal((await card()).batches.reduce((n, x) => n + x.n, 0), 3);
  assert.equal((await s.post(`/imports/syncs/${item.id}/out`, {})).status, 400);
});

test("設這一份以前就在卡裡的，不算它加的", async () => {
  const w = await world({ env });
  const { item } = (await add(w)).body as SyncDone;
  const id = String(w.all("SELECT lesson_id AS l FROM sync_items WHERE sync_id = ? AND lesson_id IS NOT NULL LIMIT 1", item.id)[0]!.l);
  w.all("UPDATE lessons SET created_at = '2020-01-01T00:00:00.000Z' WHERE id = ?", id);
  const x = ((await w.as("super").get("/imports/courses/c-new")).body.items as SyncRow[])[0]!;
  assert.deepEqual(x.batches.map((b) => b.n), [item.batches[0]!.n - 1]);
});

test("每個月一門課：照示範的那門課開新的一門，主辦照標題猜；同一個月的放一起", async () => {
  const w = await world({ env });
  videos = [{ id: vid(1), title: "銅章會議", on: "2026-11-05" }, { id: vid(2), title: "銅章會議（二）", on: "2026-11-25" }, { id: vid(3), title: "銅章會議", on: "2026-12-05" }];
  const made = (await add(w, { course: "c-class", rule: { ...blankSync(), monthly: true } })).body as SyncDone;
  assert.equal(made.added, 3);
  const all = await w.all("SELECT id, title, status, (SELECT COUNT(*) FROM lessons l WHERE l.course_id = c.id) n FROM courses c WHERE title LIKE '%2026年1_月' ORDER BY title");
  assert.deepEqual(all.map((r) => [String(r.title).slice(-8), r.status, r.n]), [["2026年11月", "published", 2], ["2026年12月", "published", 1]]);
  videos.push({ id: vid(4), title: "銅章會議（三）", on: "2026-12-25" });
  assert.equal(((await w.as("super").post(`/imports/syncs/${made.item.id}/run`, {})).body as SyncDone).added, 1);
  assert.equal((await w.all("SELECT 1 FROM courses WHERE title LIKE '%2026年1_月'")).length, 2);
});

test("重複的影片：同一支放兩張卡、同一個檔案傳兩次都找得到；留一邊、補上沒填的、可以復原、之後不再加回來", async () => {
  const w = await world({ env });
  const s = w.as("super");
  await add(w);
  await add(w, { course: "c-free", label: "另一份" });
  // 一月那一支又傳了一次：畫面完全一樣
  videos.push({ id: vid(7), title: "完全不一樣的標題", on: "2026-06-06", sec: 601 });
  await add(w, { course: "c-class", rule: { ...blankSync(), only: ["完全不一樣"] } });
  for (const v of [vid(1), vid(7)]) stills.set(v, "same-picture");
  for (const v of [vid(2), vid(3)]) stills.set(v, v);
  const n = (await s.post("/imports/dups/scan", {})).body;
  assert.deepEqual([n.open, n.fresh], [4, 4]);
  const view = (await s.get("/imports/dups")).body as DupView;
  assert.deepEqual(view.open.map((p) => p.why).sort(), ["same", "same", "same", "stills"]);
  const pair = view.open.find((p) => p.why === "same" && p.a.title === "一月會議")!;
  const both = view.open.find((p) => p.a.title === "二月會議")!;
  assert.equal((await s.post(`/imports/dups/${encodeURIComponent(both.id)}`, { keep: "both" })).status, 200);
  const keep = await s.post(`/imports/dups/${encodeURIComponent(pair.id)}`, { keep: "a" });
  assert.equal(titles(await open(w, pair.b.course.id)).includes("一月會議"), false);
  await s.post(`/undo/${keep.body.undo.id}`, {});
  assert.equal(titles(await open(w, pair.b.course.id)).includes("一月會議"), true);
  await s.post(`/imports/dups/${encodeURIComponent(pair.id)}`, { keep: "a" });
  const again = ((await s.get("/imports/syncs")).body.items as SyncRow[]).find((r) => r.course?.id === pair.b.course.id)!;
  assert.equal(((await s.post(`/imports/syncs/${again.id}/run`, {})).body as SyncDone).added, 1, "只有清單後來多的那一支");
  assert.equal(titles(await open(w, pair.b.course.id)).includes("一月會議"), false, "決定不要的不會再加回來");
  const left = (await s.get("/imports/dups")).body as DupView;
  assert.deepEqual([left.open.some((p) => p.id === pair.id || p.id === both.id), left.done.length], [false, 2]);
  assert.equal((await w.as("president").get("/imports/dups")).status, 403);
});

test("合併定案後：讚、留言、看到哪裡接到留下的那一支", async () => {
  const w = await world({ env });
  const s = w.as("super");
  videos = [{ id: vid(1), title: "年終大會完整版", on: "2026-01-05" }];
  await add(w);
  videos = [{ id: vid(2), title: "年終大會完整版", on: "2026-01-09" }];
  await add(w, { course: "c-free" });
  stills.set(vid(1), "x".repeat(1000));
  stills.set(vid(2), `${"x".repeat(1000)}y`);
  await s.post("/imports/dups/scan", {});
  const pair = ((await s.get("/imports/dups")).body as DupView).open[0]!;
  assert.equal(pair.why, "stills");
  const [k, d] = [pair.a, pair.b];
  const play = async (id: string) => String((await w.one("SELECT play_id FROM lessons WHERE id = ?", id))!.play_id);
  const [pk, pd] = [await play(k.id), await play(d.id)];
  w.env.DB.raw.exec(`INSERT INTO likes (kind, target_id, member_id, at) VALUES ('play', '${pd}', 'm-1', '2026-01-01')`);
  w.env.DB.raw.exec(`INSERT INTO counts (kind, target_id, likes) VALUES ('play', '${pd}', 1)`);
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, pct, seconds, first_at, last_at) VALUES ('m-1', '${pd}', '${d.id}', '${d.course.id}', 40, 100, '2026-01-01', '2026-01-02')`);
  await s.post(`/imports/dups/${encodeURIComponent(pair.id)}`, { keep: "a" });
  w.env.DB.raw.exec("UPDATE jobs SET run_at = '2020-01-01T00:00:00.000Z' WHERE kind = 'imports.merge'");
  await w.drain(true);
  assert.equal((await w.one("SELECT likes FROM counts WHERE kind = 'play' AND target_id = ?", pk))!.likes, 1);
  assert.deepEqual(w.env.WATCH.raw.prepare("SELECT play_id, lesson_id, pct FROM watch WHERE member_id = 'm-1'").all().map((r: object) => ({ ...r })), [{ play_id: pk, lesson_id: k.id, pct: 40 }]);
});

test("同一門課裡的兩支合併：以前分享的舊號碼，打得開留下的那一支", async () => {
  const w = await world({ env });
  const s = w.as("super");
  videos = [{ id: vid(1), title: "年終大會完整版", on: "2026-01-05" }, { id: vid(2), title: "年終大會完整版", on: "2026-01-09" }];
  await add(w);
  stills.set(vid(1), "x".repeat(1000));
  stills.set(vid(2), `${"x".repeat(1000)}y`);
  await s.post("/imports/dups/scan", {});
  const pair = ((await s.get("/imports/dups")).body as DupView).open[0]!;
  assert.deepEqual([pair.a.course.id, pair.b.course.id], ["c-new", "c-new"]);
  const no = (id: string) => Number(w.one<{ no: number }>("SELECT no FROM share_nos WHERE kind = 'l' AND course_id = 'c-new' AND target_id = ?", id).no);
  const [stay, old] = [no(pair.b.id), no(pair.a.id)];
  await s.post(`/imports/dups/${encodeURIComponent(pair.id)}`, { keep: "b" });
  w.env.DB.raw.exec("UPDATE jobs SET run_at = '2020-01-01T00:00:00.000Z' WHERE kind = 'imports.merge'");
  await w.drain(true);
  assert.deepEqual(w.all("SELECT no, target_id FROM share_nos WHERE no IN (?, ?) AND kind = 'l' AND course_id = 'c-new' ORDER BY no", stay, old).map((r) => r.target_id), [pair.b.id, pair.b.id]);
  // 一般會員先看到舊的、背後換新的：等它換好。
  w.env.MEMORY!.versionsAt = 0;
  await w.as("guest").get("/courses/c-good");
  await w.drain();
  // 同一筆教材有兩個號碼：網址用小的那個，另一個轉過去，都看得到留下的那一支。
  const page = (await w.as("consumer").get("/courses/c-new")).body as { card: { path: string }; lessons: { id: string; no: number }[]; moved: Record<string, string> };
  const now = page.lessons.find((l) => l.id === pair.b.id)!.no;
  assert.equal(now, Math.min(stay, old));
  assert.equal(page.lessons.some((l) => l.id === pair.a.id), false);
  assert.deepEqual(page.moved, { [Math.max(stay, old)]: `${page.card.path}?${now}` });
});

test("小函式：下一次的時間、網頁裡的檔案、中心、標題和畫面是不是同一支", () => {
  const now = Date.parse("2026-12-25T04:00:00Z"); // 星期五
  assert.equal(nextRun(0, null, "a", now), null);
  assert.equal(nextRun(7, 3, "a", now)!.slice(0, 10) >= "2026-12-29", true);
  assert.equal(new Date(Date.parse(nextRun(7, 3, "a", now)!) + 8 * 3600_000).getUTCDay(), 3);
  assert.equal(new Date(Date.parse(nextRun(1, null, "a", now)!) + 8 * 3600_000).toISOString().slice(0, 10), "2026-12-26");
  assert.equal(fileTitle("112年度報告_20260211185509.pdf"), "112年度報告");
  assert.deepEqual(filesIn('<a href="/x/a.pdf">A 報告.pdf</a><a href="http://b.example.com/b.docx" title="B">下載</a><a href="#x">x.pdf</a><a href="/c.html">c</a>', "https://a.example.com/"), [{ name: "A 報告", url: "https://a.example.com/x/a.pdf", what: "pdf" }, { name: "b", url: "https://b.example.com/b.docx", what: "word" }]);
  const units = [{ id: "u1", kind: "center", name: "台北示範 1 中心", parent: null, pos: 1, active: true }, { id: "u2", kind: "center", name: "高雄大港中心", parent: null, pos: 2, active: true }] as const;
  assert.equal(centerIn("銅章會議 高雄大港", [...units])?.id, "u2");
  assert.equal(centerIn("銅章會議", [...units]), null);
  assert.deepEqual([sameTitle("年終大會！完整版上集", "年終大會完整版上集（高畫質）"), sameTitle("對焦", "對焦會"), sameGjTitle("01-餐館服務員小王的故事", "營之有道 01 餐館服務員小王的故事", true), sameGjTitle("故事", "故事", false)], [true, false, true, false]);
  assert.deepEqual([sameStills("100:a,200:b,300:c", "100:x,201:y,299:z", true), sameStills("100:a,200:b,300:c", "100:x,201:y,299:z", false), sameStills(null, null, true)], [true, false, false]);
});

test("影片失效：當天列在「今天」、按略過不再列、又看得到自己消失；一次太多支或沒問到不算", async () => {
  const w = await world({ env: { YOUTUBE_API_KEY: "yt" } });
  const me = w.as("super");
  const lost = async () => (await me.get<TodayPage>("/admin/today")).body.groups.find((g) => g.kind === "lost");
  const used = () => w.all<{ id: string; ref: string }>("SELECT DISTINCT m.id, m.ref FROM media m JOIN lessons l ON l.media_id = m.id WHERE m.type = 'youtube'");
  const list = await used();
  assert.ok(list.length > 1);
  list.forEach((m, i) => (m.ref = vid(i + 1)));
  for (const m of list) w.env.DB.raw.prepare("UPDATE media SET ref = ? WHERE id = ?").run(m.ref, m.id);
  videos = list.map((m) => ({ id: m.ref, title: "片", on: "2026-01-01" }));
  w.env.DB.raw.exec("UPDATE media SET dead_at = NULL, dead_why = ''; UPDATE versions SET n = n + 1");
  await cron(w, "imports.lost");
  assert.equal(await lost(), undefined);
  // 有一支被刪掉
  const [gone] = videos.splice(0, 1);
  await cron(w, "imports.lost");
  const g = (await lost())!;
  assert.equal(g.n, 1);
  assert.match(g.items[0]!.lines!.join(), /找不到這支影片/);
  assert.match(g.items[0]!.link!, /^\/studio\/.+\?lesson=/);
  const again = g.items[0]!.buttons!.find((b) => b.path.endsWith("/again"))!;
  assert.equal((await me.post(again.path)).status, 409);
  const r = await me.post<{ undo: { id: string } }>("/admin/todos/seen", { ids: [g.items[0]!.id] });
  assert.equal(await lost(), undefined);
  await me.post(`/undo/${r.body.undo.id}`);
  assert.equal((await lost())!.n, 1);
  // 看課的人按「通知網站管理員」：馬上問影片網站，超級管理員收到一則；再按一次還是同一則
  const lesson = w.one<{ id: string }>("SELECT l.id FROM lessons l JOIN media m ON m.id = l.media_id WHERE m.ref = ?", gone!.id).id;
  for (const who of ["guest", "partner"]) assert.equal((await w.as(who).post(`/lessons/${lesson}/broken`)).status, 200, who);
  const told = w.all<any>("SELECT member_id, title, body, link, n FROM notices WHERE type = 'video_down'");
  assert.deepEqual(told.map((x) => [x.member_id, x.n]), [["super", 2]]);
  assert.match(told[0].title, /^影片播不出來：/);
  assert.match(told[0].body, /找不到這支影片/);
  assert.match(told[0].link, /^\/studio\/.+\?lesson=/);
  assert.equal((await w.as("guest").post("/lessons/nope/broken")).status, 404);
  // 沒問到（對方壞了）不會改；又看得到就消失
  down = 500;
  await cron(w, "imports.lost");
  assert.equal((await lost())!.n, 1);
  assert.equal((await me.post(again.path)).status, 502);
  down = 0;
  videos.push(gone!);
  assert.equal((await me.post(again.path)).status, 200);
  assert.equal(await lost(), undefined);
  assert.equal((await w.as("partner").post("/admin/todos/seen", { ids: ["lost:x@1"] })).status, 403);
  assert.equal((await me.post("/admin/todos/seen", { ids: ["order:1"] })).status, 400, "不是這一種的不能略過");
});
