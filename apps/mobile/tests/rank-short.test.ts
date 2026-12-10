import assert from "node:assert/strict";
import { test } from "node:test";
import { rankWithShort, shortRank } from "../src/features/rank-short.ts";

test("教材列獎銜簡稱：創辦人→F.、執行專才鑽石→EDC（杜杜龍 2026-12-10）", () => {
  assert.equal(shortRank("創辦人鑽石"), "F.鑽石");
  assert.equal(shortRank("執行專才鑽石"), "EDC");
  assert.equal(shortRank("創辦人執行專才鑽石"), "F.EDC");
  assert.equal(shortRank("雙鑽石"), "雙鑽石");
});

test("全球獎銜→GAR（杜杜龍 2026-12-10）", () => {
  assert.equal(shortRank("全球獎銜雙鑽石"), "GAR 雙鑽石");
  assert.equal(shortRank("全球獎銜創辦人執行專才鑽石"), "GAR F.EDC");
  assert.equal(shortRank("全球獎銜創辦人皇冠大使"), "GAR F.皇冠大使");
  assert.equal(rankWithShort("全球獎銜皇冠"), "全球獎銜皇冠（GAR 皇冠）");
  assert.equal(rankWithShort("鑽石"), "鑽石");
});
