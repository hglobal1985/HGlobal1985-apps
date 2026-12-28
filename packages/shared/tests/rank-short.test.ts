import assert from "node:assert/strict";
import { test } from "node:test";
import { shortRank } from "../src/rank-short.ts";

test("獎銜簡稱：執行專才鑽石→EDC、創辦人→F.、全球獎銜→GAR.（杜杜龍 2026-12-28）", () => {
  assert.equal(shortRank("創辦人白金"), "F.白金");
  assert.equal(shortRank("執行專才鑽石"), "EDC");
  assert.equal(shortRank("全球獎銜創辦人執行專才鑽石"), "GAR.F.EDC");
  assert.equal(shortRank("全球獎銜 皇冠"), "GAR.皇冠");
  assert.equal(shortRank("翡翠"), "翡翠");
});
