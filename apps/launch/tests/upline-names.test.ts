import assert from "node:assert/strict";
import { test } from "node:test";
import { splitUplineNames } from "../src/core/sharers.ts";

// 會員填的上手白金／上手鑽石拆成名字（杜杜龍 2026-12-12：上手名字也列入分享者與會員綁定的自動比對）。
test("上手欄位拆成名字：拆夫妻、去掉結尾獎銜", () => {
  const sf = ["皇冠大使", "執行專才鑽石", "鑽石", "白金", "老師", "大使", "皇冠"].sort((a, b) => b.length - a.length);
  assert.deepEqual(splitUplineNames("王儷凱皇冠大使", sf), ["王儷凱"]);
  assert.deepEqual(splitUplineNames("湯惠榮", sf), ["湯惠榮"]);
  assert.deepEqual(splitUplineNames("陳泰榮、林美華", sf), ["陳泰榮", "林美華"]);
  assert.deepEqual(splitUplineNames("陳泰榮 執行專才鑽石", sf), ["陳泰榮"]);
  assert.deepEqual(splitUplineNames("李大明&王小美白金", sf), ["李大明", "王小美"]);
  assert.deepEqual(splitUplineNames("", sf), []);
  assert.deepEqual(splitUplineNames("A", sf), [], "一個字不算名字");
});
