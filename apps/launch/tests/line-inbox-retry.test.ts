import assert from "node:assert/strict";
import { test } from "node:test";
import { lookupSharerRank, setCentralFetch } from "../src/central.ts";
import { clearFounderMemo } from "../src/core/founder.ts";
import { clearQuotaMemo } from "../src/core/locker-quota.ts";
import { finishLockerUpload } from "../src/core/locker.ts";
import type { D1Database, Env } from "../src/d1.ts";
import { batchReplyText, cleanLineInbox, processLineInbox, setLineFetch } from "../src/line.ts";
import { loadConfig, saveConfig } from "../src/ui-config.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 2026-12-25：LINE 收件匣的重試。以前暫時失敗的會在同一輪馬上再試，幾秒鐘就把 6 次用完、標成失敗；
// 現在同一則一輪最多試一次，會員中心沒有回答不算失敗次數（最多等 1 天）。
const ISS = "https://id.hglobal1985.com";
type Lookup = { member_ids: string[]; fields: string[] };
/** 假的會員中心：silent 回 true 的那一次查詢＝沒有回答（503）。 */
function central(silent: (q: Lookup) => boolean): void {
  clearQuotaMemo();
  clearFounderMemo();
  setCentralFetch(async (url, init) => {
    const path = url.replace(ISS, "").split("?")[0];
    if (path === "/v1/service/token") return Response.json({ access_token: `svc-${Math.random()}`, expires_in: 600 });
    if (path !== "/v1/apps/learn/members/lookup") return Response.json({ error: { code: "not_found" } }, { status: 404 });
    const q = JSON.parse(String(init?.body)) as Lookup;
    if (silent(q)) return Response.json({ error: { code: "internal" } }, { status: 503 });
    const all: Record<string, unknown> = { rank: "Platinum", join_date: "2020-01-01", legal_name: "王小明", education_center: "新竹" };
    return Response.json({ members: q.member_ids.map((id) => ({ member_id: id, rank_label: "白金", fields: Object.fromEntries(q.fields.map((f) => [f, all[f] ?? null])) })), not_found: [] });
  });
}
type Bucket = NonNullable<Env["MEDIA"]> & { keys(): string[] };
function memR2(): Bucket {
  const m = new Map<string, Uint8Array>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void m.set(k, new Uint8Array(v as ArrayBuffer)),
    get: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength, body: new Response(m.get(k)! as unknown as BodyInit).body } : null),
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    keys: () => [...m.keys()],
  } as unknown as Bucket;
}
const ago = (hours: number) => new Date(Date.now() - hours * 3600_000).toISOString();
/** 綁定幾位會員（LINE 帳號 L-a → 會員 a），放幾則還沒存的檔案（由舊到新）。 */
async function setup(rows: [id: string, who: string][], opts: { hoursAgo?: number; boundHoursAgo?: number } = {}): Promise<{ env: Env; db: D1Database; state: () => Promise<Record<string, string>> }> {
  const db = createTestDb();
  const env: Env = { DB: db, MEDIA: memR2(), CENTRAL_SERVICE_SECRET: "s", LINE_CHANNEL_SECRET: "x", LINE_CHANNEL_ACCESS_TOKEN: "tok" };
  for (const who of new Set(rows.map((r) => r[1]))) await db.prepare("INSERT INTO line_binds (line_user_id, member_sub, bound_at) VALUES (?, ?, ?)").bind(`L-${who}`, who, ago(opts.boundHoursAgo ?? 48)).run();
  for (const [i, [id, who]] of rows.entries()) await db.prepare("INSERT INTO line_inbox (message_id, line_user_id, kind, file_name, file_size, created_at) VALUES (?, ?, 'file', ?, 20, ?)").bind(id, `L-${who}`, `${id}.pdf`, ago((opts.hoursAgo ?? 1) - i / 1000)).run();
  const state = async () => Object.fromEntries((await db.prepare("SELECT message_id AS id, status, tries, error FROM line_inbox ORDER BY created_at").all<{ id: string; status: string; tries: number; error: string }>()).results.map((r) => [r.id, `${r.status} ${r.tries}${r.status === "fail" ? ` ${r.error}` : ""}`]));
  return { env, db, state };
}
/** 假的 LINE：bad 裡的檔案回 500（還沒準備好）；asked 記下每一則向 LINE 拿了幾次。 */
function line(bad: Set<string> = new Set()): Map<string, number> {
  const asked = new Map<string, number>();
  setLineFetch((async (input: RequestInfo | URL) => {
    const id = /message\/([\w-]+)\/content$/.exec(String(input))?.[1] ?? "";
    asked.set(id, (asked.get(id) ?? 0) + 1);
    if (bad.has(id)) return new Response("", { status: 500 });
    return new Response(new TextEncoder().encode(`%PDF ${id}`) as unknown as BodyInit, { headers: { "content-type": "application/pdf" } });
  }) as typeof fetch);
  return asked;
}

test("會員中心沒有回答：檔案留著、次數不會用完，恢復後的下一輪全部存好", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["a2", "a"], ["b1", "b"]]);
  const asked = line();
  for (let round = 0; round < 8; round++) {
    central(() => true);
    assert.deepEqual(await processLineInbox(env, db), { done: 0, failed: 2 }, "一位會員一輪只試一則");
  }
  assert.deepEqual(await state(), { a1: "pending 1", a2: "pending 0", b1: "pending 1" });
  assert.equal(asked.size, 0, "還不知道能不能存，就不向 LINE 拿檔案");
  const { error } = (await db.prepare("SELECT error FROM line_inbox WHERE message_id = 'a1'").first<{ error: string }>())!;
  const reply = batchReplyText([{ message_id: "9000123456", kind: "file", status: "pending", error, file_name: "a.pdf", text: "" }], "你的雲頻道", "https://x");
  assert.match(reply, /系統會自動再存進你的雲頻道/);
  assert.match(reply, /LK-E07-123456（會員中心暫時沒有回應/, "不可以說成是向 LINE 讀檔失敗");
  central(() => false);
  assert.deepEqual(await processLineInbox(env, db), { done: 3, failed: 0 });
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM locker_items").first<{ n: number }>())!.n, 3);
});

test("只有一位會員查不到：別人的照樣存", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["b1", "b"], ["a2", "a"], ["c1", "c"]]);
  line();
  central((q) => q.member_ids.includes("a"));
  assert.deepEqual(await processLineInbox(env, db), { done: 2, failed: 1 });
  assert.deepEqual(await state(), { a1: "pending 1", b1: "done 1", a2: "pending 0", c1: "done 1" });
});

test("一輪有 3 位都沒有回答就先停，不再一位一位去問", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["b1", "b"], ["c1", "c"], ["d1", "d"]]);
  line();
  central(() => true);
  assert.deepEqual(await processLineInbox(env, db), { done: 0, failed: 3 });
  assert.equal((await state()).d1, "pending 0");
});

test("會員中心超過 1 天都沒有回答：標成失敗，請他重新傳；綁定還沒滿 1 天的繼續等", async () => {
  central(() => true);
  line();
  const old = await setup([["a1", "a"]], { hoursAgo: 25 });
  await processLineInbox(old.env, old.db);
  assert.equal((await old.state()).a1, "fail 1 E09|超過 1 天都沒有存成功，請重新傳一次");
  const late = await setup([["a1", "a"]], { hoursAgo: 100, boundHoursAgo: 1 });
  await processLineInbox(late.env, late.db);
  assert.equal((await late.state()).a1, "pending 1", "綁定前就傳來的，從綁定起算");
});

test("LINE 還沒準備好：同一則一輪只試一次，第 6 輪還不行才算失敗；後面的照樣存", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["b1", "b"]]);
  const asked = line(new Set(["a1"]));
  central(() => false);
  assert.deepEqual(await processLineInbox(env, db), { done: 1, failed: 1 });
  assert.deepEqual(await state(), { a1: "pending 1", b1: "done 1" });
  for (let round = 2; round <= 5; round++) await processLineInbox(env, db);
  assert.equal((await state()).a1, "pending 5");
  await processLineInbox(env, db);
  assert.match((await state()).a1!, /^fail 6 E05/);
  assert.equal(asked.get("a1"), 6);
});

test("獎銜知道、只有加入日期沒有回答：基本容量放得下就直接存；放不下的等下一輪，不可以當成空間已滿", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["a2", "a"]]);
  line();
  const noJoin = async () => {
    central((q) => q.fields.includes("join_date"));
    await lookupSharerRank("s", "a"); // 剛登入過、獎銜還記得
  };
  await noJoin();
  await processLineInbox(env, db, { messageId: "a1" });
  assert.equal((await state()).a1, "done 1");
  // 白金 10GB＋年資獎勵；已經用了 11GB。
  await db.prepare("INSERT INTO locker_items (id, owner_sub, folder_id, kind, name, bytes, source, created_by) VALUES ('big', 'a', '', 'file', '大檔', ?, 'upload', 'a')").bind(11 * 1024 ** 3).run();
  await noJoin();
  await processLineInbox(env, db);
  assert.equal((await state()).a2, "pending 1");
  central(() => false);
  await processLineInbox(env, db);
  assert.equal((await state()).a2, "done 2");
});

test("超過單檔上限、LINE 沒說檔案多大：加入日期沒有回答也照實說太大，不會每一輪整支重新下載", async () => {
  const { env, db, state } = await setup([["a1", "a"]]);
  await db.prepare("UPDATE line_inbox SET file_size = 0").run();
  const cfg = await loadConfig(db);
  await saveConfig(db, { ...cfg, app: { ...cfg.app, lockerFileMaxMb: 1 } });
  let asked = 0;
  setLineFetch((async () => (asked++, new Response(new ReadableStream({ start: (c) => (c.enqueue(new Uint8Array(2 * 1024 ** 2)), c.close()) }), { headers: { "content-type": "application/pdf" } }))) as typeof fetch);
  central((q) => q.fields.includes("join_date"));
  await lookupSharerRank("s", "a");
  for (let round = 0; round < 3; round++) await processLineInbox(env, db);
  assert.match((await state()).a1!, /^fail 1 E03/);
  assert.equal(asked, 1);
});

test("存到一半被中斷的：還沒滿 6 次就再試；滿 6 次標成失敗，不會一直顯示「正在存」", async () => {
  const { env, db, state } = await setup([["a1", "a"], ["a2", "a"]]);
  line();
  central(() => false);
  await db.prepare("UPDATE line_inbox SET status = 'work', tries = CASE message_id WHEN 'a1' THEN 6 ELSE 3 END, updated_at = ?").bind(ago(1)).run();
  await processLineInbox(env, db);
  assert.deepEqual(await state(), { a1: "fail 6 E09|試了 6 次都沒有存完，請重新傳一次", a2: "done 4" });
});

test("綁定前暫存一直沒成功的：綁定後重新開始算", async () => {
  const { env, db, state } = await setup([["a1", "a"]]);
  line();
  central(() => false);
  await db.prepare("UPDATE line_inbox SET tries = 6").run();
  await processLineInbox(env, db);
  assert.equal((await state()).a1, "pending 6");
  await processLineInbox(env, db, { userId: "L-a" }); // 按下綁定時
  assert.equal((await state()).a1, "done 1");
});

test("已綁定、超過 7 天還沒存成的：每天清理時標成失敗；沒綁定的照舊刪掉，還沒到期的不動", async () => {
  const { db, state } = await setup([["a1", "a"]], { hoursAgo: 24 * 8 });
  const add = (id: string, who: string, hours: number) => db.prepare("INSERT INTO line_inbox (message_id, line_user_id, kind, file_name, file_size, created_at) VALUES (?, ?, 'file', 'x.pdf', 20, ?)").bind(id, who, ago(hours)).run();
  await add("x1", "L-nobody", 24 * 8);
  await add("a2", "L-a", 24);
  await cleanLineInbox(db);
  assert.deepEqual(await state(), { a1: "fail 0 E02|已超過 7 天保留期限，請重新傳一次", a2: "pending 0" });
});

test("大檔上傳最後一步遇到會員中心沒有回答：開始時已經檢查過，照樣存好，不會把傳好的整支刪掉", async () => {
  const db = createTestDb();
  const media = memR2();
  const key = "blob/up/u_1/abcdef1234.pdf";
  let merged = 0;
  const env: Env = {
    DB: db,
    CENTRAL_SERVICE_SECRET: "s",
    MEDIA: { ...media, resumeMultipartUpload: () => ({ complete: async () => (merged++, media.put(key, new TextEncoder().encode("%PDF big") as unknown as ArrayBuffer)) }) } as unknown as NonNullable<Env["MEDIA"]>,
  };
  central(() => true);
  assert.equal(await finishLockerUpload(env, db, { owner: "u_1", by: { sub: "u_1", name: "王小明" }, source: "upload", name: "大檔.pdf", mime: "application/pdf", key, uploadId: "up", parts: [{ partNumber: 1, etag: "e" }] }), "abcdef1234");
  assert.equal(merged, 1);
  const row = (await db.prepare("SELECT name, r2_key FROM locker_items WHERE id = 'abcdef1234'").first<{ name: string; r2_key: string }>())!;
  assert.equal(row.name, "大檔.pdf");
  assert.ok(media.keys().includes(row.r2_key));
});
