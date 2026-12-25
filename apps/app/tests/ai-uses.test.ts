import assert from "node:assert/strict";
import { test } from "node:test";
import { isOwn, numAt, setAt } from "@/features/admin/ai-uses/rules.ts";
import { type AiUseRule, ruleAt } from "@shared/ai.ts";

const ranks = ["none", "r9", "r21", "gold", "plat", "dia"].map((code) => ({ code, name: code }));
const steps = ranks.map((r, i) => ({ code: r.code, level: i * 10 }));
const rule: AiUseRule = { ranks: { "*": 1, plat: 5 }, others: 0, guest: 0, perYear: 0 };
const all = (r: AiUseRule) => ranks.map((_, i) => numAt(r, ranks, i));

test("沒有另外填的跟低一級一樣；和伺服器算的一模一樣", () => {
  assert.deepEqual(all(rule), [1, 1, 1, 1, 5, 5]);
  const r = { ...rule, ranks: { ...rule.ranks, r21: 0, dia: 9 } };
  assert.deepEqual(all(r), [1, 1, 0, 0, 5, 9]);
  assert.deepEqual(all(r), steps.map((s) => ruleAt(r, s.level, steps)));
});
test("改一級：往上沒有另外填的跟著變，另外填過的不動", () => {
  assert.deepEqual(all(setAt(rule, ranks, 1, 3)), [1, 3, 3, 3, 5, 5]);
  assert.deepEqual(all(setAt(rule, ranks, 0, 2)), [2, 2, 2, 2, 5, 5]);
});
test("改成和低一級一樣＝當成沒有另外填；最低那一級永遠是自己的", () => {
  const back = setAt(rule, ranks, 4, 1);
  assert.equal("plat" in back.ranks, false);
  assert.equal(isOwn(back, ranks, 4), false);
  assert.equal(isOwn(rule, ranks, 0), true);
});
test("最低那一級另外寫過代碼的，改了以後不會有兩個數字打架", () => {
  const odd = { ...rule, ranks: { "*": 1, none: 4 } };
  assert.equal(numAt(odd, ranks, 0), 4);
  const next = setAt(odd, ranks, 0, 2);
  assert.deepEqual(next.ranks, { "*": 2 });
  assert.equal(numAt(next, ranks, 5), 2);
});
