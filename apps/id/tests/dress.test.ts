/** 登入頁跟著節日佈景換（佈景第⑱樣）：登入永遠最重要，問不到就照平常的，內容和按鈕一個字都不變。 */
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { SITES } from "../../../packages/shared/src/sites.ts";
import { stripMeta } from "../../../packages/skins/strip.ts";
import { dressed, forgetSkin } from "../src/lib/dress.ts";
import { page } from "../src/lib/page.ts";
import { type World, world } from "./world.ts";

beforeEach(forgetSkin);
const XMAS = { now: { skin: "xmas", to: "2026-12-31T16:00:00.000Z" } };
/** 行動大學怎麼回答；asked＝被問了幾次。 */
function learn(w: World, answer: () => Response | Promise<Response>) {
  const was = w.deps.fetch;
  const seen = { asked: 0 };
  w.deps.fetch = ((url: string, init?: RequestInit) => (String(url) === `${SITES.learn}/api/v3/skins/now` ? (seen.asked++, Promise.resolve().then(answer)) : was(url, init))) as typeof fetch;
  return seen;
}
const main = (html: string): string => /<main[\s\S]*<\/main>/.exec(html)![0];

test("過節時登入頁換成那一款，按鈕和字不變；五分鐘內不重複問", async () => {
  const w = await world();
  const plain = await (await w.open("/login")).text();
  forgetSkin();
  const seen = learn(w, () => Response.json(XMAS));
  const res = await w.open("/login");
  const html = await res.text();
  assert.match(html, /x-sleigh/);
  assert.equal(main(html), main(plain));
  assert.ok(plain.includes(stripMeta("classic")) && html.includes(stripMeta("xmas")) && !html.includes(stripMeta("classic")), "手機最上面那一條也跟著換");
  // 這裡不准在標籤裡直接寫樣式：寫了瀏覽器會整個不理。
  assert.ok(!/<[^>]+ style="/.test(html));
  const nonce = /style-src 'nonce-([\w-]+)'/.exec(res.headers.get("content-security-policy")!)![1]!;
  assert.equal(html.split(`<style nonce="${nonce}">`).length, 3);
  await w.open("/login");
  assert.equal(seen.asked, 1);
  // 過了最後一刻自己換回來，不用等下一次問。
  w.clock.tick(8 * 86_400);
  assert.ok(!(await (await w.open("/login")).text()).includes("x-sleigh"));
});
test("沒有過節、行動大學沒有回答、回答看不懂：照平常的樣子，一樣打得開", async () => {
  for (const answer of [() => Response.json({ now: null }), () => Response.json({ now: { skin: "nothing" } }), () => new Response("busy", { status: 503 }), () => Promise.reject(new Error("連不上"))]) {
    forgetSkin();
    const w = await world();
    learn(w, answer);
    const res = await w.open("/login");
    assert.equal(res.status, 200);
    assert.ok(!(await res.text()).includes("x-sleigh"));
  }
});
test("不是網頁的（轉址、給程式的回答）不問也不等；登入記號原封不動", async () => {
  const w = await world();
  const seen = learn(w, () => Response.json(XMAS));
  assert.equal((await w.open("/my")).status, 302);
  await w.open("/version");
  assert.equal(seen.asked, 0);
  const res = await dressed(w.ctx(), page({ title: "一", body: "<h1>一</h1>", cookies: ["a=1; Path=/", "b=2; Path=/"], status: 403 }));
  assert.deepEqual([res.status, res.headers.getSetCookie().length], [403, 2]);
  // 緊急頁是管理用的，不換。
  assert.ok(!(await (await w.open("/emergency")).text()).includes("x-sleigh"));
});
test("試用佈景：網址帶 ?skin= 的這一頁換成那一款，別人照平常；亂打的當作沒有", async () => {
  const w = await world();
  learn(w, () => Response.json({ now: null }));
  const html = async (path: string) => (await w.open(path)).text();
  assert.ok((await html("/login?skin=xmas")).includes("x-sleigh"));
  assert.ok(!(await html("/login")).includes("x-sleigh"));
  assert.ok(!(await html("/login?skin=nothing")).includes("x-sleigh"));
});
