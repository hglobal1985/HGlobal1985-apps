import assert from "node:assert/strict";
import { test } from "node:test";
import { couplePartner } from "../src/central-lookups.ts";

test("找出另一位：暱稱或真實姓名其中一個相同就去掉", () => {
  assert.equal(couplePartner("李宜錚&馬文修", ["馬文修", "Matte"]), "李宜錚");
  assert.equal(couplePartner("Ruby&陳維德", ["陳維德"]), "Ruby");
  assert.equal(couplePartner("ＲＵＢＹ&陳維德", ["ruby"]), "陳維德");
});
test("分不出來回 null", () => {
  assert.equal(couplePartner("大明&小美", ["王大明"]), null);
  assert.equal(couplePartner("王大明", ["王大明"]), null);
});
