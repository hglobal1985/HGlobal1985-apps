import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { isSphUrl } from "../src/contract.ts";
import { runGrab, setGrabFetch, sphTitle, tickGrab } from "../src/core/locker-grab.ts";
import type { Env } from "../src/d1.ts";
import { setLineBatchQuiet, setLineFetch } from "../src/line.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-22：雲頻道貼上視頻號連結 → 背景請繁星捕手下載成 MP4 → 同一個項目換成影片。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys(): string[] } {
  const m = new Map<string, Uint8Array>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void m.set(k, new Uint8Array(v as ArrayBuffer)),
    get: async (k: string, o?: { range?: { offset: number; length: number } }) => {
      const x = m.get(k);
      if (!x) return null;
      return { size: x.byteLength, body: new Response((o?.range ? x.slice(o.range.offset, o.range.offset + o.range.length) : x) as unknown as BodyInit).body };
    },
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys(): string[] };
}
const SPH = "https://weixin.qq.com/sph/AYJYSJdPZJ";
const KEY = "secret-xyz";
const mp4 = new Uint8Array([0, 0, 0, 24, 0x66, 0x74, 0x79, 0x70, ...Array.from({ length: 80 }, (_, i) => i)]);

async function setup() {
  const sent: { type: string; itemId: string }[] = [];
  const bucket = memR2();
  const env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, CATCHER_API_KEY: KEY, PUSH_JOBS: { send: async (b: unknown) => void sent.push(b as never) }, LINE_CHANNEL_SECRET: "s", LINE_CHANNEL_ACCESS_TOKEN: "tok", LINE_BOT_ID: "@t" } as unknown as Env;
  const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const token = await login("demo-president");
  await call("GET", "/locker/mine", token);
  const row = (id: string) => env.DB.prepare("SELECT * FROM locker_items WHERE id = ?").bind(id).first<Record<string, string | number | null>>();
  return { env, bucket, sent, call, login, token, row };
}
/** 假的繁星捕手：fail＝工作失敗的原因；full＝排隊滿了。 */
function catcher(o: { fail?: string; full?: boolean; type?: string } = {}) {
  let polls = 0;
  setGrabFetch((async (u: string, init: RequestInit) => {
    const url = new URL(u);
    if (url.hostname !== "download.starry.phd") return new Response("", { status: 404 });
    assert.equal((init.headers as Record<string, string>).authorization, `Bearer ${KEY}`);
    if (url.pathname === "/api/info") return Response.json({ title: "直播媽祖大典，一起來看→＃莆田#大愛\n來源：央視", thumbnail: "" });
    if (url.pathname === "/api/jobs") {
      assert.deepEqual(JSON.parse(String(init.body)), { url: SPH, kind: "video" });
      return o.full ? Response.json({ error: "額滿" }, { status: 429 }) : Response.json({ id: "j1", status: "queued" }, { status: 202 });
    }
    if (url.pathname === "/api/jobs/j1") return Response.json(++polls < 2 ? { id: "j1", status: "downloading", progress: 40 } : o.fail ? { id: "j1", status: "error", error: o.fail } : { id: "j1", status: "finished" });
    return new Response(mp4, { headers: { "content-type": o.type ?? "video/mp4", "content-length": String(mp4.byteLength) } });
  }) as unknown as typeof fetch);
}

test("只認視頻號的影片連結；標題去掉標籤", () => {
  assert.ok(isSphUrl(SPH));
  for (const u of ["https://weixin.qq.com/r/abc", "https://mp.weixin.qq.com/s/abcd", "https://weixin.qq.com.evil.tw/sph/AYJYSJdPZJ", "javascript:1", "", null]) assert.ok(!isSphUrl(u), String(u));
  assert.equal(sphTitle("直播媽祖大典，一起來看→＃莆田#大愛\n來源"), "直播媽祖大典，一起來看→");
});

test("貼上視頻號連結：先存成連結，背景下載後同一個項目變成影片；再貼一次算重複；金鑰不外露", async () => {
  const t = await setup();
  catcher();
  try {
    const add = await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "team" });
    assert.equal(add.status, 200);
    const id = add.data.id;
    assert.deepEqual(t.sent, [{ type: "sph", itemId: id }]);
    type Page = { item: { kind: string; name: string; grab?: string; downloadUrl: string | null; level: string } };
    const before = (await t.call<Page>("GET", `/locker/item/${id}`, t.token)).data.item;
    assert.deepEqual([before.kind, before.name, before.grab], ["link", "視頻號影片", "doing"]);
    assert.equal((await t.call<{ doing: boolean }>("GET", `/locker/items/${id}/grab`)).data.doing, true);
    assert.equal(await runGrab(t.env, t.env.DB, id), "done");
    assert.equal(await runGrab(t.env, t.env.DB, id), "skip", "做過的不再做");
    const res = await t.call<Page>("GET", `/locker/item/${id}`, t.token);
    const it = res.data.item;
    assert.deepEqual([it.kind, it.name, it.grab, it.level], ["video", "直播媽祖大典，一起來看→.mp4", undefined, "team"]);
    assert.ok(it.downloadUrl);
    const r = (await t.row(id))!;
    assert.equal(r.bytes, mp4.byteLength, "算進這位會員的空間");
    assert.ok(t.bucket._keys().includes(String(r.r2_key)));
    assert.equal(r.ftype, "video");
    assert.ok(!JSON.stringify([res.data, r]).includes(KEY), "金鑰不可以出現在資料或回應裡");
    const again = await t.call<{ message?: string; error?: unknown }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, level: "team" });
    assert.match(JSON.stringify(again.data), /已經存過/);
  } finally {
    setGrabFetch(null);
  }
});

test("沒有下載成功：維持連結、寫明原因，主人可以重新下載；排隊滿了不算失敗；下載中被刪掉不留檔案", async () => {
  const t = await setup();
  try {
    catcher({ fail: "該內容不支援下載" });
    const id = (await t.call<{ id: string }>("POST", "/locker/links", t.token, { owner: "demo-president", url: SPH, name: "媽祖" })).data.id;
    assert.equal(await runGrab(t.env, t.env.DB, id), "fail");
    let r = (await t.row(id))!;
    assert.deepEqual([r.kind, r.grab, r.preview_at, r.shot_try], ["link", "fail", null, 0]);
    assert.match(String(r.grab_note), /該內容不支援下載/);
    const other = await t.login("demo-silver");
    assert.equal((await t.call("POST", `/locker/items/${id}/grab`, other)).status, 403, "別人不能按");
    assert.equal((await t.call("POST", `/locker/items/${id}/grab`, t.token)).status, 200);
    // 排隊滿了：放回去等，不扣次數
    catcher({ full: true });
    assert.equal(await runGrab(t.env, t.env.DB, id), "wait");
    r = (await t.row(id))!;
    assert.deepEqual([r.grab, r.grab_tries], ["wait", 0]);
    // 圖文內容不是影片
    catcher({ type: "image/jpeg" });
    assert.equal(await runGrab(t.env, t.env.DB, id), "fail");
    assert.match(String((await t.row(id))!.grab_note), /不是影片/);
    // 漏接的由排程再叫一次
    await t.env.DB.prepare("UPDATE locker_items SET grab = 'wait', grab_at = '2026-01-01T00:00:00.000Z' WHERE id = ?").bind(id).run();
    assert.equal(await tickGrab(t.env), 1);
    // 自己取的名稱保留；下載途中換了網址就不套用，檔案也不留
    catcher();
    const real = t.env.DB.prepare.bind(t.env.DB);
    (t.env.DB as { prepare: unknown }).prepare = (sql: string) => (sql.includes("SET kind = 'video'") ? real(sql.replace("locker_items.url = ?2", "locker_items.url = ?2 || 'x'")) : real(sql));
    const n = t.bucket._keys().length;
    assert.equal(await runGrab(t.env, t.env.DB, id), "skip");
    assert.equal(t.bucket._keys().length, n, "沒用到的影片要刪掉");
    (t.env.DB as { prepare: unknown }).prepare = real;
    await t.env.DB.prepare("UPDATE locker_items SET grab = 'wait' WHERE id = ?").bind(id).run();
    assert.equal(await runGrab(t.env, t.env.DB, id), "done");
    assert.equal((await t.row(id))!.name, "媽祖.mp4");
  } finally {
    setGrabFetch(null);
  }
});

test("LINE 傳來視頻號連結：只回覆一次，說明正在下載；一般連結不下載", async () => {
  const t = await setup();
  const replies: string[] = [];
  setLineBatchQuiet(20);
  setLineFetch((async (input: RequestInfo | URL, init?: RequestInit) => {
    if (String(input).includes("/message/reply")) replies.push(String(init?.body));
    return new Response("{}");
  }) as typeof fetch);
  try {
    await t.env.DB.prepare("INSERT INTO line_binds (line_user_id, member_sub, line_name) VALUES ('U1', 'demo-president', '測試')").run();
    const hook = async (id: string, text: string) => {
      const raw = JSON.stringify({ destination: "x", events: [{ type: "message", replyToken: `rt-${id}`, source: { type: "user", userId: "U1" }, message: { id, type: "text", text } }] });
      const key = await crypto.subtle.importKey("raw", new TextEncoder().encode("s"), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
      const sig = btoa(String.fromCharCode(...new Uint8Array(await crypto.subtle.sign("HMAC", key, new TextEncoder().encode(raw)))));
      await handleApi(new Request("https://learn.test/api/v2/line/webhook", { method: "POST", headers: { "content-type": "application/json", "x-line-signature": sig }, body: raw }), t.env);
    };
    await hook("900000000001", `這支很好看 ${SPH}`);
    assert.equal(t.sent.length, 1);
    assert.equal(replies.length, 1);
    assert.match(replies[0]!, /視頻號影片正在下載成 MP4/);
    await hook("900000000002", "https://test.tw/abc");
    assert.equal(t.sent.length, 1, "一般連結不下載");
  } finally {
    setLineFetch(null);
  }
});
