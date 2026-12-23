import assert from "node:assert/strict";
import { afterEach, test } from "node:test";
import { billPeriod, cloudCostHits, cloudflareItems, hostStuckHits, overCost } from "../src/core/cloud-usage.ts";
import { cloudPct } from "../src/contract/cloud-usage.ts";
import type { Env } from "../src/d1.ts";

const env = { CF_API_TOKEN: "test", CF_ACCOUNT_ID: "acct" } as unknown as Env;
const NOW = new Date("2026-12-23T18:00:00Z");
const real = globalThis.fetch;
afterEach(() => void (globalThis.fetch = real));
/** 假的 Cloudflare 統計服務：照每一組問的名稱回資料；沒給的回空的。 */
const fake = (data: Record<string, unknown[]>, bad?: RegExp) => {
  globalThis.fetch = (async (_u: unknown, init: RequestInit) => {
    const q = JSON.parse(String(init.body)).query as string;
    if (bad?.test(q)) return new Response(JSON.stringify({ data: null, errors: [{ message: "not authorized" }] }));
    return new Response(JSON.stringify({ data: { viewer: { accounts: [Object.fromEntries(Object.entries(data).filter(([k]) => q.includes(`${k}:`)))] } } }));
  }) as typeof fetch;
};
const GIB4H = 4 * 1024 ** 3 * 3600; // 主機開一小時

test("帳單月從 12 日算起，跨年也對", () => {
  const p = billPeriod(NOW);
  assert.deepEqual([p.from, p.to, p.nth, p.total], ["2026-12-12", "2027-01-11", 12, 31]);
  assert.equal(billPeriod(new Date("2027-01-11T23:00:00Z")).from, "2026-12-12");
  assert.equal(billPeriod(new Date("2027-01-12T00:00:00Z")).from, "2027-01-12");
});
test("超過免費額度之後才開始算錢，而且算在超過的那一天", () => {
  const m = overCost(["a", "b", "c"], new Map([["a", 6], ["b", 6], ["c", 1]]), { free: 10, usd: 0.5 });
  assert.deepEqual([...m.values()], [0, 1, 0.5]);
});
test("雲端瀏覽器、雲端伺服器主機、AI 點數：用量、免費額度與多花的錢", async () => {
  fake({
    ct: [{ sum: { allocatedMemory: GIB4H * 16.25, cpuTimeSec: 0, allocatedDisk: 0 }, dimensions: { date: "2026-12-22" } }],
    br: [{ count: 7, sum: { totalSessionDurationMs: 5 * 3600_000 }, dimensions: { date: "2026-12-21" } }],
    ai: [{ sum: { totalNeurons: 110_000 }, dimensions: { date: "2026-12-22", modelId: "@cf/openai/whisper-large-v3-turbo" } }, { sum: { totalNeurons: 9000 }, dimensions: { date: "2026-12-23", modelId: "@cf/baai/bge-m3" } }],
  });
  const items = await cloudflareItems(env, NOW);
  const get = (k: string) => items.find((i) => i.key === k)!;
  assert.equal(items.filter((i) => i.error).length, 0);
  assert.equal(Math.round(get("host").meters[0]!.used * 100) / 100, 16.25);
  assert.ok(Math.abs(get("host").usd - 0.36) < 1e-6, "超過 10 小時 × 0.036");
  assert.deepEqual([get("browser").meters[0]!.used, get("browser").usd, cloudPct(get("browser"))], [5, 0, 0.5]);
  assert.ok(Math.abs(get("ai").usd - 1.1) < 1e-9, "只有 12/22 超過 10 萬點");
  assert.equal(get("ai").meters[0]!.used, 9000, "AI 每天重新計算，顯示今天的");
  assert.equal(get("ai").parts![0]!.label, "語音轉文字（逐字稿）");
});
test("讀不到的只影響那一組，並寫出原因；主動提醒不可以當成沒花錢", async () => {
  fake({ br: [{ count: 1, sum: { totalSessionDurationMs: 3600_000 }, dimensions: { date: "2026-12-21" } }] }, /r2StorageAdaptiveGroups/);
  const items = await cloudflareItems(env, NOW);
  assert.deepEqual(items.filter((i) => i.error).map((i) => i.key), ["files", "data", "cache"]);
  assert.equal(items.find((i) => i.key === "browser")!.error, undefined);
  await assert.rejects(cloudCostHits(env, NOW));
});
test("主動提醒：開始收費每項一次、合計每 5 美元一次；AI 點數交給每日上限通知，不重複", async () => {
  const at = new Date("2027-01-20T00:00:00Z");
  fake({
    br: [{ count: 1, sum: { totalSessionDurationMs: 90 * 3600_000 }, dimensions: { date: "2027-01-15" } }],
    ai: [{ sum: { totalNeurons: 510_000 }, dimensions: { date: "2027-01-15", modelId: "x" } }],
  });
  const hits = await cloudCostHits(env, at);
  assert.deepEqual(hits.map((h) => h.k), ["2027-01-12:browser", "2027-01-12:total:5", "2027-01-12:total:10"]);
  assert.equal(hits.filter((h) => h.k.includes("total") && h.label).length, 1, "一次跨過好幾個 5 美元只寫一句");
});
test("主機連續 6 小時沒關機才提醒；正常用完就關的不提醒", async () => {
  const rows = (mins: number) => Array.from({ length: mins }, (_, i) => ({ sum: { allocatedMemory: 4 * 1024 ** 3 * 60 }, dimensions: { datetimeMinute: new Date(NOW.getTime() - i * 60_000).toISOString().slice(0, 19) + "Z" } }));
  fake({ live: rows(355) });
  assert.equal((await hostStuckHits(env, NOW)).length, 1);
  fake({ live: rows(20) });
  assert.equal((await hostStuckHits(env, NOW)).length, 0);
  assert.deepEqual(await hostStuckHits({} as Env, NOW), [], "沒有設定權杖就不查");
});
