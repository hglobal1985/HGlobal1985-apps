/** README 是寫畫面的人照著接的合約：程式有的路徑都要寫進去，寫了的也一定要真的有。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { INTERNAL } from "../src/internal.ts";

const WHO = { app: "App", me: "我", anyone: "大家" };
test("README 的路徑表和程式一樣：一條不多、一條不少，誰可以叫也一樣", () => {
  const text = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const listed = new Map([...text.matchAll(/^\| `([a-z][\w-]*\/[\w/-]+)` \| ([^|]+) \|/gm)].map((m) => [m[1]!, m[2]!.trim()]));
  assert.deepEqual([...listed.keys()].sort(), Object.keys(INTERNAL).sort());
  for (const [path, who] of listed) assert.equal(who, WHO[INTERNAL[path]!.who], path);
});
