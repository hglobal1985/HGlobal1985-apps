import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { enqueueMediaTr, lessonTranscript, mediaTrCourses, mediaTrCourseSources, mediaTrOverview, runMediaTr, saveMediaTr, stopMediaTr, tickMediaTr, USD_PER_NEURON } from "../src/core/media-tr.ts";
import { DEFAULT_MEDIA_TR, normalizeMediaTr } from "../src/contract/transcribe.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Bucket = NonNullable<Env["MEDIA"]>;

test("逐字稿批次的設定：範圍外的值會被拉回來", () => {
  assert.deepEqual(normalizeMediaTr(null), DEFAULT_MEDIA_TR);
  const s = normalizeMediaTr({ parallel: 99, freeShare: 1, monthlyUsd: -3, paid: true });
  assert.equal(s.parallel, 6);
  assert.equal(s.freeShare, 10);
  assert.equal(s.monthlyUsd, 0);
  assert.equal(s.paid, true);
  // 每天付費上限（杜杜龍 2026-12-24）：以前存的設定沒有這一欄，自動用 0.2 美元
  assert.equal(s.dailyUsd, 0.2);
  assert.deepEqual([0, 0.05, 1.239, -1, "3"].map((dailyUsd) => normalizeMediaTr({ dailyUsd }).dailyUsd), [0, 0.05, 1.24, 0, 0.2]);
});

test("教材逐字稿批次：選課程開始 → 背景一分鐘一段轉完 → 章節拿到自己那一段；同一個音檔只轉一次；額度用完等明天", async (t) => {
  const { execFileSync } = await import("node:child_process");
  const { mkdtempSync, readFileSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const { join } = await import("node:path");
  let m4a: Uint8Array;
  try {
    const f = join(mkdtempSync(join(tmpdir(), "mtr-")), "a.m4a");
    execFileSync("ffmpeg", ["-v", "error", "-f", "lavfi", "-i", "sine=frequency=440:duration=170", "-c:a", "aac", "-b:a", "48k", f], { stdio: "ignore" });
    m4a = new Uint8Array(readFileSync(f));
  } catch {
    return t.skip("這台機器沒有 ffmpeg");
  }
  const db = createTestDb();
  const store = new Map<string, Uint8Array>([["audio/a.m4a", m4a]]);
  let heard = 0;
  const prompts: string[] = [];
  const env: Env = {
    DB: db,
    MEDIA: {
      head: async (k: string) => (store.has(k) ? { size: store.get(k)!.length } : null),
      get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
        const b = store.get(k);
        if (!b) return null;
        const part = o?.range ? b.subarray(o.range.offset, o.range.offset + o.range.length) : b;
        return { body: new Response(part as unknown as BodyInit).body, size: b.length };
      },
      delete: async (k: string) => void store.delete(k),
    } as unknown as Bucket,
    AI: { run: async (_m: string, o: { initial_prompt?: string }) => (heard++, prompts.push(o.initial_prompt ?? ""), { text: `第${heard}段` }) } as unknown as Env["AI"],
  };
  await db.prepare("INSERT INTO courses (id, title, series, host_unit, status) VALUES ('ct1', '第1屆特攻營', '特攻營', '甲中心 001、乙中心 002', 'published')").run();
  await db.prepare("DELETE FROM lessons WHERE course_id = 'ct1'").run();
  // 同一個音檔切成兩個章節（0～60 秒、60～170 秒）＋一個沒有影音的教材
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, start_seconds, end_seconds) VALUES ('la', 'ct1', 1, '開場', 1, 'audio', 'audio/a.m4a', 0, 60), ('lb', 'ct1', 2, '主講', 2, 'audio', 'audio/a.m4a', 60, 170), ('lc', 'ct1', 3, '簡報', 0, 'demo', NULL, NULL, NULL)").run();

  let courses = (await mediaTrCourses(db)).filter((c) => c.id === "ct1");
  assert.equal(courses[0]!.total, 1, "同一個音檔算一個來源");
  assert.deepEqual(courses[0]!.centers, ["甲中心 001", "乙中心 002"]);
  assert.equal((await mediaTrCourseSources(db, "ct1"))[0]!.status, "none");

  // 依中心開始
  assert.deepEqual(await enqueueMediaTr(env, db, { scope: "center", id: "乙中心 002" }, "boss"), { queued: 1, already: 0, total: 1 });
  // 免費額度只夠 2 段：做 2 段就暫停，等明天
  await db.prepare("INSERT INTO ai_usage (day, neurons) VALUES (?, 8900)").bind(new Date().toISOString().slice(0, 10)).run(); // 上限 9000，只剩 100 點
  await saveMediaTr(db, { ...DEFAULT_MEDIA_TR, freeShare: 100, parallel: 1 });
  await runMediaTr(env, db, 20_000);
  let src = (await mediaTrCourseSources(db, "ct1"))[0]!;
  assert.equal(src.status, "paused");
  assert.equal(src.partsDone, 2);
  assert.match(src.note, /免費額度/);
  assert.match(prompts[0]!, /安麗/);
  // 當天排程不會叫回來；隔天（把更新時間改成昨天）才會
  await tickMediaTr(env, db);
  assert.equal((await mediaTrCourseSources(db, "ct1"))[0]!.status, "paused");
  await db.prepare("UPDATE media_tr SET updated_at = '2000-01-01T00:00:00.000Z'").run();
  await db.prepare("DELETE FROM ai_usage").run();
  await tickMediaTr(env, db);
  await runMediaTr(env, db, 20_000);
  src = (await mediaTrCourseSources(db, "ct1"))[0]!;
  assert.equal(src.status, "done");
  assert.equal(src.partsTotal, 3);
  assert.equal(heard, 3, "已經轉好的段落不重做");
  assert.ok(store.has("audio/a.m4a"), "教材本身的音檔不能刪");

  // 章節各自拿到自己的段落
  assert.deepEqual((await lessonTranscript(db, "la"))!.parts.map((p) => p.m), [0]);
  assert.deepEqual((await lessonTranscript(db, "lb"))!.parts.map((p) => p.m), [1, 2]);
  assert.equal(await lessonTranscript(db, "lc"), null);

  // 再按一次開始：已完成的不重做；redo 才重做
  assert.deepEqual(await enqueueMediaTr(env, db, { scope: "series", id: "特攻營" }, "boss"), { queued: 0, already: 1, total: 1 });
  assert.equal((await enqueueMediaTr(env, db, { scope: "course", id: "ct1" }, "boss", { redo: true })).queued, 1);
  assert.equal(await stopMediaTr(db, { scope: "course", id: "ct1" }), 1);
  await runMediaTr(env, db, 5000);
  assert.equal((await mediaTrCourseSources(db, "ct1"))[0]!.status, "stopped", "停止的不會被接手");
  courses = (await mediaTrCourses(db)).filter((c) => c.id === "ct1");
  assert.equal(courses[0]!.done, 0);
  const ov = await mediaTrOverview(env, db);
  assert.ok(ov.site.total >= 1);
  assert.equal(ov.today.minutes, 3);
});

/** 一個 12 分鐘的假音檔（CBR MP3，一分鐘一段），AI 用假的：只看有沒有照上限停下來。 */
async function paidSetup() {
  const db = createTestDb();
  // 128 kbps、44.1 kHz 的 MP3：一格 417 位元組（26.12 毫秒）
  const frame = new Uint8Array(417);
  frame.set([0xff, 0xfb, 0x90, 0x00]);
  const n = Math.ceil((12 * 60 * 1000) / (1152 / 44.1));
  const mp3 = new Uint8Array(n * 417);
  for (let i = 0; i < n; i++) mp3.set(frame, i * 417);
  const box = { calls: 0, fail: 0 };
  const env = {
    DB: db,
    MEDIA: {
      head: async () => ({ size: mp3.length }),
      get: async (_k: string, o?: { range?: { offset: number; length: number } }) => ({ body: new Response((o?.range ? mp3.subarray(o.range.offset, o.range.offset + o.range.length) : mp3) as unknown as BodyInit).body, size: mp3.length }),
      delete: async () => undefined,
    },
    AI: {
      run: async () => {
        box.calls++;
        await new Promise((r) => setTimeout(r, 1));
        if (box.fail-- > 0) throw new Error("AI 忙");
        return { text: "你好" };
      },
    },
  } as unknown as Env;
  await db.prepare("INSERT INTO courses (id, title, series, host_unit, status) VALUES ('cp1', '付費測試', '付費測試', '甲中心 001', 'published')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref) VALUES ('lp1', 'cp1', 1, '一', 12, 'audio', 'audio/p.mp3')").run();
  const today = new Date().toISOString().slice(0, 10);
  await db.prepare("INSERT INTO ai_usage (day, neurons) VALUES (?, 10000)").bind(today).run(); // 今天的免費額度已經用完
  await enqueueMediaTr(env, db, { scope: "course", id: "cp1" }, "boss");
  const paid = async () => (await db.prepare("SELECT COALESCE(SUM(paid_neurons), 0) AS n FROM media_tr_usage").first<{ n: number }>())!.n;
  const one = async () => (await mediaTrCourseSources(db, "cp1"))[0]!;
  const save = (over: Record<string, unknown>) => saveMediaTr(db, { ...DEFAULT_MEDIA_TR, paid: true, parallel: 3, ...over });
  return { db, env, box, today, paid, one, save };
}
const NEURON = 47; // 一分鐘約 46.63 點，無條件進位後是 47
const usedUp = (usd: number, left: number) => usd / USD_PER_NEURON - NEURON * left;

test("每天付費上限：同時轉三段也不會超過；到了就停、寫明原因；隔天自動接著做", async () => {
  const { db, env, box, today, paid, one, save } = await paidSetup();
  await save({ monthlyUsd: 5, dailyUsd: 0.2 });
  // 今天只剩 4 段的錢
  await db.prepare("INSERT INTO media_tr_usage (day, minutes, paid_neurons) VALUES (?, 0, ?)").bind(today, usedUp(0.2, 4)).run();
  await runMediaTr(env, db, 20_000);
  let s = await one();
  assert.deepEqual([box.calls, s.partsDone, s.status], [4, 4, "paused"]);
  assert.match(s.note, /今天的付費上限（0.2 美元）用完了/);
  assert.ok((await paid()) * USD_PER_NEURON <= 0.2 + 1e-9, "不可以超過上限");
  const ov = await mediaTrOverview(env, db);
  assert.deepEqual([ov.today.paidUsd, ov.month.paidUsd], [0.2, 0.2]);
  // 當天排程不會叫回來
  await tickMediaTr(env, db);
  assert.equal((await one()).status, "paused");
  // 隔天：昨天花的不算在今天的上限裡，接著做完剩下的 8 段
  await db.prepare("UPDATE media_tr_usage SET day = '2000-01-01'").run();
  await db.prepare("UPDATE media_tr SET updated_at = '2000-01-01T00:00:00.000Z'").run();
  await tickMediaTr(env, db);
  await runMediaTr(env, db, 20_000);
  s = await one();
  assert.deepEqual([box.calls, s.status], [12, "done"]);
});

test("每月付費上限照舊：先到的那個先停；AI 失敗的那一段不算錢", async () => {
  const { db, env, box, today, paid, one, save } = await paidSetup();
  await save({ monthlyUsd: 1, dailyUsd: 5, parallel: 1 });
  const first = usedUp(1, 2);
  await db.prepare("INSERT INTO media_tr_usage (day, minutes, paid_neurons) VALUES (?, 0, ?)").bind(`${today.slice(0, 8)}00`, first).run(); // 這個月其他天用掉的
  box.fail = 1; // 第一次失敗，退回來再做
  await runMediaTr(env, db, 20_000);
  const s = await one();
  assert.deepEqual([box.calls, s.partsDone, s.status], [3, 2, "paused"]);
  assert.match(s.note, /這個月的付費上限（1 美元）用完了/);
  assert.equal(Math.round((await paid()) - first), NEURON * 2);
});

test("關掉付費：只用免費額度，一毛錢都不花；每天上限填 0 也一樣；做到一半關掉馬上停", async () => {
  const { db, env, box, paid, one, save } = await paidSetup();
  for (const over of [{ paid: false }, { dailyUsd: 0 }]) {
    await save(over);
    await db.prepare("UPDATE media_tr SET status = 'queued'").run();
    await runMediaTr(env, db, 20_000);
    assert.deepEqual([box.calls, await paid(), (await one()).status], [0, 0, "paused"]);
  }
  await save({ parallel: 1 });
  const run = env.AI!.run.bind(env.AI);
  (env.AI as unknown as { run: unknown }).run = async (...a: unknown[]) => {
    if (box.calls === 2) await save({ paid: false });
    return (run as (...x: unknown[]) => Promise<unknown>)(...a);
  };
  await db.prepare("UPDATE media_tr SET status = 'queued'").run();
  await runMediaTr(env, db, 20_000);
  assert.equal(box.calls, 3, "正在轉的那一段做完就停");
  assert.match((await one()).note, /免費額度/);
});

test("whisperCues：照逐字時間切成短句；沒有逐字時間就用整段", async () => {
  const { whisperCues } = await import("../src/contract/transcribe.ts");
  const words = "大家好，今天要分享的是安麗的事業機會".split("").map((w, i) => ({ word: w, start: i * 0.3, end: i * 0.3 + 0.3 }));
  const cues = whisperCues({ segments: [{ start: 0, end: 6, text: "x", words }] }, 10);
  assert.ok(cues.length >= 2);
  assert.equal(cues.map((c) => c[2]).join(""), "大家好，今天要分享的是安麗的事業機會");
  for (const [s, e, t] of cues) assert.ok(e > s && t.length <= 15);
  assert.ok(cues[0]![2].startsWith("大家好，今天")); // 第一個逗號太短不切；沒有別的斷點時平均分，不是湊滿上限才切（杜杜龍 2026-12-17 永久規則）
  // 杜杜龍 2026-12-17 回報的句子：不可以切成「…健康需｜求之後」；要在逗號切。
  const said = "在我們鎖定了調理氣血這個重要的健康需求之後,我們就去傳統的中醫理論和我們的臨床經驗裡面找答案。";
  const ws = said.split("").map((w, i) => ({ word: w, start: i * 0.25, end: i * 0.25 + 0.25 }));
  const got = whisperCues({ segments: [{ start: 0, end: 5, text: "x", words: ws.slice(0, 20) }, { start: 5, end: 13, text: "y", words: ws.slice(20) }] }, 18).map((c) => c[2]);
  assert.equal(got[0], "在我們鎖定了調理氣血這個重要的健康需求之後,");
  assert.equal(got.join(""), said);
  // 沒有標點但有停頓：在停頓的地方切。
  const pause = "今天很高興來到這裡跟大家分享我的故事".split("").map((w, i) => ({ word: w, start: i * 0.2 + (i >= 9 ? 0.8 : 0), end: i * 0.2 + 0.2 + (i >= 9 ? 0.8 : 0) }));
  assert.deepEqual(whisperCues({ segments: [{ start: 0, end: 5, text: "z", words: pause }] }, 12).map((c) => c[2]), ["今天很高興來到這裡", "跟大家分享我的故事"]);
  assert.deepEqual(whisperCues({ segments: [{ start: 1.234, end: 3, text: " 你好 " }] }), [[1.23, 3, "你好"]]);
  assert.deepEqual(whisperCues({ text: "沒有時間軸" }), []);
});
