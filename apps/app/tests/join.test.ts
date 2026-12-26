/** 第一次填資料：先放什麼、還缺什麼、送出什麼。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormView, ProfileView } from "../../../packages/shared/src/id-api.ts";
import { askedFields, firstValues, lacking, packDraft, payload, readDraft } from "../src/features/account/join/draft.ts";

const form = {
  identities: [{ value: "business", label: "", required: ["legal_name", "education_system", "education_center", "rank", "upline_platinum"] }, { value: "consumer", label: "", required: ["legal_name"] }],
  systems: [{ id: "s1", name: "寰宇", ours: true }, { id: "s2", name: "別的", ours: false }], answers: { none: "無", unknown: "不知道" },
  fields: ["legal_name", "motto", "education_system", "education_center", "rank", "upline_platinum"].map((key) => ({ key })),
} as unknown as FormView;
const person = (fields: Record<string, unknown>, identity: string | null = null) => ({ identity, fields: Object.fromEntries(Object.entries(fields).map(([k, value]) => [k, { value }])) }) as unknown as ProfileView;

test("先放什麼：寰宇當預設 → 邀請的人帶來的 → 以前填的 → 上次填到一半的", () => {
  const invite = { identity: "business" as const, fields: { education_center: { id: "c1", text: "一" }, upline_platinum: { id: "u1", text: "王" }, legal_name: "卡片上的名字" } };
  const d = firstValues(form, person({ legal_name: "以前的名字", rank: null, upline_platinum: null }), { identity: null, values: { rank: "Ruby", upline_platinum: { id: null, text: "李" } } }, invite);
  assert.deepEqual(d, { identity: "business", values: { education_system: { id: "s1", text: "寰宇" }, education_center: { id: "c1", text: "一" }, legal_name: "以前的名字", rank: "Ruby", upline_platinum: { id: null, text: "李" } } });
  assert.equal(firstValues(form, person({}, "consumer"), null, invite).identity, "consumer");
});
test("還缺什麼：等審核的算填了、別的系統不用中心；一般會員只要名字", () => {
  assert.deepEqual(lacking(form, { identity: null, values: {} }), ["identity", "legal_name"]);
  const d = { identity: "business" as const, values: { legal_name: "王", education_system: { id: "s1", text: "寰宇" }, upline_platinum: { id: null, text: " " } } };
  assert.deepEqual(lacking(form, d, ["rank"]), ["education_center", "upline_platinum"]);
  assert.deepEqual(lacking(form, { ...d, values: { ...d.values, education_system: { id: "s2", text: "別的" } } }, ["rank"]), ["upline_platinum"]);
  assert.deepEqual(lacking(form, { ...d, values: { ...d.values, education_system: { id: null, text: "不知道" } } }, ["rank"]), ["education_center", "upline_platinum"]);
  assert.deepEqual(lacking(form, { identity: "consumer", values: { legal_name: "王" } }), []);
  assert.deepEqual(askedFields(form, "business").map((f) => f.key), ["education_system", "education_center", "rank", "upline_platinum"]);
});
test("送出什麼：這種身分沒問的不送、沒有值的不送（送空的會把以前的清掉）", () => {
  const values = { legal_name: "王", education_system: { id: "s2", text: "別的" }, education_center: { id: "c1", text: "一" }, rank: "", app_referral: "friend", motto: "不問的" };
  assert.deepEqual(payload(form, { identity: "business", values }).fields, { legal_name: "王", education_system: { id: "s2", text: "別的" }, app_referral: "friend" });
  assert.deepEqual(payload(form, { identity: "consumer", values }).fields, { legal_name: "王", app_referral: "friend" });
});
test("填到一半的留七天；看不懂的當成沒有", () => {
  const d = { identity: "consumer" as const, values: { legal_name: "王" } };
  const json = packDraft(d, 1000);
  assert.deepEqual(readDraft(json, 1000 + 6 * 86_400_000), d);
  assert.equal(readDraft(json, 1000 + 8 * 86_400_000), null);
  for (const bad of [null, "", "{", "[]", "3"]) assert.equal(readDraft(bad, 0), null);
});
