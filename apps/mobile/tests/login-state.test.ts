import assert from "node:assert/strict";
import { test } from "node:test";
import { returnFromState, stateWithReturn } from "../src/api/login-state.ts";

const rnd = "a1".repeat(24);
test("換了瀏覽器回來，仍然知道登入前是哪一頁（杜杜龍 2026-12-22）", () => {
  for (const p of ["/line-bind?c=abc123", "/013/1?lesson=x-1&at=5", "/series/%E7%BF%A1%E7%BF%A0", "/course/x?q=a%26b%2Fc"]) {
    const s = stateWithReturn(rnd, p);
    assert.match(s, /^[\w.-]+$/);
    assert.equal(returnFromState(s), p);
  }
  assert.equal(returnFromState(stateWithReturn(rnd, "/series/翡翠")), encodeURI("/series/翡翠"));
});

test("一般登入不多帶東西；站外網址與亂碼一律不理", () => {
  assert.equal(stateWithReturn(rnd, "/me"), rnd);
  assert.equal(stateWithReturn(rnd, "//evil.example"), rnd);
  assert.equal(stateWithReturn(rnd, `/x?${"y".repeat(500)}`), rnd);
  assert.equal(returnFromState(rnd), null);
  assert.equal(returnFromState(null), null);
  assert.equal(returnFromState(`${rnd}.***`), null);
  for (const bad of ["//evil.example", "https://evil.example", "/\\evil", "javascript:alert(1)"]) assert.equal(returnFromState(`${rnd}.${btoa(bad)}`), null);
});
