// 行動大學搜尋的純函式測試（2026-12-04 架構健康檢查）：打錯字、關聯詞、日期寫法改壞了會在這裡被抓到。
import { test } from "node:test";
import assert from "node:assert/strict";
import { approxIncludes, dateForms, withSynonyms } from "../src/features/courses/course-search.ts";

test("模糊比對：差一個字也找得到，差太多就不算", () => {
  assert.equal(approxIncludes("益之源淨水器", "益支源", 1), true);
  assert.equal(approxIncludes("益之源淨水器", "益支源", 0), false);
  assert.equal(approxIncludes("營養補充", "", 0), true);
  assert.equal(approxIncludes("營養補充", "表揚大會", 1), false);
});

test("日期：常見寫法都產生得出來，格式不對回空陣列", () => {
  const f = dateForms("2026-11-03");
  for (const x of ["2026/11/3", "11/3", "11月3日", "2026年11月3日", "20261103"]) assert.ok(f.includes(x), x);
  assert.deepEqual(dateForms(null), []);
  assert.deepEqual(dateForms("11/3"), []);
});

test("關聯詞：同組的其他詞會補進搜尋文字；單字不當觸發條件", () => {
  const add = withSynonyms([["王老師", "王儷凱"], ["水", "淨水器"]]);
  assert.ok(add("王老師的課").includes("王儷凱"));
  assert.equal(add("喝水的習慣"), "喝水的習慣");
  assert.equal(withSynonyms([])("abc"), "abc");
});
