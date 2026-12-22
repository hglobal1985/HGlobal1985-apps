import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { deleteMediaTr, loadMediaTr, mediaTrText, saveMediaTr } from "../src/core/media-tr.ts";
import { applyToText, parseFixes, reviewInfo, reviewStats, reviewStep, runReview, setReviewAsk, setReviewView, tickReview, toTraditional } from "../src/core/tr-review.ts";
import { saveSettings } from "../src/ai-models.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("簡體句子轉繁體，本來就是繁體的句子一個字都不動", async () => {
  const f = await toTraditional();
  assert.equal(f("因为在上上次维德老师曾经提醒过"), "因為在上上次維德老師曾經提醒過");
  for (const s of ["皇后鎮三公里外的台中，只有幾個人", "昨天在一連串的會議當中,我們不只在台北總部", "他只想吃乾麵，不吃泡麵", "范老師的影片，大家了解一下"]) assert.equal(f(s), s);
});

test("只收編號對得上、長度合理的修正；刪太多句整批不刪", () => {
  const lines = ["靈芝的精華就在包子份", "大家好", "請訂閱我的頻道", "謝謝大家"];
  const m = parseFixes("1|靈芝的精華就在孢子粉\n3|\n2|大家好，今天我要跟各位分享非常非常多的內容，請大家準備好筆記\n99|亂寫\n說明文字", lines);
  assert.deepEqual([...m], [[0, "靈芝的精華就在孢子粉"], [2, ""]]);
  assert.equal(parseFixes("1|還有家潔系列,", ["還有營養品牙膏、墨浴乳、"]).size, 0, "整句換掉的不收");
  assert.equal(parseFixes("1|而且百分之百 滿意保證", ["而且百分之外 買育保證"]).size, 1);
  assert.deepEqual([...parseFixes("2|走進教室結合系統\n3|那也上了白金", ["過去我就是素人", "那如何呢", "走進教室結合系統B", "那也上了白季"])], [], "編號差一格、貼到隔壁句的不收");
  const many = Array.from({ length: 10 }, (_, i) => `第${i}句話`);
  assert.equal(parseFixes(many.map((_, i) => `${i + 1}|`).join("\n"), many).size, 0);
});

test("修正套回整段文字：沒改的地方（含標點、空白）原樣不動", () => {
  const t = "昨天有會議,每個月一次的銀杖會議,接下來。 請訂閱我的頻道 謝謝";
  assert.equal(applyToText(t, ["昨天有會議,", "每個月一次的銀杖會議,", "接下來。", "請訂閱我的頻道", "謝謝"], ["昨天有會議,", "每個月一次的銀章會議,", "接下來。", "", "謝謝"]), "昨天有會議,每個月一次的銀章會議,接下來。 謝謝");
});

test("Claude 校稿：分批做、時間不動、可以切回原始聽稿、到上限就停、背景自動做、重做會清掉", async (t) => {
  t.after(() => setReviewAsk(null));
  const db = createTestDb();
  const sent: unknown[] = [];
  const env = { DB: db, ANTHROPIC_API_KEY: "sk-test", JOBS: { send: async (b: unknown) => void sent.push(b) } } as unknown as Env;
  const src = "youtube:abc";
  const add = async (s: string, n: number) => {
    await db.prepare("INSERT INTO media_tr (src, kind, ref, label, status, parts_total, parts_done) VALUES (?, 'youtube', ?, '靈芝課', 'done', ?, ?)").bind(s, s.split(":")[1], n, n).run();
    for (let i = 0; i < n; i++) await db.prepare("INSERT INTO media_tr_parts (src, part, text, segs) VALUES (?, ?, '精華就在包子份,因为很好。 請訂閱頻道', ?)").bind(s, i, JSON.stringify([[0, 2, "精華就在包子份,"], [2, 4, "因为很好。"], [5, 6, "請訂閱頻道"]])).run();
  };
  await add(src, 10);
  let calls = 0;
  setReviewAsk(async ({ prompt }) => {
    calls++;
    assert.ok(!prompt.includes("因为"), "簡體先轉好才送出去");
    const out = prompt.split("\n").flatMap((l) => (/^\d+\|/.test(l) ? [l] : [])).flatMap((l) => (l.includes("包子份") ? [l.replace("包子份", "孢子粉")] : l.includes("訂閱") ? [`${l.split("|")[0]}|`] : []));
    return { text: out.join("\n"), micro: 20_000 };
  });
  const st = await loadMediaTr(db);
  // 8 段裡有 8 句要刪（24 句的三分之一）：超過保護線，不刪；改字照收
  assert.deepEqual(await reviewStep(env, db, src, st), { left: 2 });
  assert.deepEqual(await reviewStep(env, db, src, st), { left: 0 });
  const p = await db.prepare("SELECT text, segs, raw_text FROM media_tr_parts WHERE src = ? AND part = 9").bind(src).first<{ text: string; segs: string; raw_text: string }>();
  assert.equal(p!.text, "精華就在孢子粉,因為很好。");
  assert.deepEqual(JSON.parse(p!.segs), [[0, 2, "精華就在孢子粉,"], [2, 4, "因為很好。"]]);
  assert.equal(p!.raw_text, "精華就在包子份,因为很好。 請訂閱頻道");
  const info = await reviewInfo(db, src);
  assert.equal(info.done, 10);
  assert.equal(info.usd, 0.04);
  assert.ok(info.changes.some((x) => x.s === 540 && x.after.includes("孢子粉")) && info.changes.some((x) => x.s === 545 && x.after === ""));
  assert.ok(!info.changes.some((x) => x.before.startsWith("因为")), "只有簡轉繁的不列");
  // 切回原始聽稿再切回來，連按不會弄反
  await setReviewView(db, src, true);
  await setReviewView(db, src, true);
  assert.ok((await mediaTrText(db, src))!.parts[9]!.text.includes("包子份"));
  assert.deepEqual((await reviewInfo(db, src)).changes, info.changes);
  await setReviewView(db, src, false);
  assert.ok((await mediaTrText(db, src))!.parts[9]!.text.includes("孢子粉"));
  // 同一個秒數有好幾句、第一句被刪掉：後面的不可以對錯
  await add("youtube:dup", 1);
  await db.prepare("UPDATE media_tr_parts SET raw_segs = ?, segs = ?, reviewed_at = 'x' WHERE src = 'youtube:dup'").bind(JSON.stringify([[59, 60, "家人家人"], [59, 60, "吃午餐"], [59, 60, "發生什麼事"]]), JSON.stringify([[59, 60, "吃午餐"], [59, 60, "發生什麼事"]])).run();
  assert.deepEqual((await reviewInfo(db, "youtube:dup")).changes, [{ s: 59, before: "家人家人", after: "" }]);
  await deleteMediaTr(env, db, "youtube:dup");
  // 費用上限
  await assert.rejects(reviewStep(env, db, src, { ...st, reviewUsd: 0 }), /上限/);
  // 背景：關著不做；打開才做，而且要 Claude 模式
  await add("youtube:def", 3);
  assert.equal(await tickReview(env, db, { ...st, review: false }), false);
  await saveMediaTr(db, { ...st, review: true });
  const on = await loadMediaTr(db);
  assert.equal(await tickReview(env, db, on), false, "Cloudflare 模式不做");
  const { loadSettings } = await import("../src/ai-models.ts");
  await saveSettings(db, { ...(await loadSettings(db)), mode: "claude" });
  assert.equal(await tickReview(env, db, on), true);
  assert.deepEqual(sent, [{ type: "tr-review" }]);
  calls = 0;
  await runReview(env, db, () => loadMediaTr(db), 600_000);
  assert.equal(calls, 1);
  const s = await reviewStats(db);
  assert.deepEqual([s.done, s.total], [2, 2]);
  assert.equal(await tickReview(env, db, on), false, "都校完就不再叫");
  await deleteMediaTr(env, db, src);
  assert.equal((await reviewInfo(db, src)).total, 0);
});
