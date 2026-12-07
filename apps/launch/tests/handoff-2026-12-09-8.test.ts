import assert from "node:assert/strict";
import { test } from "node:test";
import { centralSuggest, setCentralFetch, suggestPoolOf } from "../src/central.ts";

// 串接指令 2026-12-09.8（檢查清單 60）：建議清單照 field-definitions 的 suggest 呼叫，不寫死 pool=after_meeting_group。
const ok = (b: unknown) => new Response(JSON.stringify(b), { status: 200 });

test("suggestPoolOf：用欄位定義的 suggest；沒有或格式不對就用欄位名稱", () => {
  const defs = { fields: [{ key: "after_meeting_group", suggest: "upline_platinum" }, { key: "upline_diamond", suggest: "upline_diamond" }, { key: "x", suggest: "壞掉的值" }] };
  assert.equal(suggestPoolOf(defs, "after_meeting_group"), "upline_platinum");
  assert.equal(suggestPoolOf(defs, "upline_diamond"), "upline_diamond");
  assert.equal(suggestPoolOf(defs, "x"), "x");
  assert.equal(suggestPoolOf(undefined, "upline_platinum"), "upline_platinum");
});

test("會後會小組的建議清單向中央要的是 suggest 指定的詞庫（上手白金）", async () => {
  const calls: string[] = [];
  setCentralFetch(async (url) => {
    const u = String(url);
    calls.push(u);
    if (u.includes("/v1/amway/field-definitions")) return ok({ fields: [{ key: "after_meeting_group", label: "會後會小組白金領導人", suggest: "upline_platinum" }] });
    if (u.includes("/v1/vocab/suggestions")) return ok({ suggestions: ["王小明"] });
    return new Response("{}", { status: 404 });
  });
  assert.deepEqual(await centralSuggest("tok", "after_meeting_group", ""), ["王小明"]);
  const v = calls.find((c) => c.includes("/v1/vocab/suggestions"))!;
  assert.ok(v.includes("pool=upline_platinum"), v);
  assert.ok(!calls.some((c) => c.includes("pool=after_meeting_group")));
});
