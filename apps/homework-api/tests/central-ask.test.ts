/**
 * 問會員中心的共用工具（packages/server-shared 的 central-ask、request-scope；繳作業、點餐都在用。串接指令 2026-12-23.1 三、32；杜杜龍 2026-12-23）：
 * 會員中心暫時連不上（5xx、429、逾時）＝「不知道」，不等於沒有權限；查詢照 Retry-After 再問、寫入不自動重送；
 * 模組最外層的變數不放還沒完成的等待。原本放在舊的行動大學測試裡，舊程式收起來以後由這裡顧著。
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createCentralFetch, isUnknown, retryAfterMs } from "../../../packages/server-shared/src/central-ask.ts";
import { createTurns, inBackground, runInRequest } from "../../../packages/server-shared/src/request-scope.ts";

test("5xx、429、逾時是「暫時不知道」；401、403、404、422 與 200 才是答案", () => {
  for (const s of [0, 408, 429, 500, 502, 503, 504, 522, null, undefined]) assert.equal(isUnknown(s), true, String(s));
  for (const s of [200, 204, 400, 401, 403, 404, 409, 422]) assert.equal(isUnknown(s), false, String(s));
});

test("查詢照 Retry-After 的秒數再問，最多三次；會寫入的只送一次", async () => {
  let n = 0;
  let mode: Response | "cut" = new Response("{}", { status: 503, headers: { "retry-after": "1" } });
  const f = createCentralFetch(() => async () => {
    n++;
    if (mode === "cut") throw new Error("斷線");
    return n >= 2 ? new Response("{}", { status: 200 }) : mode.clone();
  });
  const t0 = Date.now();
  assert.equal((await f("https://x/v1/eligibility/context")).status, 200);
  assert.equal(n, 2);
  assert.ok(Date.now() - t0 >= 990, "等滿 1 秒才再問");
  for (const [method, path] of [["PUT", "/v1/me/profile"], ["POST", "/v1/people/import"], ["PATCH", "/v1/me/spouse"], ["DELETE", "/v1/me/identities"]] as const) {
    n = 0;
    assert.equal((await f(`https://x${path}`, { method })).status, 503, `${method} ${path}`);
    assert.equal(n, 1, "可能其實已經寫進去了，不可以自動重送");
  }
  mode = "cut";
  n = 0;
  await assert.rejects(f("https://x/v1/me/delete-account", { method: "POST" }));
  assert.equal(n, 1);
  n = 0;
  mode = new Response("{}", { status: 500 });
  assert.equal((await f("https://x/v1/people/lookup", { method: "POST" })).status, 200, "查名單的 POST 只是查詢，可以再問");
});

test("問得太頻繁（429、Retry-After: 60）：時間到之前同一位會員的同一個網址不再送出；別人、別的網址不受影響", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const sent: string[] = [];
  let limited = true;
  const f = createCentralFetch(() => async (url, init) => {
    sent.push(`${url} ${(init?.headers as Record<string, string>)?.authorization ?? ""}`);
    return limited && url.includes("profile") ? new Response("{}", { status: 429, headers: { "retry-after": "60" } }) : new Response("{}");
  });
  const get = (path: string, who: string) => f(`https://x${path}`, { headers: { authorization: `Bearer ${who}` } });
  assert.equal((await get("/v1/me/profile", "aaa")).status, 429);
  const again = await get("/v1/me/profile", "aaa");
  assert.equal(again.status, 429);
  assert.equal(retryAfterMs(again.headers), 60_000);
  assert.equal(sent.length, 1, "暫停期間沒有再打擾會員中心");
  assert.equal((await get("/v1/me/amway", "aaa")).status, 200);
  assert.equal((await get("/v1/me/profile", "bbb")).status, 429, "別的會員照問");
  assert.equal(sent.length, 3);
  limited = false;
  t.mock.timers.tick(61_000);
  assert.equal((await get("/v1/me/profile", "aaa")).status, 200);
});

test("發起的人中途離開（那個等待永遠不會有結果）：後面的人自己去問，不會一起卡住或失敗", async () => {
  const turn = createTurns(100, 200);
  let ready: string | null = null;
  const peek = () => (ready === null ? undefined : { v: ready });
  void turn("k", peek, () => new Promise<string>(() => undefined)); // 關掉頁面：這個請求的查詢永遠停在這裡
  const t0 = Date.now();
  assert.equal(await turn("k", peek, async () => (ready = "讀好了")), "讀好了");
  assert.ok(Date.now() - t0 < 1000);
  assert.equal(await turn("k", peek, async () => "不會再問"), "讀好了");
});

test("程式最外層的變數不可以放還沒完成的等待（繳作業、點餐的伺服器程式與共用模組）", () => {
  const root = new URL("../../../", import.meta.url).pathname;
  const bad: string[] = [];
  for (const dir of ["apps/homework-api/src", "apps/hglobal-join/src", "packages/server-shared/src"])
    for (const f of readdirSync(root + dir, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".ts")) continue;
      for (const line of readFileSync(`${root}${dir}/${f}`, "utf8").split("\n"))
        // 例外：WeakMap 的鍵是「這個請求自己的 Ctx」，不會給別的請求用到
        if (/^(export )?(let|const|var) \w+\s*(:|=)[^()]*\bPromise</.test(line) && !/new WeakMap<Ctx,/.test(line)) bad.push(`${dir}/${f}: ${line.slice(0, 120)}`);
    }
  assert.deepEqual(bad, [], "請改用 packages/server-shared/src/request-scope.ts 的 createTurns（只放讀好的資料）");
});

test("背景工作：每個請求用自己的 waitUntil，同時進行也不會拿到別人的", async () => {
  const got: string[] = [];
  const one = (name: string, ms: number) =>
    runInRequest(() => void got.push(name), async () => {
      await new Promise((r) => setTimeout(r, ms));
      await inBackground(Promise.resolve());
    });
  await Promise.all([one("a", 20), one("b", 5)]);
  assert.deepEqual(got, ["b", "a"]);
  let done = false;
  await inBackground(new Promise<void>((r) => setTimeout(() => ((done = true), r()), 10)));
  assert.equal(done, true, "沒有背景執行器時當場做完");
});
