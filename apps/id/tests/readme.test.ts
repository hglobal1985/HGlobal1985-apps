/** README 是寫畫面的人照著接的合約：程式有的路徑都要寫進去，寫了的也一定要真的有。 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { INTERNAL } from "../src/internal.ts";
import { as, world } from "./world.ts";

const WHO = { app: "App", me: "我", anyone: "大家" };
const text = readFileSync(new URL("../README.md", import.meta.url), "utf8");
const listed = new Map([...text.matchAll(/^\| `([a-z][\w-]*\/[\w/-]+)` \| ([^|]+) \|/gm)].map((m) => [m[1]!, m[2]!.trim()]));
test("README 的路徑表和程式一樣：一條不多、一條不少，誰可以叫也一樣", () => {
  assert.deepEqual([...listed.keys()].sort(), Object.keys(INTERNAL).sort());
  for (const [path, who] of listed) assert.equal(who.replace(/（.*）$/, ""), WHO[INTERNAL[path]!.who], path);
});
test("寫明總部、超級管理員的路徑：一般會員都不行，超級管理員的連祕書也不行", async () => {
  const w = await world();
  const [partner, secretary] = [await as(w, "partner"), await as(w, "secretary")];
  for (const [path, who] of listed) {
    if (!/（(總部|超級管理員)）$/.test(who)) continue;
    assert.equal((await partner.ask(path, { ok: "ok" })).status, 403, `${path}：一般會員`);
    if (who.includes("超級管理員")) assert.equal((await secretary.ask(path, { ok: "ok" })).status, 403, `${path}：祕書`);
  }
});
