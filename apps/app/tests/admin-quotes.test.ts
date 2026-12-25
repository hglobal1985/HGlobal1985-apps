/** 一次貼很多句金句（features/admin/quotes/lines.ts）。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { linesOf } from "@/features/admin/quotes/lines.ts";

test("一行一句：編號、項目符號、前後的引號拿掉；空行和重複的不加", () => {
  assert.deepEqual(linesOf("1. 學習是最好的投資\n\n・「每天進步一點點」\n每天 進步一點點\n2、已經有的\n", ["已經有的"]), ["學習是最好的投資", "每天進步一點點"]);
  assert.deepEqual(linesOf("  \n", []), []);
  assert.equal(linesOf("字".repeat(300), [])[0]!.length, 120);
});
