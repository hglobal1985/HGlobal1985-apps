/**
 * 會員中心串接指令 2026-12-23.1（三、32、檢查清單第 92 項；杜杜龍 2026-12-23）：
 * 會員中心暫時連不上（5xx、429、逾時）＝「不知道」，不等於沒有權限；查詢照 Retry-After 再問、寫入不自動重送；
 * 模組最外層的變數不放還沒完成的等待；2026-12-22 整站每 2 秒重新整理的事故不可以再發生。
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { createCentralFetch, isUnknown, retryAfterMs } from "../../../packages/server-shared/src/central-ask.ts";
import { createTurns, runInRequest } from "../../../packages/server-shared/src/request-scope.ts";
import { setCentralFetch } from "../src/central.ts";
import { requestNeed } from "../src/core/request-need.ts";
import type { Env } from "../src/d1.ts";
import { previewMeta } from "../src/preview.ts";
import { createTestDb } from "./sqlite-d1.ts";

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

test("聊天名冊：發起的請求被取消後，下一個請求照樣讀得到；讀不到就用舊名冊，不可以把中心與會後會清空", async (t) => {
  const { chatDirectory, clearChatDirectory, resetChatDirectory } = await import("../src/core/chat-directory.ts");
  resetChatDirectory();
  const main = createTestDb();
  await main.prepare("INSERT INTO member_profiles (sub, name, avatar) VALUES ('m1', '甲', '')").run();
  let mode: "ok" | "hang" | "down" = "hang";
  const deps = {
    main,
    members: async () => (mode === "hang" ? new Promise<never>(() => undefined) : [{ sub: "m1", name: "甲", avatar: "" }]),
    centers: async () => (mode === "down" ? undefined : new Map([["m1", "新竹"]])),
    uplines: async () => (mode === "down" ? undefined : new Map([["m1", { platinum: null, diamond: null }]])),
    afterMeeting: async () => (mode === "down" ? new Map<string, string | null>() : new Map([["m1", "領導人甲"]])),
  };
  void chatDirectory(deps); // 發起後就離開
  mode = "ok";
  const dir = await chatDirectory(deps);
  assert.equal(dir?.centerOf.get("m1"), "新竹");
  mode = "down";
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() + 20_000 });
  clearChatDirectory(); // 會員按了重新整理，但會員中心這時沒有回答
  const old = await chatDirectory(deps);
  assert.equal(old?.centerOf.get("m1"), "新竹");
  assert.equal(old?.amgOf?.size, 1);
  resetChatDirectory();
});

test("程式最外層的變數不可以放還沒完成的等待（三款 App 的伺服器程式與共用模組）", () => {
  const root = new URL("../../../", import.meta.url).pathname;
  const bad: string[] = [];
  for (const dir of ["apps/launch/src", "apps/homework-api/src", "apps/hglobal-join/src", "packages/server-shared/src"])
    for (const f of readdirSync(root + dir, { recursive: true, encoding: "utf8" })) {
      if (!f.endsWith(".ts")) continue;
      for (const line of readFileSync(`${root}${dir}/${f}`, "utf8").split("\n"))
        // 例外：WeakMap 的鍵是「這個請求自己的 Ctx」，不會給別的請求用到
        if (/^(export )?(let|const|var) \w+\s*(:|=)[^()]*\bPromise</.test(line) && !/new WeakMap<Ctx,/.test(line)) bad.push(`${dir}/${f}: ${line.slice(0, 120)}`);
    }
  assert.deepEqual(bad, [], "請改用 packages/server-shared/src/request-scope.ts 的 createTurns（只放讀好的資料）");
});

test("背景工作：每個請求用自己的 waitUntil，同時進行也不會拿到別人的", async () => {
  const { inBackground } = await import("../../../packages/server-shared/src/request-scope.ts");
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

test("拿會員身分來做什麼：看畫面、看限定內容、看管理資料、執行動作", () => {
  for (const [m, p, need] of [
    ["GET", "/me", "show"],
    ["GET", "/courses/c1", "show"],
    ["GET", "/orders", "content"],
    ["GET", "/courses/c1/lessons/l1/playback", "content"],
    ["GET", "/admin/courses", "manage"],
    ["GET", "/staff-roles/access", "manage"],
    ["POST", "/admin/courses/c9/lessons/order", "act"],
    ["PUT", "/center-info/x", "act"],
    ["POST", "/lessons/l1/like", "show"],
    ["POST", "/courses/c1/lessons/l1/watch", "show"],
    ["POST", "/push/subscribe", "show"],
  ] as const)
    assert.equal(requestNeed(m, p), need, `${m} ${p}`);
});

test("預覽資訊只給真的在預覽模式的人（2026-12-22 整站每 2 秒重新整理的事故）", () => {
  const env = { PREVIEW: "1", PREVIEW_NOTE: "已全部上線" } as unknown as Env;
  const req = (cookie = "") => new Request("https://learn.test/api/v2/version", { headers: cookie ? { cookie } : {} });
  assert.equal(previewMeta(env, req()), null, "一般人就算被分到預覽版本，也當成正式版");
  assert.equal(previewMeta(env, req("hg_preview=")), null);
  assert.equal(previewMeta(env, req("a=b; hg_preview=1"))?.note, "已全部上線");
  assert.equal(previewMeta({} as Env, req("hg_preview=1")), null);
});

test("簡報轉文字：轉太久（504）算這份檔案失敗，兩次就不再試，後面的檔案才輪得到；轉檔伺服器沒回應才不算", async () => {
  const { readDocPages } = await import("../src/core/doc-text.ts");
  const db = createTestDb();
  await db.prepare("INSERT INTO locker_folders (id, owner_sub, name) VALUES ('f1', 'm1', '夾')").run().catch(() => undefined);
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, r2_key, created_at) VALUES ('big', 'm1', 'f1', 'file', '超大簡報.pptx', 'k1', '2026-12-20'), ('small', 'm1', 'f1', 'file', '小簡報.pptx', 'k2', '2026-12-01')").run();
  let status = 504;
  let alive = true;
  const env = {
    DB: db,
    MEDIA: { get: async (k: string) => ({ body: new Response(k).body, size: 2 }) },
    CONVERT: {
      fetch: async (url: string, init?: RequestInit) => {
        if (url.includes("/health")) return new Response("ok", { status: alive ? 200 : 503 });
        const key = await new Response(init?.body as BodyInit).text();
        return key === "k1" ? new Response("{}", { status }) : Response.json({ pages: 1, items: [{ n: 1, text: "你好", imgs: [] }] });
      },
    },
  } as unknown as Env;
  const of = async (id: string) => (await db.prepare("SELECT dtext FROM locker_items WHERE id = ?").bind(id).first<{ dtext: number }>())!.dtext;
  // 轉檔伺服器真的沒回應：不算檔案的錯，這一輪先停
  alive = false;
  status = 502;
  await readDocPages(env, { limit: 2 });
  assert.equal(await of("big"), 0);
  assert.equal(await of("small"), 0);
  alive = true;
  status = 504;
  assert.deepEqual(await readDocPages(env, { limit: 2 }), { done: 1, failed: 1 });
  assert.equal(await of("small"), 1, "後面的檔案輪得到");
  await readDocPages(env, { limit: 2 });
  assert.equal(await of("big"), -2);
  assert.deepEqual(await readDocPages(env, { limit: 2 }), { done: 0, failed: 0 }, "不再重試");
});

test("LINE 收件：會員中心沒有回答時東西先留著稍後再存，不可以回「不符合資格」；明確不符合才不收", async () => {
  const { CentralBusy, destinationOf } = await import("../src/line.ts");
  const db = createTestDb();
  const env: Env = { DB: db, CENTRAL_SERVICE_SECRET: "svc-line" };
  let mode: "down" | "none" | "ok" = "down";
  const central = () =>
    setCentralFetch(async (url, init) => {
      if (url.endsWith("/v1/service/token")) return Response.json({ access_token: "svc-l", expires_in: 300 });
      if (mode === "down") return new Response("{}", { status: 500 });
      const fields = (JSON.parse(String(init?.body ?? "{}")) as { fields?: string[] }).fields ?? [];
      const v: Record<string, unknown> = { rank: mode === "ok" ? "Diamond" : null, legal_name: "王小明", education_center: "新竹" };
      return Response.json({ members: [{ member_id: "m_line", fields: Object.fromEntries(fields.map((f) => [f, v[f] ?? null])), rank_label: mode === "ok" ? "鑽石" : null }], not_found: [] });
    });
  central();
  await assert.rejects(destinationOf(env, db, { member_sub: "m_line" }), CentralBusy);
  mode = "none";
  central();
  const no = await destinationOf(env, db, { member_sub: "m_line" });
  assert.equal(no.owner, null);
  assert.match(no.reason, /開放給/);
  mode = "ok";
  central();
  const yes = await destinationOf(env, db, { member_sub: "m_line" });
  assert.deepEqual([yes.owner, yes.ownerName], ["m_line", "王小明"]);
  // 已經有儲存櫃、會員中心又沒回答：名字與中心不可以被改成空的
  mode = "down";
  central();
  await destinationOf(env, db, { member_sub: "m_line" }).catch(() => undefined);
  assert.equal((await db.prepare("SELECT owner_name AS n FROM lockers WHERE owner_sub = 'm_line'").first<{ n: string }>())?.n, "王小明");
  setCentralFetch(fetch);
});

test("寄信：會員中心沒有回答聯絡信箱時，信留到下次再寄（不算已寄）；不會重複寄", async () => {
  const { flushEmails } = await import("../src/email.ts");
  const db = createTestDb();
  const sent: string[] = [];
  const env = { DB: db, CENTRAL_SERVICE_SECRET: "svc-mail", EMAIL_FROM: "noreply@mail.example.test", EMAIL: { send: async (m: { to: string }) => void sent.push(m.to) } } as unknown as Env;
  await db.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, created_at) VALUES ('n1', 'm_mail', 'order', '課程已開通', '內容', '/orders/1', ?)").bind(new Date().toISOString()).run();
  let down = true;
  setCentralFetch(async (url) => {
    if (url.endsWith("/v1/service/token")) return Response.json({ access_token: "svc-m", expires_in: 300 });
    if (down) return new Response("{}", { status: 500 });
    return Response.json({ contacts: [{ member_id: "m_mail", email: "a@example.com" }] });
  });
  const mark = async () => (await db.prepare("SELECT emailed_at AS e FROM notifications WHERE id = 'n1'").first<{ e: string | null }>())!.e;
  const later = (min: number) => flushEmails(env, Date.now() + min * 60_000); // 等 10 分鐘還沒看才寄
  await later(11);
  assert.deepEqual([sent.length, await mark()], [0, null]);
  down = false;
  await later(12);
  await later(13);
  assert.deepEqual(sent, ["a@example.com"]);
  assert.ok(await mark());
  setCentralFetch(fetch);
});
