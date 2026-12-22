import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("AI 模型：預設、切換、擋掉種類不符的模型、只有超級管理員能改", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = any>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await call("POST", "/auth/demo", undefined, { sub: "demo-admin" })).data.token;
  const member = (await call("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token;
  assert.equal((await call("GET", "/admin/ai-models", member)).status, 403);
  const g = await call("GET", "/admin/ai-models", admin);
  assert.equal(g.status, 200);
  assert.equal(g.data.selection.transcribe, "@cf/openai/whisper-large-v3-turbo");
  // 沒有 Claude 金鑰不能切 Claude 模式
  assert.equal((await call("PUT", "/admin/ai-models", admin, { settings: { mode: "claude" } })).status, 409);
  const p = await call("PUT", "/admin/ai-models", admin, { selection: { keywords: "claude-haiku-5-5", edm_vision: "@cf/meta/llama-3.2-11b-vision-instruct", transcribe: "@cf/baai/bge-m3" } });
  assert.equal(p.data.selection.keywords, "@cf/meta/llama-3.3-70b-instruct-fp8-fast"); // Claude 由模式統一決定，各工作只存 Cloudflare 模型
  assert.equal(p.data.selection.edm_vision, "@cf/meta/llama-3.2-11b-vision-instruct");
  assert.equal(p.data.selection.transcribe, "@cf/openai/whisper-large-v3-turbo"); // 種類不符被擋
  // 有金鑰才能切 Claude 模式：實際使用的模型變 Sonnet，選的 Cloudflare 模型保留
  env.ANTHROPIC_API_KEY = "sk-test";
  const c = await call("PUT", "/admin/ai-models", admin, { settings: { mode: "claude" } });
  assert.equal(c.data.usage.mode, "claude");
  assert.equal(c.data.effective.edm_vision, "claude-sonnet-5-6");
  assert.equal(c.data.selection.edm_vision, "@cf/meta/llama-3.2-11b-vision-instruct");
});

import { AiStopped, estimateNeurons, markExhausted, refundAi, reserveAi, todayUsed, usageDay } from "../src/ai-models.ts";

test("AI 每日額度：超過上限自動停止、隔天自動恢復、只用免費額度時擋外部模型", async () => {
  const db = createTestDb();
  const day1 = new Date("2026-11-14T10:00:00Z");
  const day2 = new Date("2026-11-15T00:00:01Z");
  const whisper = "@cf/openai/whisper-large-v3-turbo";
  assert.equal(estimateNeurons(whisper, { minutes: 60 }), 2798); // 46.63 × 60
  // 上限 9000 點：3 個 60 分鐘（2798×3=8394）可以，第 4 個會超過而被擋
  for (let i = 0; i < 3; i++) await reserveAi(db, whisper, { minutes: 60 }, day1);
  await assert.rejects(() => reserveAi(db, whisper, { minutes: 60 }, day1), AiStopped);
  assert.equal(await todayUsed(db, usageDay(day1)), 8394);
  // 隔天（UTC 00:00＝台灣 08:00）自動恢復
  await reserveAi(db, whisper, { minutes: 60 }, day2);
  assert.equal(await todayUsed(db, usageDay(day2)), 2798);
  // 失敗還額度
  await refundAi(db, 2798, day2);
  assert.equal(await todayUsed(db, usageDay(day2)), 0);
  // Cloudflare 回報額度用完 → 當天直接停
  await markExhausted(db, day2);
  await assert.rejects(() => reserveAi(db, "@cf/baai/bge-m3", { inputTokens: 100 }, day2), AiStopped);
  // 關閉「限制免費額度」開關後不再擋（仍記錄用量）；重新開啟又會擋
  const { saveSettings, DEFAULT_AI_SETTINGS } = await import("../src/ai-models.ts");
  await saveSettings(db, { ...DEFAULT_AI_SETTINGS, capEnabled: false });
  await reserveAi(db, "@cf/baai/bge-m3", { inputTokens: 100 }, day2);
  await saveSettings(db, DEFAULT_AI_SETTINGS);
  await assert.rejects(() => reserveAi(db, "@cf/baai/bge-m3", { inputTokens: 100 }, day2), AiStopped);
  // Cloudflare 模式（預設）時，Claude 被擋
  await assert.rejects(() => reserveAi(db, "claude-haiku-5-5", { inputTokens: 100 }, day1), AiStopped);
});

test("AI 設定：可調每日上限", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = any>(method: string, path: string, token: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const admin = (await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env)).json() as any).token;
  const g = await call("GET", "/admin/ai-models", admin);
  assert.equal(g.data.usage.freeOnly, true);
  assert.equal(g.data.usage.dailyCap, 9000);
  assert.equal(g.data.usage.used, 0);
  assert.equal(g.data.usage.capEnabled, true);
  const ok = await call("PUT", "/admin/ai-models", admin, { settings: { dailyCap: 5000 } });
  assert.equal(ok.status, 200);
  assert.equal(ok.data.usage.dailyCap, 5000);
  assert.equal((await call("PUT", "/admin/ai-models", admin, { settings: { dailyCap: 123 } })).data.usage.dailyCap, 5000); // 不合法的上限不採用
});

test("AI 金鑰狀態只回報有無；測試連線經過額度閘門", async () => {
  const calls: string[] = [];
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", AI: { run: async (m) => (calls.push(m), {}) }, ANTHROPIC_API_KEY: "sk-secret-value" };
  const call = async (method: string, path: string, token: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", authorization: `Bearer ${token}` }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, text: await res.text() };
  };
  const admin = ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env)).json()) as any).token;
  const g = await call("GET", "/admin/ai-models", admin);
  assert.ok(!g.text.includes("sk-secret-value")); // 絕不回傳金鑰內容
  assert.deepEqual(JSON.parse(g.text).keys.map((k: any) => [k.key, k.ready]), [["workers_ai", true], ["anthropic", true]]);
  const t = await call("POST", "/admin/ai-models/test", admin, { target: "workers_ai" });
  assert.equal(t.status, 200);
  assert.deepEqual(calls, ["@cf/baai/bge-m3"]);
  assert.ok(JSON.parse(t.text).view.usage.used >= 1);

});

import { callClaude, ClaudeExhausted, costMicroUsd, estimateTokens, loadSelection, loadSettings, monthSpentMicro, normalizeSettings, probeClaudeDaily, saveSettings as saveAiSettings, CLAUDE_MODEL, DEFAULT_AI_SETTINGS as AI_DEFAULTS } from "../src/ai-models.ts";

test("Claude 牌價換算", () => {
  assert.equal(costMicroUsd("claude-haiku-5-5", 100_000, 1_000_000), 510_000);
  assert.equal(costMicroUsd("claude-sonnet-5-6", 1_000_000, 1_000_000), 12_000_000);
  assert.equal(costMicroUsd("claude-haiku-5-5", 200_000, 0), 100_000); // 輸入超過 10 萬 token：$0.50
  assert.ok(estimateTokens("你好") >= 4);
});

test("AI 模式：舊設定 freeOnly 轉成模式；Claude 模式時能用 Claude 的工作一律 Sonnet，語音與語意搜尋照舊", async () => {
  assert.equal(normalizeSettings({ freeOnly: false }).mode, "claude");
  assert.equal(normalizeSettings({ freeOnly: true }).mode, "cloudflare");
  assert.equal(normalizeSettings({}).mode, "cloudflare");
  assert.equal(normalizeSettings({}).claudeEffort, "low");
  assert.equal(normalizeSettings({ claudeEffort: "xhigh" }).claudeEffort, "xhigh");
  assert.equal(normalizeSettings({ claudeEffort: "max" }).claudeEffort, "low"); // 不在選項裡的不採用
  const db = createTestDb();
  await saveAiSettings(db, { ...AI_DEFAULTS, mode: "claude" });
  const sel = await loadSelection(db);
  for (const k of ["keywords", "edm_vision", "photo_scene", "photo_ocr", "edm_structure"]) assert.equal(sel[k], CLAUDE_MODEL);
  assert.ok(sel.transcribe.startsWith("@cf/"));
  assert.ok(sel.embedding.startsWith("@cf/"));
  await saveAiSettings(db, { ...AI_DEFAULTS, mode: "cloudflare" });
  assert.ok((await loadSelection(db)).edm_vision.startsWith("@cf/"));
});

function anthropicReply(status: number, body: unknown) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("callClaude：記帳；Cloudflare 模式不送出；額度用完自動切回 Cloudflare 並通知；每天試一次恢復就切回", async () => {
  const db = createTestDb();
  await db.prepare("INSERT INTO member_contacts (member_sub, is_admin) VALUES ('boss', 1)").run().catch(() => undefined);
  const env: Env = { DB: db, ANTHROPIC_API_KEY: "sk-test-not-real" };
  const realFetch = globalThis.fetch;
  let sent = 0;
  let mode: "ok" | "401" | "credit" = "ok";
  globalThis.fetch = (async () => {
    sent++;
    if (mode === "401") return anthropicReply(401, { type: "error", error: { type: "authentication_error", message: "invalid x-api-key" } });
    if (mode === "credit") return anthropicReply(400, { type: "error", error: { type: "invalid_request_error", message: "Your credit balance is too low to access the Anthropic API." } });
    return anthropicReply(200, { id: "m", type: "message", role: "assistant", model: "claude-haiku-5-5", stop_reason: "end_turn", content: [{ type: "text", text: "你好" }], usage: { input_tokens: 1000, output_tokens: 500 } });
  }) as typeof fetch;
  try {
    // 預設 Cloudflare 模式：不送出
    await assert.rejects(() => callClaude(env, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 100 }), AiStopped);
    assert.equal(sent, 0);
    await saveAiSettings(db, { ...AI_DEFAULTS, mode: "claude" });
    const r = await callClaude(env, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 1000, images: [{ bytes: new Uint8Array([1, 2, 3]), type: "image/png" }] });
    assert.equal(r.text, "你好");
    assert.equal(await monthSpentMicro(db), 350); // 1000 × 0.1 + 500 × 0.5
    mode = "401";
    await assert.rejects(() => callClaude(env, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 1000 }), /金鑰不正確/);
    assert.equal(await monthSpentMicro(db), 350);
    assert.equal((await loadSettings(db)).mode, "claude"); // 金鑰錯不算額度用完
    // 額度用完：自動切回 Cloudflare、記原因、發通知
    mode = "credit";
    await assert.rejects(() => callClaude(env, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 1000 }), ClaudeExhausted);
    const st = await loadSettings(db);
    assert.equal(st.mode, "cloudflare");
    assert.ok(st.autoOffAt);
    assert.match(st.autoOffReason, /credit balance/);
    // 之後不再送出
    const before = sent;
    await assert.rejects(() => callClaude(env, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 10 }), AiStopped);
    assert.equal(sent, before);
    // 每天試一次：還不行 → 維持；20 小時內不重試
    const t0 = new Date("2026-12-16T00:00:00Z");
    await probeClaudeDaily(env, db, t0);
    assert.equal((await loadSettings(db)).mode, "cloudflare");
    const n = sent;
    mode = "ok";
    await probeClaudeDaily(env, db, new Date(t0.getTime() + 3600_000));
    assert.equal(sent, n);
    // 隔天恢復 → 自動切回 Claude
    await probeClaudeDaily(env, db, new Date(t0.getTime() + 25 * 3600_000));
    const back = await loadSettings(db);
    assert.equal(back.mode, "claude");
    assert.equal(back.autoOffAt, "");
    // 杜杜龍手動切回 Cloudflare 的不會自動回來
    await saveAiSettings(db, { ...back, mode: "cloudflare", autoOffAt: "" });
    const m = sent;
    await probeClaudeDaily(env, db, new Date(t0.getTime() + 60 * 3600_000));
    assert.equal(sent, m);
    // 沒金鑰
    await saveAiSettings(db, { ...back, mode: "claude" });
    await assert.rejects(() => callClaude({ DB: db }, db, "claude-haiku-5-5", { prompt: "hi", maxTokens: 10 }), /ANTHROPIC_API_KEY/);
  } finally {
    globalThis.fetch = realFetch;
  }
});

test("各項 AI 工作：AI 挑封面、逐字稿校對都列出並顯示實際模型；每個呼叫 AI 的程式檔都有登記", async () => {
  const { readdirSync, readFileSync } = await import("node:fs");
  const { AI_EXTRA_JOBS, AI_JOBS } = await import("../src/ai-models.ts");
  const src = new URL("../src/", import.meta.url);
  const using = (readdirSync(src, { recursive: true }) as string[])
    .filter((f) => f.endsWith(".ts") && f !== "ai-models.ts")
    .filter((f) => /\b(callClaude|askAi|askVision)\(|\bAI!?\.run\(/.test(readFileSync(new URL(f, src), "utf8")));
  const known = new Set([...AI_JOBS, ...AI_EXTRA_JOBS].flatMap((j) => j.files));
  assert.deepEqual(using.filter((f) => !known.has(f)), [], "新增呼叫 AI 的功能要登記到 ai-models.ts 的 AI_JOBS 或 AI_EXTRA_JOBS，AI 中心才列得出來");

  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", ANTHROPIC_API_KEY: "sk-test" };
  const call = async (method: string, path: string, token?: string, body?: unknown) =>
    (await (await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env)).json()) as any;
  const admin = (await call("POST", "/auth/demo", undefined, { sub: "demo-admin" })).token;
  const at = (d: any, k: string) => d.extra.find((x: any) => x.key === k);
  const cf = await call("GET", "/admin/ai-models", admin);
  assert.equal(at(cf, "cover_pick").engine, "Cloudflare");
  assert.equal(at(cf, "polish").on, false, "Cloudflare 模式不做逐字稿校對");
  await call("PUT", "/admin/ai-models", admin, { settings: { mode: "claude" } });
  await call("PUT", "/admin/cover-ai", admin, { enabled: false });
  const cl = await call("GET", "/admin/ai-models", admin);
  assert.equal(at(cl, "cover_pick").model, "Claude Sonnet 5.6");
  assert.equal(at(cl, "cover_pick").on, false);
  assert.equal(at(cl, "polish").on, true);
  assert.equal(at(cl, "tr_review").on, false, "課程逐字稿自動校稿預設關");
});
