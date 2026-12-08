import assert from "node:assert/strict";
import { test } from "node:test";
import { logCentralTiming, lookupSharerRank, lookupSharerTitle, prefetchMemberFields, setCentralFetch } from "../src/central.ts";

// 串接指令 2026-12-09.9（檢查清單 61）：同一批會員的欄位合成一次 members/lookup；有欄位沒授權（整批 403）時退回每個欄位各查一次；
// 回應的 Server-Timing 只記數字進伺服器紀錄。
const ISS = "https://id.hglobal1985.com";
const ok = (b: unknown, status = 200, headers: Record<string, string> = {}) => new Response(JSON.stringify(b), { status, headers });

test("一次讀多個欄位：獎銜與頭銜合成一次呼叫", async () => {
  const calls: string[][] = [];
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "t61a", expires_in: 600 });
    const b = JSON.parse(String(init?.body)) as { member_ids: string[]; fields: string[] };
    calls.push(b.fields);
    return ok({ members: b.member_ids.map((id) => ({ member_id: id, rank_label: "鑽石", fields: { job_title: ["主講"] } })) }, 200, { "server-timing": "app;dur=41" });
  });
  await prefetchMemberFields("s61a", ["m61_1", "m61_2"], ["rank", "job_title"]);
  assert.deepEqual(calls, [["rank", "job_title"]]);
  assert.equal((await lookupSharerRank("s61a", "m61_2"))?.rankLabel, "鑽石");
  assert.equal(await lookupSharerTitle("s61a", "m61_1"), "主講");
  assert.equal(calls.length, 1, "預先讀過就不再呼叫");
});

test("有欄位沒授權（整批 403）：退回每個欄位各查一次，有授權的照常顯示", async () => {
  const calls: string[][] = [];
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "");
    if (path === "/v1/service/token") return ok({ access_token: "t61b", expires_in: 600 });
    const b = JSON.parse(String(init?.body)) as { member_ids: string[]; fields: string[] };
    calls.push(b.fields);
    if (b.fields.includes("job_title")) return ok({ error: { code: "field_not_allowed", details: { fields: ["job_title"] } } }, 403);
    return ok({ members: b.member_ids.map((id) => ({ member_id: id, rank_label: "翡翠" })) });
  });
  await prefetchMemberFields("s61b", ["m61_3"], ["rank", "job_title"]);
  assert.deepEqual(calls[0], ["rank", "job_title"]);
  assert.equal(calls.length, 3, "合成的那次被拒，再各查一次");
  assert.equal((await lookupSharerRank("s61b", "m61_3"))?.rankLabel, "翡翠");
});

test("Server-Timing 只記數字：中央處理毫秒與 cold", () => {
  const lines: string[] = [];
  const orig = console.log;
  console.log = (s: string) => void lines.push(s);
  try {
    logCentralTiming("members/lookup", 180, "app;dur=42, cold");
    logCentralTiming("members/lookup", 90, null);
  } finally {
    console.log = orig;
  }
  assert.deepEqual(lines, ["central-timing members/lookup total=180 central=42 cold", "central-timing members/lookup total=90 central=?"]);
});
