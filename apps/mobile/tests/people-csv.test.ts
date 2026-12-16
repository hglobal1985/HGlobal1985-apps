// 人名簿試算表匯出、匯入（杜杜龍 2026-12-16）。
import { test } from "node:test";
import assert from "node:assert/strict";
import { readPeopleCsv, toPeopleCsv } from "../src/features/people-book/csv.ts";

test("匯出再匯入：引號、逗號、換行都不會亂", () => {
  const csv = toPeopleCsv([{ name: "王小明", aliases: "王曉明、Ming", title: "講師,顧問", nonAmway: "是" }, { name: '陳"阿"華', legal: "陳華\n第二行" }]);
  assert.ok(csv.startsWith("﻿名字,"));
  const r = readPeopleCsv(csv)!;
  assert.deepEqual(r.rows, [{ name: "王小明", aliases: "王曉明、Ming", title: "講師,顧問", nonAmway: "是" }, { name: '陳"阿"華', legal: "陳華\n第二行" }]);
});

test("匯入：欄位順序不拘、空白不送、沒名字的列略過、認不得的欄位列出來", () => {
  const r = readPeopleCsv("職稱, 名字 ,備註\n講師,李佩蓉,x\n,,\n顧問,,y\n")!;
  assert.deepEqual(r.rows, [{ title: "講師", name: "李佩蓉" }]);
  assert.deepEqual(r.unknown, ["備註"]);
});

test("匯入：沒有「名字」欄就不能用", () => {
  assert.equal(readPeopleCsv("職稱\n講師\n"), null);
});
