/** 短影音播放核心的封存：改過核心、改過畫面沒考試，都不可以上線（smooth/seal.ts）。 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { CORE, ROOT, around, book, changed, prints, whyNot } from "../smooth/seal.ts";
import { below } from "../smooth/limits.ts";

test("播放核心和封存的一樣，現在的畫面也考過順不順", () => {
  assert.equal(whyNot(), null);
});
test("核心差一個字就擋下來，說是哪一個檔、怎麼換回去；畫面改過沒考也擋；兩樣都對才放行", () => {
  const b = book();
  const now = prints();
  const f = CORE[3]!;
  assert.deepEqual(changed(b, { ...now, [f]: "別的" }), [f]);
  const words = whyNot(b, { ...now, [f]: "別的" })!;
  assert.ok(words.includes(f) && words.includes("--restore"));
  assert.match(whyNot(b, now, "改過的畫面")!, /還沒考過/);
  assert.equal(whyNot(b, now, around()), null);
});
test("封存的檔案都在；每一次封存都寫了真機的結果；考試的標準算得對", () => {
  for (const f of CORE) assert.ok(existsSync(join(ROOT, f)), f);
  for (const s of book().封存) assert.ok(s.真機.length >= 10 && Object.keys(s.檔案).length >= 10);
  assert.deepEqual(below(book().封存[0]!.成績), []);
  assert.equal(below({ ...book().封存[0]!.成績, 變靜音: 1, 最久: 9999 }).length, 2);
});
test("說明書上的每一個數字都和程式一樣", () => {
  const text = readFileSync(join(ROOT, "docs/new/短影音播放器說明書.md"), "utf8");
  const list = [...text.matchAll(/^\| `(\w+)` \| `([^`]+)` \| `([^`]+)` \|/gm)];
  assert.ok(list.length >= 19);
  for (const [, name, value, file] of list) assert.ok(new RegExp(`const ${name} = ${value!.replace(/[[\]]/g, "\\$&")}( as const)?;`).test(readFileSync(join(ROOT, "apps/app/stage/run", file!), "utf8")), `${name} 不是 ${value}`);
});
