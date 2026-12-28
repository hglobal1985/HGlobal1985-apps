/** 逐字稿：一分鐘一段地轉、額度用完隔天接著做、同一段聲音只轉一次、字幕、改錯字與審核、詞庫、搜尋、校稿、雲端檔案。 */
import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import type { Speech, SpeechFixRow, SpeechFixed, SpeechLine, TodayPage } from "../src/shared.ts";
import { aiDay } from "../src/shared.ts";
import { runWatches } from "../src/domains/notices/owner.ts";
import { batchRest, batchShare, dropForFiles, runSpeech } from "../src/domains/speech/work.ts";
import { net } from "../src/kernel/net.ts";
import { mp3, speechWorld } from "./speech-world.ts";

const real = net.fetch;
afterEach(() => void (net.fetch = real));
type W = Awaited<ReturnType<typeof speechWorld>>;
const text = (s: Speech): string => s.lines.map((x) => x[2]).join("");
const speech = async (w: W, who: string, id: string, kind = "lesson"): Promise<Speech> => (await w.as(who).get<Speech>(`/speech/${kind}/${id}`)).body;
const start = (w: W, id: string, body: object = {}) => w.as("super").post<Speech>(`/speech/lesson/${id}/start`, body);

/** 讓他看得到逐字稿、幫忙改稿（後台「逐字稿設定」）。 */
const reader = async (w: W, who: string): Promise<void> => assert.equal((await w.as("super").put(`/admin/speech-readers/${who}`)).status, 200);

test("逐字稿只有超級管理員、他指定的人看得到；雲端檔案的主人看得到自己的；拿掉以後馬上看不到", async () => {
  const w = await speechWorld();
  await w.sound("l-new1", 60);
  await start(w, "l-new1");
  const f = await w.add("partner2", "分享.mp3", { level: "public" }, mp3(60));
  await w.as("partner2").post(`/speech/file/${f.id}/start`);
  await w.settle();
  const lesson = async (who: string) => [(await w.as(who).get("/speech/lesson/l-new1")).status, (await w.as(who).get("/speech/lesson/l-new1/text.txt")).status];
  const words = async (who: string) => [(await speech(w, who, f.id, "file")).lines.length > 0, (await w.as(who).get(`/locker/files/${f.id}`)).body.words, (await w.as(who).get("/speech/may")).body.on];
  assert.deepEqual(await lesson("guest"), [401, 401]);
  for (const who of ["partner", "partner2", "president", "secretary"]) assert.deepEqual(await lesson(who), [403, 403], who);
  assert.deepEqual(await lesson("super"), [200, 200]);
  assert.deepEqual([await words("super"), await words("partner2"), await words("partner"), await words("guest")], [[true, true, true], [true, true, false], [false, false, false], [false, false, false]]);
  assert.equal((await w.as("partner").put("/admin/speech-readers/partner")).status, 403, "不能自己加自己");
  await reader(w, "partner");
  assert.deepEqual([await lesson("partner"), await words("partner")], [[200, 200], [true, true, true]]);
  assert.deepEqual((await w.as("super").get("/admin/speech-readers")).body.items.map((x: { id: string }) => x.id), ["partner"]);
  const { undo } = (await w.as("super").del("/admin/speech-readers/partner")).body;
  assert.deepEqual(await lesson("partner"), [403, 403]);
  assert.ok(undo);
});
test("有逐字稿就有字幕，看不到逐字稿的人也有：雲端檔案、短影音（只給那一段，密碼要對）；沒逐字稿、主人關起來的沒有", async () => {
  const w = await speechWorld({ env: { MEDIA_URL_SECRET: "test-key" } });
  await w.sound("l-new1", 180);
  await start(w, "l-new1");
  const add = async (level: string) => (await w.add("partner2", `${level}.mp3`, { level }, mp3(60))).id as string;
  const f = await add("public");
  const file = async (who: string, id = f) => [(await w.as(who).get(`/locker/files/${id}`)).body.captions, ((await w.as(who).get(`/locker/files/${id}/captions`)).body.cues ?? []).length > 0];
  assert.deepEqual(await file("guest"), [false, false], "還沒有逐字稿");
  await w.as("partner2").post(`/speech/file/${f}/start`);
  await w.settle();
  assert.deepEqual([await file("guest"), await file("partner2")], [[true, true], [true, true]]);
  await w.as("partner2").put(`/speech/file/${f}`, { on: false });
  assert.deepEqual([await file("guest"), await file("partner2")], [[false, false], [true, true]], "主人關起來的只有他自己看得到");
  w.env.DB.raw.exec(`UPDATE locker_files SET level = 'private' WHERE id = '${f}'`);
  assert.equal((await w.as("partner").get(`/locker/files/${f}/captions`)).status, 403, "檔案打不開的，字幕也拿不到");

  const { items } = (await w.as("guest").get(`/reels/feed?open=${encodeURIComponent("/?reel=l-new1")}`)).body;
  const r = items.find((x: { lessonId?: string }) => x.lessonId === "l-new1");
  assert.match(r.captions, /^\/api\/v3\/reels\/captions\/l-new1\?at=\d+-\w{3}$/);
  assert.ok(items.filter((x: { lessonId?: string }) => x.lessonId && x.lessonId !== "l-new1").every((x: { captions: null }) => x.captions === null));
  const at = async (q: string) => w.as("guest").get(`/reels/captions/l-new1?at=${q}`);
  const cues = (await at(r.at)).body.cues as [number, number, string][];
  const all = (await w.as("super").get<Speech>("/speech/lesson/l-new1")).body.lines;
  assert.equal(cues.length, all.filter(([s, e]) => e > r.start && s < r.end).length);
  assert.ok(cues.every(([s, e]) => s >= 0 && e > 0 && s < r.end - r.start), "秒數從這一段的開頭算");
  assert.equal((await at(`${r.start + 1}-abc`)).status, 404, "不能自己改秒數把整份拿走");
});
test("總部按開始：一分鐘一段存好，幫忙改稿的人讀得到，播放器馬上有字幕，額度也記著", async () => {
  const w = await speechWorld();
  await reader(w, "partner");
  const src = await w.sound("l-new1", 150);
  assert.equal((await speech(w, "partner", "l-new1")).state, "none");
  assert.equal((await w.as("partner").post("/speech/lesson/l-new1/start")).status, 403, "只有總部能開始");
  assert.equal((await start(w, "l-new1")).body.state, "queued");
  await w.settle();

  const s = await speech(w, "partner", "l-new1");
  assert.deepEqual([s.state, s.ready, s.total, w.heard.length], ["done", 3, 3, 3]);
  assert.deepEqual(s.lines.map((x) => [x[0], x[3]]), [[1, 0], [6, 0], [61, 1], [66, 1], [121, 2], [126, 2]], "秒數是影片原始的秒數");
  assert.match(w.heard[0].initial_prompt, /台灣繁體中文/);
  assert.equal(w.one("SELECT state, audio_key, told FROM transcripts WHERE src = ?", src).told, 1);
  assert.ok(await w.env.MEDIA.head(`yt-audio/${src.slice(3)}.mp3`), "YouTube 的聲音檔永遠留著");
  assert.equal(w.one("SELECT n FROM ai_job_days WHERE job = 'transcribe'").n, 3);

  const info = await w.as("partner").get("/lessons/l-new1/play");
  assert.equal(info.body.captions, true, JSON.stringify(info.body).slice(0, 200));
  const cues = (await w.as("partner").get<{ cues: { s: number; t: string }[] }>("/lessons/l-new1/captions")).body.cues;
  assert.deepEqual(cues[1], { s: 6, e: 10, t: "團隊合作才走得遠" }, "字幕句尾不放句號");
});

test("影片切成一段的教材：只轉用得到的那幾分鐘，也只看得到那一段", async () => {
  const w = await speechWorld();
  await w.sound("l-n2", 300);
  w.env.DB.raw.exec("UPDATE lessons SET start_sec = 60, end_sec = 170 WHERE id = 'l-n2'");
  await w.renew();
  await start(w, "l-n2");
  await w.settle();
  const s = await speech(w, "super", "l-n2");
  assert.equal(w.heard.length, 2);
  assert.deepEqual([s.state, s.total, s.lines[0]![0]], ["done", 2, 61]);
});

test("今天的額度用完：停在那裡不算失敗，額度恢復從下一段接著做，不會重轉", async () => {
  const w = await speechWorld();
  await reader(w, "partner");
  const src = await w.sound("l-new1", 240);
  await start(w, "l-new1");
  w.jobs.sent.length = 0;
  // 白天先用到的和整天一樣多：這一項測試不管現在幾點都一樣。
  w.env.DB.raw.exec(`INSERT INTO settings (key, value_json, ver, updated_at) VALUES ('speech', '{"dayShare":90}', 1, '')`);
  await w.renew();
  const day = new Date().toISOString().slice(0, 10);
  // 只剩大約兩段的額度。
  w.env.DB.raw.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${day}', ${8100 - 100})`);
  const out = await runSpeech(w.job(), { lane: "batch" });
  const wait = (out as { again?: number } | undefined)?.again ?? 0;
  assert.ok(wait > 0 && wait <= 86_400 + 120, JSON.stringify(out));
  assert.equal(w.heard.length, 2);
  assert.deepEqual(w.one("SELECT state, tries FROM transcripts WHERE src = ?", src), { state: "queued", tries: 0 });
  const s = await speech(w, "partner", "l-new1");
  assert.deepEqual([s.state, s.ready, s.total], ["queued", 2, 4]);
  assert.match(s.note, /明天|額度/);

  w.env.DB.raw.exec("UPDATE ai_usage SET neurons = 0");
  await runSpeech(w.job(), { lane: "batch" });
  assert.equal(w.heard.length, 4);
  assert.equal((await speech(w, "partner", "l-new1")).state, "done");
});

test("白天平常全部拿來轉；後台設成白天先留一半的，晚上 10 點以後再把剩下的用完；早上 8 點重新算", async () => {
  const plain = await (await speechWorld()).job().settings("speech");
  assert.equal(batchShare(plain, Date.parse("2026-12-26T09:00:00+08:00")), 90, "問 AI 用 Claude，不用替它留");
  const set = { ...plain, dayShare: 50 };
  const at = (time: string): number => batchShare(set, Date.parse(`2026-12-26T${time}:00+08:00`));
  assert.deepEqual([at("08:00"), at("21:59"), at("22:00"), at("07:59")], [50, 50, 90, 90]);
  assert.equal(batchShare({ ...set, dayShare: 100 }, Date.parse("2026-12-26T09:00:00+08:00")), 90, "白天不會比整天多");
  assert.match(batchRest(set, Date.parse("2026-12-26T09:00:00+08:00")), /晚上 10 點/);
  assert.match(batchRest(set, Date.parse("2026-12-26T23:00:00+08:00")), /明天/);
});

test("一模一樣的聲音全站只轉一次：另一支影片直接拿原本的文字", async () => {
  const w = await speechWorld();
  await w.sound("l-new1", 120, 7);
  await w.sound("l-new2", 120, 7);
  await start(w, "l-new1");
  await w.settle();
  await start(w, "l-new2");
  await w.settle();
  assert.equal(w.heard.length, 2);
  assert.equal(text(await speech(w, "super", "l-new2")), text(await speech(w, "super", "l-new1")));
  // 從頭重做：真的重新轉一次。
  await start(w, "l-new2", { again: true });
  await w.settle();
  assert.equal(w.heard.length, 4);
});

test("聽寫一直失敗：試滿就標成沒做成並寫原因；按重試會重新開始", async () => {
  let bad = true;
  const w = await speechWorld({ hears: () => { if (bad) throw new Error("AI 壞掉了"); return [[1, 3, "好了。"]]; } });
  const src = await w.sound("l-new1", 60);
  await start(w, "l-new1");
  for (let i = 0; i < 8; i++) {
    w.env.DB.raw.exec("UPDATE transcripts SET wake_at = ''");
    await runSpeech(w.job(), { lane: "batch" });
  }
  const r = w.one("SELECT state, note FROM transcripts WHERE src = ?", src);
  assert.equal(r.state, "failed", JSON.stringify(r));
  assert.match(r.note, /AI 壞掉了/);
  assert.ok(w.heard.length <= 6, `不會一直空打：${w.heard.length}`);
  bad = false;
  // 「今天」的提醒上面有「全部再試一次」：按了就重新排隊，那一張先收起來
  await runWatches(w.job(), { force: true, only: ["speech"] });
  const alert = async () => (await w.as("super").get<TodayPage>("/admin/today")).body.alerts.find((x) => x.kind === "speech");
  assert.equal((await alert())!.fix, "全部再試一次");
  assert.equal((await w.as("super").post("/admin/watches/speech/fix")).status, 200);
  assert.equal(await alert(), undefined);
  assert.equal((await w.as("super").post("/admin/watches/email/fix")).status, 404, "沒有一鍵處理的不行");
  await w.settle();
  assert.equal((await speech(w, "super", "l-new1")).state, "done");
});

const ready = async (w: W, id = "l-new1"): Promise<Speech> => {
  await w.sound(id, 120);
  await start(w, id);
  await w.settle();
  return speech(w, "super", id);
};
const fixOf = (l: SpeechLine, after: string) => ({ part: l[3], from: l[0], to: l[1], before: l[2], after });

test("改錯字：總部改了馬上生效、時間不動，可以復原；找到的專有名詞自動放進詞庫", async () => {
  const w = await speechWorld({ words: () => '[{"wrong":"包子份","right":"孢子粉","kind":"product"}]' });
  await reader(w, "partner");
  const s = await ready(w);
  const first = s.lines[0]!;
  const r = await w.as("super").put<SpeechFixed>("/speech/lesson/l-new1/text", fixOf(first, "這是第1段孢子粉的故事。"));
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.equal(r.body.how, "saved");
  assert.deepEqual(r.body.lines[0], [1, 4, "這是第1段孢子粉的故事。", 0]);
  assert.deepEqual(r.body.lines[1], s.lines[1], "沒改的那一句時間、文字都不動");
  assert.equal(JSON.parse(w.one("SELECT raw_json FROM transcript_parts WHERE part = 0").raw_json)[0][2], "這是第1段包子份的故事。", "剛聽寫出來的留著");

  await w.settle();
  // 詞庫學到以後，別的段落也跟著換；存著的原文不動。
  const after = await speech(w, "partner", "l-new1");
  assert.equal(after.lines[2]![2], "這是第2段孢子粉的故事。");
  assert.match(w.one("SELECT lines_json FROM transcript_parts WHERE part = 1").lines_json, /包子份/);
  const g = await w.as("super").get<{ items: { term: string; wrongs: string[] }[] }>("/admin/glossary");
  assert.deepEqual(g.body.items.map((x) => [x.term, x.wrongs]), [["孢子粉", ["包子份"]]]);

  // 拿著舊的畫面來改：不蓋掉別人剛改的。
  assert.equal((await w.as("super").put("/speech/lesson/l-new1/text", fixOf(first, "亂蓋"))).status, 409);
  assert.equal((await w.as("super").post(`/undo/${r.body.undo!.id}`)).status, 200);
  assert.match(w.one("SELECT lines_json FROM transcript_parts WHERE part = 0").lines_json, /包子份/);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM glossary").n, 0, "那一次自動加的詞也拿出來");
});

test("會員幫忙改：送出去等審核；採用後馬上換掉、進詞庫、通知他；不採用就不動", async () => {
  const w = await speechWorld({ words: () => '[{"wrong":"包子份","right":"孢子粉","kind":"product"}]' });
  await reader(w, "partner");
  const s = await ready(w);
  assert.deepEqual([s.can.edit, (await speech(w, "partner", "l-new1")).can], [true, { edit: false, suggest: true, run: false, why: "" }]);
  assert.equal((await w.as("guest").put("/speech/lesson/l-new1/text", fixOf(s.lines[0]!, "x"))).status, 401);
  for (const [i, t] of [[0, "這是第1段孢子粉的故事。"], [1, "亂改的"]] as const) {
    const r = await w.as("partner").put<SpeechFixed>("/speech/lesson/l-new1/text", fixOf(s.lines[i]!, t));
    assert.equal(r.body.how, "sent");
  }
  await w.settle();
  assert.equal((await speech(w, "partner", "l-new1")).lines[0]![2], s.lines[0]![2], "還沒審過，大家看到的不變");
  assert.equal((await w.as("partner").get("/admin/fixes")).status, 403);

  const list = (await w.as("super").get<{ items: SpeechFixRow[]; waiting: number }>("/admin/fixes")).body;
  assert.equal(list.waiting, 2);
  const [good, bad] = [list.items.find((x) => x.sec === 1)!, list.items.find((x) => x.sec === 6)!];
  assert.deepEqual([good.kind, good.terms.length, good.path.startsWith("/")], ["member", 1, true]);
  const today = await w.as("super").get("/admin/today");
  assert.match(JSON.stringify(today.body), /speechfix/);

  const ok = () => w.as("super").post(`/admin/fixes/${good.id}`, { ok: true });
  const first = await ok();
  assert.equal(first.status, 200, JSON.stringify(first.body));
  // 按錯了：復原以後回到「等審核」，詞庫也收回來。
  assert.equal((await w.as("super").post(`/undo/${first.body.undo.id}`)).status, 200);
  assert.deepEqual([w.one("SELECT COUNT(*) AS n FROM glossary").n, w.one("SELECT state FROM transcript_fixes WHERE id = ?", good.id).state], [0, "wait"]);
  assert.equal((await ok()).status, 200);
  const no = () => w.as("super").post(`/admin/fixes/${bad.id}`, { ok: false });
  const refused = await no();
  assert.equal((await w.as("super").post(`/undo/${refused.body.undo.id}`)).status, 200, "不採用也可以復原");
  assert.equal(w.one("SELECT state FROM transcript_fixes WHERE id = ?", bad.id).state, "wait");
  assert.equal((await no()).status, 200);
  assert.equal((await w.as("super").post(`/admin/fixes/${bad.id}`, { ok: true })).status, 409, "處理過的不能再按");
  await w.settle();
  const now = await speech(w, "partner", "l-new1");
  assert.equal(now.lines[0]![2], "這是第1段孢子粉的故事。");
  assert.equal(now.lines[1]![2], s.lines[1]![2]);
  assert.equal(now.lines[2]![2], "這是第2段孢子粉的故事。", "同樣的錯字全站一起換");
  assert.match(JSON.stringify(w.all("SELECT type, title FROM notices WHERE member_id = 'partner'")), /speech_fix/);
});

test("影片裡講過這句話：找得到哪一筆、第幾秒；改過的字馬上換；看不到的人找不到", async () => {
  const w = await speechWorld();
  const s = await ready(w);
  const find = async (who: string, q: string) => (await w.as(who).get(`/search/deep?q=${encodeURIComponent(q)}`)).body;
  const hit = JSON.stringify(await find("partner", "團隊合作"));
  assert.match(hit, /l-new1/);
  assert.match(hit, /團隊合作才走得遠/);
  assert.doesNotMatch(JSON.stringify(await find("partner", "合作團隊")), /走得遠/, "字都有、但不是這樣講的不算");

  // 課程頁裡找：只找這一門課、只給他打得開的。
  const here = async (who: string, id: string, q: string) => (await w.as(who).get<{ lines: { lesson: string; sec: number; text: string }[] }>(`/courses/${id}/said?q=${encodeURIComponent(q)}`)).body.lines;
  const lines = await here("partner", "c-new", "團隊合作");
  assert.deepEqual([lines.length > 1, new Set(lines.map((x) => x.lesson)).size, lines[0]!.sec, /團隊合作才走得遠/.test(lines[0]!.text)], [true, 1, 6, true]);
  assert.deepEqual(await here("partner", "c-night", "團隊合作"), []);

  // 詞庫加了正確寫法：用對的字也找得到以前聽錯的那一句，索引不用重做。
  await w.as("super").post("/admin/glossary", { term: "孢子粉", kind: "product", wrongs: "包子份" });
  await w.renew();
  assert.match(JSON.stringify(await find("partner", "孢子粉的故事")), /l-new1/);
  await w.as("super").put("/speech/lesson/l-new1/text", fixOf(s.lines[1]!, "夥伴一起走才走得久。"));
  await w.settle();
  assert.match(JSON.stringify(await find("partner", "走得久")), /夥伴一起走/);

  w.env.DB.raw.exec("UPDATE courses SET scope = 'partner' WHERE id = 'c-new'");
  await w.renew();
  assert.doesNotMatch(JSON.stringify(await find("guest", "團隊合作")), /走得遠/);
});

test("Claude 校稿：只換有改的句子、時間不動、原始聽稿留著；人改過的不碰；花費記著，到上限就停", async () => {
  const w = await speechWorld({ claude: (p) => (p.includes("<lines>") ? p.split("\n").flatMap((l) => { const m = /^(\d+)\|(.*)包子份(.*)$/.exec(l); return m ? [`${m[1]}|${m[2]}孢子粉${m[3]}`] : []; }).join("\n") || "無" : "[]") });
  await reader(w, "partner");
  await w.sound("l-new1", 120);
  await start(w, "l-new1");
  await w.settle();
  const s = await speech(w, "partner", "l-new1");
  assert.deepEqual(s.lines[0], [1, 4, "這是第1段孢子粉的故事。", 0]);
  assert.match(w.asked[0]!, /<topic>\n新人第一課\n認識寰宇/);
  const r = w.one("SELECT polish_micro, told FROM transcripts");
  assert.equal(r.told, 1);
  assert.ok(r.polish_micro > 0);
  assert.equal(w.one("SELECT polish_micro AS n FROM ai_spend").n, r.polish_micro);
  assert.match(w.one("SELECT raw_json FROM transcript_parts WHERE part = 0").raw_json, /包子份/);

  const one = async () => (await w.as("super").get(`/admin/speech/one?src=${encodeURIComponent(s.src)}`)).body;
  const d = await one();
  assert.deepEqual([d.polish.done, d.changes.length, d.changes[0].by], [2, 2, "ai"]);
  // 切回原始聽稿給大家看，也可以再切回來。
  await w.as("super").put(`/admin/speech/one/view?src=${encodeURIComponent(s.src)}`, { raw: true });
  assert.match(text(await speech(w, "partner", "l-new1")), /包子份/);
  await w.as("super").put(`/admin/speech/one/view?src=${encodeURIComponent(s.src)}`, { raw: false });

  // 到上限：不再叫 Claude，但關鍵字、搜尋照做。
  w.env.DB.raw.exec("UPDATE ai_spend SET polish_micro = 60000000");
  const n = w.asked.length;
  await w.sound("l-new2", 60, 3);
  await start(w, "l-new2");
  await w.settle();
  assert.equal(w.asked.length, n);
  assert.equal(w.one("SELECT told FROM transcripts WHERE src <> ?", s.src).told, 1);
});

test("雲端檔案：主人開始轉用他今天的分鐘；轉好自動寫重點；別人看不到文字、看得到重點", async () => {
  const w = await speechWorld({ words: (i) => (JSON.stringify(i).includes("transcript") ? "這段錄音講團隊合作的重要，建議新人先跟著夥伴一起走。" : "[]") });
  const f = await w.add("partner", "分享.mp3", { level: "public" }, mp3(130));
  assert.equal((await w.as("partner2").post(`/speech/file/${f.id}/start`)).status, 403);
  const s0 = await speech(w, "partner", f.id, "file");
  assert.deepEqual([s0.state, s0.can.run, s0.minutes!.left > 0], ["none", true, true]);
  assert.equal((await w.as("partner").post<Speech>(`/speech/file/${f.id}/start`)).body.state, "queued");
  await w.settle();
  const s = await speech(w, "partner", f.id, "file");
  assert.deepEqual([s.state, s.ready, s.total], ["done", 3, 3]);
  assert.equal(Math.round((s0.minutes!.left - s.minutes!.left) * 10) / 10, 2.2, "用掉他自己的分鐘，最後一段照實際長度算");
  assert.match(s.summary, /團隊合作/);

  const shut = await speech(w, "partner2", f.id, "file");
  assert.deepEqual([shut.lines.length, shut.summary !== ""], [0, true]);
  assert.equal((await speech(w, "partner", f.id, "file")).lines.length, 6, "主人自己還是看得到");
  assert.equal((await w.as("partner").put(`/speech/file/${f.id}/summary`, { text: " " })).status, 400);
  assert.equal((await w.as("partner").put<Speech>(`/speech/file/${f.id}/summary`, { text: "我自己寫的重點" })).body.summary, "我自己寫的重點");
});

test("雲端檔案：今天的分鐘用完就停，明天接著轉；主人改錯字馬上生效，詞只進他自己的詞庫", async () => {
  const w = await speechWorld({ words: () => '[{"wrong":"包子份","right":"孢子粉","kind":"product"}]' });
  const f = await w.add("partner", "長的.mp3", { level: "public" }, mp3(180, 5));
  const left = (await speech(w, "partner", f.id, "file")).minutes!.left;
  const day = aiDay(Date.now(), 6); // 次數早上六點恢復
  w.env.DB.raw.prepare("INSERT INTO ai_uses (day, member_id, kind, n) VALUES (?, 'partner', 'transcribe', ?)").run(day, left - 1);
  await w.as("partner").post(`/speech/file/${f.id}/start`);
  w.jobs.sent.length = 0;
  await runSpeech(w.job(), { lane: "file" });
  const s = await speech(w, "partner", f.id, "file");
  assert.equal(s.state, "wait");
  assert.match(s.note, /明天自動接著轉/);
  assert.ok(s.ready >= 1 && s.ready < 3, String(s.ready));

  const r = await w.as("partner").put<SpeechFixed>(`/speech/file/${f.id}/text`, fixOf(s.lines[0]!, "這是第1段孢子粉的故事。"));
  assert.equal(r.body.how, "saved", JSON.stringify(r.body));
  await w.settle();
  assert.deepEqual((await w.as("partner").get<{ items: { term: string }[] }>("/me/glossary")).body.items.map((x) => x.term), ["孢子粉"]);
  assert.equal((await w.as("super").get<{ items: unknown[] }>("/admin/glossary")).body.items.length, 0, "不會變成全站的");
});

test("雲端檔案：講過的話在檔案搜尋找得到；關掉以後只有主人找得到；檔案永久刪除，逐字稿一起刪", async () => {
  const w = await speechWorld();
  const f = await w.add("partner", "錄音.mp3", { level: "public" }, mp3(61, 9));
  await w.as("partner").post(`/speech/file/${f.id}/start`);
  await w.settle();
  const find = async (who: string, q: string) => (await w.as(who).get(`/locker/search?scope=all&q=${encodeURIComponent(q)}`)).body.files.map((x: { id: string; snippet?: string }) => [x.id, x.snippet]);
  assert.deepEqual(await find("partner2", "團隊合作"), [[f.id, "團隊合作才走得遠。"]]);
  assert.deepEqual(await find("partner2", "團隊合作 錄音"), [[f.id, "團隊合作才走得遠。"]], "檔名和講過的話可以一起找");
  assert.deepEqual(await find("partner2", "合作團隊"), []);
  await w.as("partner").put(`/speech/file/${f.id}`, { on: false });
  assert.deepEqual([(await find("partner2", "團隊合作")).length, (await find("partner", "團隊合作")).length], [0, 1]);

  const { src } = await speech(w, "partner", f.id, "file");
  await dropForFiles(w.job(), [f.id]);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM transcripts WHERE src = ?", src).n, 0);
  assert.equal(w.one("SELECT COUNT(*) AS n FROM transcript_parts").n, 0);
});

test("後台：看得到做到哪裡、花了多少；整個系列一次開始、先停下來、刪掉；要付費的先報價", async () => {
  const w = await speechWorld();
  for (const [i, id] of ["l-new1", "l-new2"].entries()) await w.sound(id, 120, i);
  const get = async (path: string) => (await w.as("super").get(path)).body;
  assert.equal((await w.as("partner").get("/admin/speech")).status, 403);
  const b0 = await get("/admin/speech");
  assert.equal(b0.running.length, 0, JSON.stringify(b0).slice(0, 300));

  const groups = await get("/admin/speech/groups?by=series");
  const g = groups.items.find((x: { id: string }) => x.id === "s-new");
  assert.ok(g && g.n - g.done >= 2, JSON.stringify(groups).slice(0, 400));
  const r = await w.as("super").post("/admin/speech/start", { by: "series", id: "s-new" });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  assert.deepEqual(w.one("SELECT action, by_id FROM audit WHERE kind = 'speech'"), { action: "speech.start", by_id: "super" });
  const list = await get("/admin/speech/list?state=busy");
  assert.ok(list.items.length >= 2, JSON.stringify(list).slice(0, 300));
  const src = w.one("SELECT media_id FROM lessons WHERE id = 'l-new1'").media_id;
  assert.equal((await w.as("super").post("/admin/speech/stop", { src: [src] })).status, 200);
  assert.equal(w.one("SELECT state FROM transcripts WHERE src = ?", src).state, "stopped");
  await w.settle();
  assert.equal((await speech(w, "super", "l-new2")).state, "done");
  assert.equal((await speech(w, "super", "l-new1")).state, "stopped");

  const no = await w.as("super").post("/admin/speech/quote", { src: [src] });
  assert.deepEqual([no.status, no.body.error.code], [409, "spend_off"], "免費額度以外的 AI 預設關著");
  assert.match((await get("/admin/speech")).paid.why, /雲端花費/);
  await w.as("super").put("/admin/settings/spend", { change: { ai: true } });
  const q = await w.as("super").post("/admin/speech/quote", { src: [src] });
  assert.equal(q.status, 200, JSON.stringify(q.body));
  const other = w.one("SELECT media_id FROM lessons WHERE id = 'l-new2'").media_id;
  assert.equal((await w.as("super").del(`/admin/speech/one?src=${encodeURIComponent(other)}`)).status, 200);
  assert.equal((await speech(w, "super", "l-new2")).state, "none");
});
