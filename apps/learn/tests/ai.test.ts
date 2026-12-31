/** AI：唯一出口、先扣再叫、讀不到就停、付費同意、Claude 用完自動換、會員一天幾次。全部用假的 AI，不會真的呼叫。 */
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { afterEach, test } from "node:test";
import { fileURLToPath } from "node:url";
import { ask, jsonIn } from "../src/domains/ai/ask.ts";
import { callClaude, probeClaude } from "../src/domains/ai/claude.ts";
import { AiFailed, AiStopped, hasRoom, runAi, today } from "../src/domains/ai/gate.ts";
import { readImages } from "../src/domains/ai/pictures.ts";
import { cleanText, dayIn, readPhotoReply } from "../src/domains/ai/reading.ts";
import { takeUse } from "../src/domains/ai/uses.ts";
import { Job } from "../src/kernel/jobs.ts";
import { net } from "../src/kernel/net.ts";
import { world } from "./world.ts";

const real = net.fetch;
afterEach(() => void (net.fetch = real));
const ROOT = fileURLToPath(new URL("../../../", import.meta.url));

type Call = { model: string; input: any };
/** 假的 Cloudflare AI：answer 可以回答案或丟錯誤。 */
async function aiWorld(answer: (c: Call) => unknown = () => ({ response: "好", usage: { prompt_tokens: 1000, completion_tokens: 100 } }), env: Record<string, unknown> = {}) {
  const calls: Call[] = [];
  const w = await world({ env: { AI: { run: async (model: string, input: unknown) => (calls.push({ model, input }), answer({ model, input })) }, ...env } as never });
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  return { ...w, calls, job, used: () => w.all("SELECT neurons, paid FROM ai_usage")[0] ?? { neurons: 0, paid: 0 } };
}
const set = async (w: Awaited<ReturnType<typeof aiWorld>>, change: object, agree?: object) => {
  const r = await w.as("super").put("/admin/ai", { change, agree });
  assert.equal(r.status, 200, JSON.stringify(r.body));
};
const words = { job: "words", input: {}, work: { input: 10_000, output: 1000 } } as const;

test("全部程式只有一個地方可以叫 Cloudflare AI、一個地方可以叫 Claude", () => {
  const files = execFileSync("git", ["ls-files", "-co", "--exclude-standard", "apps/learn/src", "apps/id/src", "packages/shared/src", "packages/member-kit/src", "apps/app/src"], { cwd: ROOT, encoding: "utf8" }).split("\n").filter((f) => /\.tsx?$/.test(f));
  assert.ok(files.length > 100);
  const has = (re: RegExp) => files.filter((f) => re.test(readFileSync(ROOT + f, "utf8").replace(/\/\*[\s\S]*?\*\/|\/\/.*$/gm, "")));
  assert.deepEqual(has(/\bAI\b\s*[?!]?\s*\.\s*run\b|\benv\.AI\b/), ["apps/learn/src/domains/ai/gate.ts"], "要用 AI 請走 domains/ai/gate.ts 的 runAi");
  assert.deepEqual(has(/@anthropic-ai\/sdk|api\.anthropic\.com|x-api-key/), ["apps/learn/src/domains/ai/claude.ts"], "要用 Claude 請走 domains/ai/claude.ts 的 callClaude");
});

test("先扣再叫：照最多的扣，做完改成實際用量；是哪一項工作用掉的也記著", async () => {
  const w = await aiWorld();
  await runAi(w.job(), { ...words });
  // 1,000 進、100 出：26.668 + 20.48 → 48 點
  assert.equal(w.used().neurons, 48);
  assert.deepEqual(w.one("SELECT job, n, neurons FROM ai_job_days"), { job: "words", n: 1, neurons: 48 });
  assert.equal(w.calls[0]!.model, "@cf/meta/llama-3.3-70b-instruct-fp8-fast");
});

test("額度不夠就不叫、也不算失敗；八成和用完各記一次；讀不到額度一律停", async () => {
  const w = await aiWorld();
  await set(w, { daily: 1000 });
  w.env.DB.raw.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${new Date().toISOString().slice(0, 10)}', 790)`);
  await runAi(w.job(), { ...words, work: { input: 1000, output: 100 } });
  assert.ok(w.one("SELECT warn_at FROM ai_usage").warn_at, "用到八成記下來");
  await assert.rejects(runAi(w.job(), { ...words }), (e: AiStopped) => e instanceof AiStopped && e.reason === "quota");
  assert.equal(w.calls.length, 1);
  assert.ok(w.one("SELECT full_at FROM ai_usage").full_at);
  assert.equal(await hasRoom(w.job(), 80), false);
  w.env.DB.raw.exec("DROP TABLE ai_usage");
  await assert.rejects(runAi(w.job(), { ...words }), (e: AiStopped) => e instanceof AiStopped && e.reason === "unreadable");
  assert.deepEqual([(await today(w.job())).full, (await today(w.job())).readable, w.calls.length], [true, false, 1]);
});

test("背景工作只是用到自己那幾成，不算今天的額度用掉八成、用完（不然每天都會通知一次）", async () => {
  const w = await aiWorld();
  await set(w, { daily: 1000 });
  w.env.DB.raw.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${new Date().toISOString().slice(0, 10)}', 500)`);
  const marks = () => w.one("SELECT warn_at, full_at FROM ai_usage");
  assert.equal(await hasRoom(w.job(), 50), false, "白天只能用一半");
  await assert.rejects(runAi(w.job(), { ...words, share: 50 }), AiStopped);
  assert.deepEqual(marks(), { warn_at: "", full_at: "" });
  w.env.DB.raw.exec("UPDATE ai_usage SET neurons = 790");
  await runAi(w.job(), { ...words, work: { input: 1000, output: 100 }, share: 90 });
  await runAi(w.job(), { ...words, work: { input: 1000, output: 100 } });
  assert.deepEqual(marks(), { warn_at: "", full_at: "" }, "整批照計劃用過八成");
  w.env.DB.raw.exec("UPDATE ai_usage SET neurons = 980");
  assert.equal(await hasRoom(w.job()), false);
  assert.ok(marks().full_at, "真的用完才記");
});

test("很多件同時來也不會一起衝過上限", async () => {
  const w = await aiWorld(() => ({ response: "好" }));
  await set(w, { daily: 1000 });
  const all = await Promise.allSettled(Array.from({ length: 20 }, () => runAi(w.job(), { ...words, work: { input: 10_000 } }))); // 每件 267 點
  assert.equal(all.filter((x) => x.status === "fulfilled").length, 3);
  assert.ok(w.used().neurons <= 1000);
});

test("沒有執行的退回來、逾時的不退；同一件最多再試三次；Cloudflare 說用完就整天停", async () => {
  let say = "5007: no such model";
  const w = await aiWorld(() => {
    throw new Error(say);
  });
  const item = { ...words, item: "tr:demo:1" };
  await assert.rejects(runAi(w.job(), item), (e: AiFailed) => e instanceof AiFailed && e.tries === 1 && !e.gaveUp);
  assert.equal(w.used().neurons, 0, "確定沒有做的退回來");
  say = "timeout";
  for (let i = 0; i < 3; i++) await assert.rejects(runAi(w.job(), item), AiFailed);
  assert.ok(w.used().neurons > 0, "不確定的不退");
  await assert.rejects(runAi(w.job(), item), (e: AiFailed) => e.gaveUp);
  assert.equal(w.calls.length, 4, "試滿就不再叫");
  say = "3036: you have used up your daily free allocation";
  await assert.rejects(runAi(w.job(), { ...words }), (e: AiStopped) => e instanceof AiStopped && e.reason === "quota");
  assert.equal(w.used().neurons, 10_000);
});

const openAi = async (w: Awaited<ReturnType<typeof aiWorld>>) => void assert.equal((await w.as("super").put("/admin/settings/spend", { change: { ai: true } })).status, 200);
test("免費額度以外的 AI 預設關著：上限調得再高，也停在每天免費的那些；打開才會超過", async () => {
  const w = await aiWorld(() => ({ response: "好" }));
  await set(w, { daily: 20_000 }, { day: 0.11, month: 5 });
  w.env.DB.raw.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${new Date().toISOString().slice(0, 10)}', 9900)`);
  const one = { ...words, work: { input: 10_000 } }; // 267 點
  await assert.rejects(runAi(w.job(), one), AiStopped);
  assert.equal(w.used().neurons, 9900);
  assert.match((await w.as("super").get("/admin/ai")).body.month.off, /關著/);
  await openAi(w);
  await runAi(w.job(), one);
  assert.ok(w.used().neurons > 10_000);
  assert.equal((await w.as("super").get("/admin/ai")).body.month.off, "");
});
test("付費同意：免費用完才會用到，加起來不超過同意的金額，用到就停", async () => {
  const w = await aiWorld(() => ({ response: "好" }));
  const day = new Date().toISOString().slice(0, 10);
  w.env.DB.raw.exec(`INSERT INTO ai_usage (day, neurons) VALUES ('${day}', 9000);
    INSERT INTO ai_grants (id, by_id, status, files, minutes, max_neurons, created_at, approved_at, until_at) VALUES ('g1', 'super', 'active', 1, 10, 600, '', '2026-01-01', '2099-01-01');
    INSERT INTO ai_grant_items (item, grant_id) VALUES ('tr:a', 'g1');`);
  const one = { ...words, work: { input: 10_000 } }; // 267 點
  await assert.rejects(runAi(w.job(), { ...one, paidItem: "tr:a" }), AiStopped, "「免費額度以外的 AI」預設關著：同意過的也不用");
  await openAi(w);
  await assert.rejects(runAi(w.job(), { ...one, paidItem: "tr:別的檔案" }), AiStopped);
  await runAi(w.job(), { ...one, paidItem: "tr:a" });
  await runAi(w.job(), { ...one, paidItem: "tr:a" });
  await assert.rejects(runAi(w.job(), { ...one, paidItem: "tr:a" }), AiStopped);
  assert.deepEqual([w.used(), w.one("SELECT status, used FROM ai_grants")], [{ neurons: 9000, paid: 534 }, { status: "spent", used: 534 }]);
});

const claudeSays = (status: number, body: object) => {
  const sent: any[] = [];
  net.fetch = async (url, init) => {
    assert.match(url, /^https:\/\/api\.anthropic\.com\//);
    sent.push(JSON.parse(String(init?.body)));
    return Response.json(body, { status });
  };
  return sent;
};
const okReply = { id: "m", type: "message", role: "assistant", model: "x", content: [{ type: "text", text: "整理好了" }], stop_reason: "end_turn", usage: { input_tokens: 1000, output_tokens: 200 } };

test("Claude：能交給它的才用它，花多少記下來；額度用完自動換成 Cloudflare，恢復了自動換回來", async () => {
  const w = await aiWorld(undefined, { ANTHROPIC_API_KEY: "test-key" });
  let sent = claudeSays(200, okReply);
  assert.equal(await ask(w.job(), { job: "words", system: "你是助理", prompt: "整理", maxTokens: 500 }), "整理好了");
  assert.deepEqual([sent[0].model, sent[0].max_tokens, sent[0].output_config, w.calls.length], ["claude-sonnet-5-6", 4500, { effort: "low" }, 0]);
  assert.equal(w.one("SELECT micro_usd FROM ai_spend").micro_usd, 4000, "1,000 × 2 ＋ 200 × 10");
  // 會員問 AI：預設最便宜的 Haiku，後台換 Sonnet 或 Cloudflare 馬上照著用。
  const says = { job: "ask" as const, prompt: "會員問的", maxTokens: 100 };
  await ask(w.job(), says);
  assert.deepEqual([sent[1].model, sent[1].fallbacks, w.calls.length], ["claude-haiku-5-5", undefined, 0]);
  assert.equal(w.one("SELECT micro_usd FROM ai_spend").micro_usd, 4200, "多 1,000 × 0.1 ＋ 200 × 0.5");
  await set(w, { askBy: "claude-sonnet-5-6" });
  await ask(w.job(), says);
  assert.equal(sent[2].model, "claude-sonnet-5-6");
  await set(w, { askBy: "cloudflare" });
  await ask(w.job(), says);
  assert.deepEqual([sent.length, w.calls.length], [3, 1]);
  await set(w, { askBy: "claude-haiku-5-5", askChars: 150_000 });
  const box = (await w.as("super").get("/admin/ai")).body;
  assert.deepEqual([box.ask, box.jobs.find((x: { key: string }) => x.key === "ask").now], [{ by: "claude-haiku-5-5", chars: 150_000, rest: "", notice: "" }, "Claude Haiku 5.5"]);
  w.calls.length = 0;

  sent = claudeSays(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low" } });
  assert.equal(await ask(w.job(), { job: "words", prompt: "再一次", maxTokens: 100 }), "好", "當場改用 Cloudflare，不用等下一輪");
  const v = await w.as("super").get("/admin/ai");
  assert.deepEqual([v.body.mode, v.body.offWhy, v.body.jobs.find((x: { key: string }) => x.key === "words").now], ["cloudflare", "Claude 的額度用完了", "Llama 3.3 70B"]);
  await assert.rejects(callClaude(w.job(), { prompt: "x", maxTokens: 10 }), AiStopped);
  const had = w.calls.length;
  await assert.rejects(ask(w.job(), says), /AI 的額度用完了/);
  assert.equal(w.calls.length, had, "Claude 用完時，問 AI 先休息，不用轉逐字稿的額度");
  assert.equal(await probeClaude(w.job()), "還不能用，明天再試");
  claudeSays(200, okReply);
  assert.match(await probeClaude(w.job()), /恢復了/);
  assert.equal((await w.as("super").get("/admin/ai")).body.mode, "claude");
  // 自己切換的，不會自動換回來
  await set(w, { mode: "cloudflare" });
  assert.equal(await probeClaude(w.job()), "不用試");
});

test("調高上限要先看過金額：畫面寫的和伺服器算的一樣才會改；調低直接改；可以復原", async () => {
  const w = await aiWorld();
  const s = w.as("super");
  const no = await s.put("/admin/ai", { change: { daily: 20_000 } });
  assert.deepEqual([no.status, no.body.error.code, no.body.error.day], [409, "agree", 0.11]);
  const ok = await s.put("/admin/ai", { change: { daily: 20_000 }, agree: { day: 0.11, month: 5 } });
  assert.deepEqual([ok.status, ok.body.daily.cap], [200, 20_000]);
  assert.equal((await s.put("/admin/ai", { change: { monthUsd: 9 } })).status, 409);
  assert.equal((await s.put("/admin/ai", { change: { daily: 5000 } })).body.daily.cap, 5000);
  assert.equal((await s.post(`/undo/${ok.body.undo.id}`)).status, 200);
  assert.equal((await s.get("/admin/ai")).body.daily.cap, 9000);
  assert.equal((await w.as("secretary").get("/admin/ai")).status, 403);
});

test("會員一天幾次：照獎銜、用完就停、沒成功退回來、單獨給的另外加、杜杜龍和創辦人不限", async () => {
  const w = await aiWorld();
  const s = w.as("super");
  const view = (await s.get("/admin/ai/uses")).body;
  const rank = (n: string) => view.ranks.find((r: { name: string }) => r.name === n).code as string;
  assert.equal((await s.put("/admin/ai/uses", { ver: view.ver, change: { askCourse: { ranks: { "*": 1, [rank("白金")]: 2 }, others: 0, guest: 0, perYear: 0 } } })).status, 200);
  const left = async (who: string) => (await w.as(who).get("/ai/left?use=askCourse,不存在的")).body.items[0];
  assert.deepEqual(await left("partner"), { use: "askCourse", label: "問這堂課", unit: "次", max: 2, used: 0, left: 2, unsure: false });
  assert.deepEqual([(await left("newbie")).max, (await left("consumer")).max, (await left("super")).max, (await left("founder")).max, (await left("guest")).max], [1, 0, null, null, 0]);

  const card = (id: string) => ({ card: w.cards.find((x) => x.id === id)! });
  const b = w.job();
  const back = await takeUse(b, card("newbie"), "askCourse");
  await assert.rejects(takeUse(b, card("newbie"), "askCourse"), /今天的 1 次用完了/);
  await back();
  await takeUse(b, card("newbie"), "askCourse");
  await assert.rejects(takeUse(b, card("consumer"), "askCourse"), /還不能用/);
  await assert.rejects(takeUse(b, { card: null, guest: "g1" }, "askCourse"), /登入/);

  const x = await s.put("/admin/ai/uses/extra", { member: "newbie", use: "askCourse", n: 3, note: "示範" });
  assert.deepEqual([x.status, x.body.extras[0].name, x.body.extras[0].n], [200, "新人範例", 3]);
  assert.deepEqual([(await left("newbie")).max, (await left("newbie")).left], [4, 3]);
  await s.put("/admin/ai/uses/extra", { member: "newbie", use: "askCourse", n: -1 });
  assert.equal((await left("newbie")).max, null);
  assert.equal((await s.post(`/undo/${x.body.undo.id}`)).status, 200);
  assert.equal((await left("newbie")).max, 1);
  const again = (await s.get("/admin/ai/uses")).body;
  assert.deepEqual([again.uses[0].today, again.uses[0].people, again.extras.length], [1, 1, 0]);
});

test("從回答裡找出 JSON：前後多寫了字也找得到", () => {
  assert.deepEqual(jsonIn('好的：```json\n{"a":[1,2]}\n``` 以上'), { a: [1, 2] });
  assert.equal(jsonIn("沒有"), null);
});

test("海報上的字：只留圖上的、日期自己推年份、照欄位整理；照片讀字和場面；讀不成最多三次；額度用完留在原地", async () => {
  assert.equal(cleanText("好的，以下文字：\n**夢想日**\n夢想日\n12/20（六）\n今天是 2026 年。\ntitle:\n"), "夢想日\n12/20（六）");
  assert.equal(dayIn("12/20（六）晚上七點", new Date("2027-01-05T00:00:00Z")), "2026-12-20", "一月上傳十二月的海報是去年");
  assert.equal(dayIn("1月3日", new Date("2026-12-28T00:00:00Z")), "2027-01-03");
  assert.equal(dayIn("2025年2月30日", new Date("2026-01-01T00:00:00Z")), null);
  assert.deepEqual(readPhotoReply('{"text":"無","scene":["室內","講師","講師","1. 白板"]}', new Date("2026-12-28T00:00:00Z")), { text: "", scene: "室內，講師，白板", on: null });
  assert.equal(readPhotoReply('{"text":"春酒 1月3日","scene":["舞台"],"event_date":"1月3日"}', new Date("2026-12-28T00:00:00Z")).on, "2027-01-03");
  assert.equal(readPhotoReply('{"text":"有效日期 2028/01/03","scene":[]}', new Date("2026-12-28T00:00:00Z")).on, null, "照片裡的字不自己推日期");

  let quota = false;
  const w = await aiWorld(({ input }) => {
    if (quota) throw new Error("3036: you have used up your daily free allocation");
    const said = JSON.stringify(input.messages);
    return { response: said.includes("欄位：") ? '{"日期":"1/3","主題":"夢想日","其他內容":"請準時"}' : said.includes("EDM") ? { text: "夢想日\n1/3 晚上七點\n請準時", event_date: null, scene: ["舞台", "合照"] } : '{"text":"教室","scene":["室內"]}' };
  });
  const png = new Uint8Array([137, 80, 78, 71]);
  for (const k of ["edm/a.png", "album/b/c.png", "edm/bad.png"]) await w.env.MEDIA.put(k, png, { httpMetadata: { contentType: "image/png" } });
  const wait = (image: string, kind: string) => w.env.DB.raw.exec(`INSERT INTO image_texts (image, kind, at) VALUES ('${image}', '${kind}', '2026-01-01T00:00:0${w.all("SELECT image FROM image_texts").length}Z')`);
  wait("edm/a.png", "poster");
  wait("album/b/c.png", "photo");
  wait("edm/none.png", "poster");
  assert.equal((await readImages(w.job())).note, "讀了 2 張");
  const a = w.one("SELECT * FROM image_texts WHERE image = 'edm/a.png'");
  assert.deepEqual([a.state, a.text, JSON.parse(a.fields_json), a.more], ["done", "夢想日\n1/3 晚上七點\n請準時", [["日期", "1/3"], ["主題", "夢想日"]], "請準時"]);
  assert.match(a.happened_on, /^\d{4}-01-03$/);
  assert.equal(a.scene, "舞台，合照", "海報和照片一樣有關鍵字");
  assert.deepEqual([w.one("SELECT text, scene FROM image_texts WHERE image = 'album/b/c.png'").scene, w.one("SELECT tries FROM image_texts WHERE image = 'edm/none.png'").tries], ["室內", 1]);
  // 以前讀過、欄位也整理好了，只補場景：不再花一次整理欄位，人改過的字、整理好的欄位都留著。
  w.env.DB.raw.exec("UPDATE image_texts SET state = 'wait', text = '人改過的字', scene = '' WHERE image = 'edm/a.png'; DELETE FROM image_texts WHERE image = 'edm/none.png'");
  const before = w.calls.length;
  assert.equal((await readImages(w.job())).note, "讀了 1 張");
  const again = w.one("SELECT * FROM image_texts WHERE image = 'edm/a.png'");
  assert.deepEqual([w.calls.length - before, again.text, again.scene, again.fields_json, again.more], [1, "人改過的字", "舞台，合照", a.fields_json, a.more]);
  quota = true;
  wait("edm/bad.png", "poster");
  assert.match((await readImages(w.job())).note, /讀了 0 張；/);
  assert.deepEqual(w.one("SELECT state, tries FROM image_texts WHERE image = 'edm/bad.png'"), { state: "wait", tries: 0 }, "額度用完不算失敗，明天接著讀");
});
