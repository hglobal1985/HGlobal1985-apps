/** 網址對到統計用的哪一種頁。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { At } from "../../../packages/shared/src/boot.ts";
import { pageOf } from "../src/features/stats/page-of.ts";

const at = (kind: At["kind"], id = ""): At => ({ kind, id, to: null, first: [] }) as unknown as At;
test("固定的頁看網址就知道；私人的編號不記", () => {
  for (const [path, want] of [
    ["/", ["reels", ""]], ["/home", ["home", ""]], ["/find", ["find", ""]], ["/me", ["me", ""]], ["/me/orders/ORD-1", ["me/orders", ""]], ["/chat/abc", ["chat", ""]],
    ["/admin/cost", ["admin", "/admin/cost"]], ["/recipes", ["recipes", ""]], ["/recipes/r-1", ["recipe", "r-1"]], ["/files", ["files", ""]], ["/reel/x", ["reels", ""]],
  ] as const) assert.deepEqual(pageOf(path, "", undefined), want, path);
});
test("短網址要等伺服器說是什麼；找不到的、要選一位的不記", () => {
  assert.equal(pageOf("/013", "?5", undefined), null);
  assert.deepEqual(pageOf("/013", "?5", at("course", "c-1")), ["course", "c-1"]);
  assert.deepEqual(pageOf("/u40", "", at("series", "s-1")), ["series", "s-1"]);
  assert.equal(pageOf("/nothing", "", at("none")), undefined);
  assert.equal(pageOf("/TW123", "", at("pick")), undefined);
});
