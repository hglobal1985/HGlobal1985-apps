import assert from "node:assert/strict";
import { test } from "node:test";
import {
  glossaryFix,
  glossaryHint,
  glossaryRules,
  parseGlossaryLines,
  splitAliases,
} from "../src/contract/glossary.ts";
import {
  deleteGlossary,
  glossaryFixer,
  glossaryPrompt,
  importGlossary,
  listGlossary,
  saveGlossary,
} from "../src/core/glossary.ts";
import { createTestDb } from "./sqlite-d1.ts";

test("詞庫替換：錯字換成標準寫法；已經是標準寫法不重複換；英文要整個字；太短的錯字不收", () => {
  const rules = glossaryRules([
    { term: "紐崔萊", aliases: ["紐崔", "牛翠萊", "紐"] },
    { term: "益之源", aliases: ["易之源", "益之元"] },
    { term: "XS", aliases: ["xs飲料", "ex s"] },
    { term: "Omega-3", aliases: ["omega 3", "歐米茄三"] },
  ]);
  assert.ok(!rules.some(([a]) => a === "紐"), "一個字的錯字不收");
  assert.equal(
    glossaryFix("今天介紹牛翠萊和易之源淨水器", rules),
    "今天介紹紐崔萊和益之源淨水器",
  );
  assert.equal(glossaryFix("紐崔萊的紐崔產品", rules), "紐崔萊的紐崔萊產品");
  assert.equal(
    glossaryFix("補充 omega 3 和歐米茄三", rules),
    "補充 Omega-3 和Omega-3",
  );
  assert.equal(
    glossaryFix("complex sample", rules),
    "complex sample",
    "ex s 夾在英文字中間不換",
  );
  assert.equal(glossaryFix("沒有相關的字", rules), "沒有相關的字");
  assert.equal(glossaryFix("", rules), "");
});

test("詞庫輸入：頓號逗號換行都能拆；整批貼上一行一個；提示有長度上限", () => {
  assert.deepEqual(splitAliases("甲乙、丙丁,戊己\n甲乙"), [
    "甲乙",
    "丙丁",
    "戊己",
  ]);
  assert.deepEqual(
    parseGlossaryLines("紐崔萊=牛翠萊、紐翠萊\n益之源\n紐崔萊＝紐催萊"),
    [
      { term: "紐崔萊", aliases: ["牛翠萊", "紐翠萊", "紐催萊"] },
      { term: "益之源", aliases: [] },
    ],
  );
  const hint = glossaryHint(
    [
      { term: "甲".repeat(100), hint: true },
      { term: "不提示", hint: false },
      { term: "乙".repeat(100), hint: true },
    ],
    180,
  );
  assert.equal(hint, "甲".repeat(100));
});

test("詞庫存取：新增、整批貼上併進原本那一條、修改、刪除；顯示用的函式與提示跟著變", async () => {
  const db = createTestDb();
  const a = await saveGlossary(
    db,
    "",
    { term: "紐崔萊", aliases: "牛翠萊", kind: "brand" },
    "u1",
  );
  assert.equal(a.kind, "brand");
  assert.equal(
    await importGlossary(db, "紐崔萊=紐翠萊\n雅芝=雅姿、亞芝", "brand", "u1"),
    2,
  );
  const list = await listGlossary(db, true);
  assert.equal(list.length, 2);
  assert.deepEqual(list.find((x) => x.term === "紐崔萊")!.aliases, [
    "牛翠萊",
    "紐翠萊",
  ]);
  assert.equal((await glossaryFixer(db))("牛翠萊和亞芝"), "紐崔萊和雅芝");
  assert.ok((await glossaryPrompt(db)).includes("紐崔萊"));
  await assert.rejects(
    () => saveGlossary(db, a.id, { term: "雅芝" }, "u1"),
    /已經在詞庫裡/,
  );
  await saveGlossary(
    db,
    a.id,
    { term: "紐崔萊", aliases: [], hint: false },
    "u1",
  );
  assert.equal((await glossaryFixer(db))("牛翠萊"), "牛翠萊");
  assert.ok(!(await glossaryPrompt(db)).includes("紐崔萊"));
  await deleteGlossary(db, a.id);
  assert.equal((await listGlossary(db, true)).length, 1);
});

import { neededParts } from "../src/core/media-tr.ts";
test("同一支影片切成章節：只轉章節用到的分鐘", () => {
  // 前三個教材共用一支 110 分鐘的影片：962～2253、2253～3625、3648～6051 秒
  const need = neededParts(
    [
      { start: 962.452, end: 2253.1 },
      { start: 2253.685, end: 3625.282 },
      { start: 3648.079, end: 6051 },
    ],
    110,
  );
  assert.ok(need);
  assert.equal(Math.min(...need!), 16);
  assert.equal(Math.max(...need!), 100);
  assert.equal(need!.size, 85);
  // 有一個教材整支播放 → 整支都轉
  assert.equal(
    neededParts(
      [
        { start: 100, end: 200 },
        { start: null, end: null },
      ],
      50,
    ),
    null,
  );
  // 只設開始 → 轉到結尾
  assert.equal(neededParts([{ start: 600, end: null }], 20)!.size, 10);
});
