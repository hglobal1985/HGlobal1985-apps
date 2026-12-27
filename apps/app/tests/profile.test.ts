import assert from "node:assert/strict";
import { test } from "node:test";
import type { FormField, FormView, ProfileView } from "@shared/id-api.ts";
import { changedOf, lackOf, levelOf, rowsOf, togetherWith, valuesOf, waitingSay } from "@/features/account/profile/rows.ts";

const field = (key: string, group: FormField["group"], label: string, more: Partial<FormField> = {}): FormField => ({ key, group, label, type: "text", help: null, max: 50, items: null, pool: null, closed: false, canHide: true, who: null, options: null, ...more });
const form = {
  identities: [
    { value: "business", label: "安麗事業經營者", required: ["legal_name", "education_system", "education_center", "rank"] },
    { value: "non_amway", label: "訪客（無安麗會員）", required: ["legal_name"] },
  ],
  blocks: [{ key: "basic", label: "基本資料" }, { key: "amway", label: "安麗資料" }, { key: "education", label: "學歷" }],
  fields: [
    field("legal_name", "basic", "名字", { canHide: false }), field("education_system", "amway", "系統", { type: "system", who: ["business"] }), field("education_center", "amway", "中心", { type: "center", who: ["business"] }),
    field("rank", "amway", "我的獎銜", { type: "rank", who: ["business"] }), field("join_date", "amway", "加入年份", { type: "date", who: ["business"] }), field("university", "education", "大學"), field("university_dept", "education", "大學科系"),
  ],
} as unknown as FormView;
const me = (more: Partial<ProfileView> = {}, fields: ProfileView["fields"] = {}): ProfileView =>
  ({
    identity: "business", missing: [], waiting: [], life: null,
    fields: {
      legal_name: { value: "林示範", text: "林示範", shown: true }, education_system: { value: { id: "s1", text: null }, text: "示範系統", shown: true }, education_center: { value: { id: "c1", text: null }, text: "示範一中心", shown: false },
      rank: { value: null, text: null, shown: true }, join_date: { value: "2015-03-01", text: "2015-03-01", shown: false }, university: { value: null, text: null, shown: true }, university_dept: { value: null, text: null, shown: true }, ...fields,
    },
    ...more,
  }) as ProfileView;

test("一起改的併成一列：系統和中心、學校和科系；公開只開一半的寫「一部分」", () => {
  const rows = rowsOf(form, me(), "amway");
  assert.deepEqual(rows.map((r) => r.label), ["系統和中心", "我的獎銜", "加入年份"]);
  assert.deepEqual([rows[0]!.keys, rows[0]!.text, rows[0]!.shown], [["education_system", "education_center"], "示範系統・示範一中心", "some"]);
  assert.equal(rowsOf(form, me(), "basic")[0]!.shown, null, "名字不能隱藏");
  assert.deepEqual(rowsOf(form, me(), "education").map((r) => [r.key, r.text]), [["university", null]]);
  assert.deepEqual(togetherWith("university_dept"), ["university", "university_dept"]);
});
test("這種身分沒有的欄位不出現；加入年份寫成等級", () => {
  assert.deepEqual(rowsOf(form, me({ identity: "non_amway" }), "amway"), []);
  assert.match(rowsOf(form, me(), "amway")[2]!.text!, /^2015 年（等級 \d+）$/);
  assert.deepEqual([levelOf("2015-03-01", "2026-12-26"), levelOf("2026-05-01", "2026-12-26"), levelOf("2030-01-01", "2026-12-26")], [11, 0, 0]);
});
test("還差哪幾項：照列出來的那一列算，身分還沒選的先選身分", () => {
  assert.deepEqual(lackOf(form, me({ missing: ["education_center", "rank"] })).map((x) => x.label), ["系統和中心", "我的獎銜"]);
  assert.deepEqual(lackOf(form, me({ identity: null, missing: ["legal_name"] })).map((x) => x.key), ["who"]);
  assert.deepEqual(lackOf(form, me()), []);
});
test("只送真的改過的欄位", () => {
  const was = valuesOf(me(), ["legal_name", "education_center", "rank", "university"]);
  assert.deepEqual(changedOf(was, { ...was }), {});
  assert.deepEqual(changedOf(was, { ...was, university: "", education_center: { id: "c1", text: "示範一中心" } }), {}, "空的和沒填一樣；同一個中心只是帶了名字也不算改");
  assert.deepEqual(changedOf(was, { ...was, rank: "Diamond", legal_name: "林大示範" }), { rank: "Diamond", legal_name: "林大示範" });
  assert.deepEqual(changedOf({ job_title: ["講師"] }, { job_title: [] }), { job_title: [] }, "清掉也要送");
});
test("等人確認的寫成一句話", () => {
  assert.equal(waitingSay(form, me()), null);
  const p = me({ waiting: ["center", "rank"] }, { education_center: { value: null, text: null, shown: true, waiting: { text: "示範二中心", since: "" } }, rank: { value: null, text: null, shown: true, waiting: { text: "鑽石", since: "" } } });
  assert.equal(waitingSay(form, p), "中心「示範二中心」、獎銜「鑽石」正在等人確認，好了會通知你");
  assert.equal(rowsOf(form, p, "amway")[0]!.waiting, "示範二中心");
});
