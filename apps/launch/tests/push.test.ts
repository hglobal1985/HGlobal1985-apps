import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, NoticePulse, Order, PushDevice, PushTestResult } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { courseReminders, deviceId, deviceName, flushPushes, pushToMember } from "../src/push.ts";
import { loadConfig, saveConfig } from "../src/ui-config.ts";
import { createTestDb } from "./sqlite-d1.ts";

const b64u = (b: ArrayBuffer | Uint8Array) => Buffer.from(b instanceof Uint8Array ? b : new Uint8Array(b)).toString("base64url");
const unb64u = (s: string) => new Uint8Array(Buffer.from(s, "base64url"));

/** 手機端（瀏覽器）解密：RFC 8291 接收方。 */
async function decrypt(body: Uint8Array, uaKeys: CryptoKeyPair, auth: Uint8Array): Promise<string> {
  const salt = body.slice(0, 16);
  const idlen = body[20]!;
  const asPublic = body.slice(21, 21 + idlen);
  const cipher = body.slice(21 + idlen);
  const uaPublic = new Uint8Array(await crypto.subtle.exportKey("raw", uaKeys.publicKey));
  const asKey = await crypto.subtle.importKey("raw", asPublic, { name: "ECDH", namedCurve: "P-256" }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: "ECDH", public: asKey }, uaKeys.privateKey, 256));
  const hk = async (s: Uint8Array, ikm: Uint8Array, info: Uint8Array, len: number) => new Uint8Array(await crypto.subtle.deriveBits({ name: "HKDF", hash: "SHA-256", salt: s as BufferSource, info: info as BufferSource }, await crypto.subtle.importKey("raw", ikm as BufferSource, "HKDF", false, ["deriveBits"]), len * 8));
  const te = new TextEncoder();
  const ikm = await hk(auth, ecdh, new Uint8Array([...te.encode("WebPush: info\0"), ...uaPublic, ...asPublic]), 32);
  const cek = await hk(salt, ikm, te.encode("Content-Encoding: aes128gcm\0"), 16);
  const nonce = await hk(salt, ikm, te.encode("Content-Encoding: nonce\0"), 12);
  const plain = new Uint8Array(await crypto.subtle.decrypt({ name: "AES-GCM", iv: nonce }, await crypto.subtle.importKey("raw", cek, "AES-GCM", false, ["decrypt"]), cipher));
  assert.equal(plain[plain.length - 1], 2, "最後一個記錄的結尾標記");
  return new TextDecoder().decode(plain.slice(0, -1));
}

test("手機推播：訂閱、站內通知自動推播（加密內容手機解得開、VAPID 簽章正確）、失效裝置自動移除、開課前一天提醒", async () => {
  const vapid = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", vapid.privateKey);
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", VAPID_PRIVATE_JWK: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) };
  const sent: { url: string; headers: Record<string, string>; body: Uint8Array }[] = [];
  let status = 201;
  const orig = globalThis.fetch;
  globalThis.fetch = (async (url: string, init: RequestInit) => {
    sent.push({ url: String(url), headers: Object.fromEntries(Object.entries(init.headers as Record<string, string>)), body: new Uint8Array(init.body as Uint8Array) });
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  try {
    const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
      const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
      return { status: res.status, data: (await res.json()) as T };
    };
    const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
    const [admin, student] = await Promise.all(["demo-admin", "demo-student"].map(login));
    // 夜間勿擾關掉（測試在任何時間跑都一樣；勿擾另有 notice-delivery.test.ts 測）。
    assert.equal((await call("PUT", "/admin/ui-config", admin, { app: { quietFrom: 0, quietTo: 0, nightFrom: 0 } })).status, 200);
    const key = (await call<{ publicKey: string }>("GET", "/push/key")).data.publicKey;
    assert.equal(unb64u(key).length, 65, "公鑰是 65 bytes 未壓縮點");

    const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
    const auth = crypto.getRandomValues(new Uint8Array(16));
    const subBody = { endpoint: "https://push.example.com/send/abc123", keys: { p256dh: b64u(await crypto.subtle.exportKey("raw", ua.publicKey)), auth: b64u(auth) } };
    assert.equal((await call("POST", "/push/subscribe", undefined, subBody)).status, 401);
    assert.equal((await call("POST", "/push/subscribe", student, { ...subBody, keys: { p256dh: "x", auth: "y" } })).status, 400);
    assert.equal((await call("POST", "/push/subscribe", student, subBody)).status, 200);

    // 測試通知 → 自動推播到學員的裝置，內容手機解得開
    const tried = await call<PushTestResult>("POST", "/push/test", student);
    assert.equal(tried.status, 200);
    assert.deepEqual([tried.data.devices, tried.data.ok, tried.data.results[0]?.ok], [1, 1, true], "回報每支裝置真正的結果");
    assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications").first<{ n: number }>())?.n, 0, "測試不留站內通知");
    assert.equal(sent.length, 1);
    const p = sent[0]!;
    assert.equal(p.url, subBody.endpoint);
    assert.equal(p.headers["content-encoding"], "aes128gcm");
    assert.equal(p.headers.urgency, "high", "手機省電時也要馬上送達");
    const msg = JSON.parse(await decrypt(p.body, ua, auth)) as { title: string; link: string; web_push: number; mutable: boolean; notification: { title: string; navigate: string; data: { link: string; id: string } } };
    assert.equal(msg.title, "測試通知");
    assert.equal(msg.link, "/settings/notifications");
    // iPhone iOS 18.4 起的新寫法：背景程式沒醒，系統也會自己跳出來
    assert.deepEqual([msg.web_push, msg.mutable, msg.notification.title, msg.notification.navigate, msg.notification.data.link], [8030, true, "測試通知", "https://learn.hglobal1985.com/settings/notifications", "/settings/notifications"]);
    // VAPID：簽章能用公鑰驗證、aud 是推播服務的網域
    const m = /^vapid t=([^.]+)\.([^.]+)\.([^,]+), k=(.+)$/.exec(p.headers.authorization!)!;
    assert.equal(m[4], key);
    const claims = JSON.parse(Buffer.from(m[2]!, "base64url").toString()) as { aud: string; exp: number };
    assert.equal(claims.aud, "https://push.example.com");
    const ok = await crypto.subtle.verify({ name: "ECDSA", hash: "SHA-256" }, vapid.publicKey, unb64u(m[3]!), new TextEncoder().encode(`${m[1]}.${m[2]}`));
    assert.ok(ok, "VAPID 簽章正確");

    // 已推過的不會重推
    assert.equal(await flushPushes(env), 0);
    // 報名付費課 → 總部的「有新待辦」推播：管理員沒開推播就不推；學員自己剛報名不再通知自己（杜杜龍 2026-12-06）
    const paid = (await call<CourseDetail>("POST", "/admin/courses", admin, { title: "推播付費課", teacher: "王", priceTwd: 500, status: "published" })).data;
    sent.length = 0;
    await call<Order[]>("POST", "/orders", student, { courseIds: [paid.id] });
    assert.equal(sent.length, 0, "沒有人該收到推播");

    // 裝置失效（410）→ 自動刪除訂閱
    status = 410;
    const dead = await call<PushTestResult>("POST", "/push/test", student);
    assert.match(dead.data.results[0]!.reason, /失效/);
    const left = await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").first<{ n: number }>();
    assert.equal(left!.n, 0);

    // 手機拿著已經失效的登記再來登記：請它換一個新的，不收進來
    assert.equal((await call<{ dead: boolean }>("POST", "/push/subscribe", student, subBody)).data.dead, true);
    assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").first<{ n: number }>())!.n, 0);

    // 開課前一天提醒：台灣時間 20:00 後，明天開課的已報名學員各收到一則，同一天只發一次
    const now = Date.parse("2026-12-01T13:00:00Z"); // 台灣 21:00
    const free = (await call<CourseDetail>("POST", "/admin/courses", admin, { title: "明天的課", teacher: "王", priceTwd: 0, status: "published", eventStart: "2026-12-02" })).data;
    await call<Order[]>("POST", "/orders", student, { courseIds: [free.id] });
    assert.equal(await courseReminders(env, Date.parse("2026-12-01T11:00:00Z")), 0, "台灣 19:00 還不發");
    assert.equal(await courseReminders(env, now), 1);
    assert.equal(await courseReminders(env, now + 600_000), 0, "同一天只發一次");
    const n = await env.DB.prepare("SELECT title, link FROM notifications WHERE recipient_sub = 'demo-student' AND title = '明天開課提醒'").first<{ title: string; link: string }>();
    assert.equal(n?.link, `/course/${free.id}`);
  } finally {
    globalThis.fetch = orig;
  }
});

/** 一位會員、幾支裝置、假的推播服務（reply 決定每次回什麼）。 */
async function lab(devices: { sub: string; url: string; ua?: string }[]) {
  const vapid = (await crypto.subtle.generateKey({ name: "ECDSA", namedCurve: "P-256" }, true, ["sign", "verify"])) as CryptoKeyPair;
  const jwk = await crypto.subtle.exportKey("jwk", vapid.privateKey);
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", VAPID_PRIVATE_JWK: JSON.stringify({ kty: jwk.kty, crv: jwk.crv, x: jwk.x, y: jwk.y, d: jwk.d }) };
  const ua = (await crypto.subtle.generateKey({ name: "ECDH", namedCurve: "P-256" }, true, ["deriveBits"])) as CryptoKeyPair;
  const auth = crypto.getRandomValues(new Uint8Array(16));
  const p256dh = b64u(await crypto.subtle.exportKey("raw", ua.publicKey));
  for (const d of devices) await env.DB.prepare("INSERT INTO push_subscriptions (endpoint, member_sub, p256dh, auth, user_agent) VALUES (?, ?, ?, ?, ?)").bind(d.url, d.sub, p256dh, b64u(auth), d.ua ?? "").run();
  const got: { url: string; title: string; body: string; link: string }[] = [];
  let reply: (url: string) => number = () => 201;
  const fetcher = (async (url: string, init: RequestInit) => {
    const status = reply(String(url));
    if (status < 300) {
      const m = JSON.parse(await decrypt(new Uint8Array(init.body as Uint8Array), ua, auth)) as { title: string; body: string; link: string };
      got.push({ url: String(url), title: m.title, body: m.body, link: m.link });
    }
    return new Response(null, { status });
  }) as unknown as typeof fetch;
  const add = (sub: string, type: string, title: string, at: number, read = false) =>
    env.DB.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, pushed, read_at, created_at) VALUES (?, ?, ?, ?, '', '/x', 0, ?, ?)").bind(crypto.randomUUID(), sub, type, title, read ? "x" : null, new Date(at).toISOString()).run();
  const row = async (title: string) => (await env.DB.prepare("SELECT pushed, push_try FROM notifications WHERE title = ?").bind(title).first<{ pushed: number; push_try: number }>())!;
  return { env, got, add, row, fetcher, setReply: (f: (url: string) => number) => void (reply = f), sub: { p256dh, auth: b64u(auth) } };
}
const tw = (day: string, hh: number, mm = 0) => Date.parse(`${day}T00:00:00Z`) + (hh - 8) * 3600_000 + mm * 60_000;
const D = "2026-12-10";

test("推播：重要的晚上照響、一般的等早上一次補送並合併；看過的不推；不響的種類不推", async () => {
  const { env, got, add, row, fetcher } = await lab([{ sub: "m1", url: "https://push.example.com/a" }, { sub: "m2", url: "https://push.example.com/b" }]);
  await add("m1", "order", "課程已開通", tw(D, 21));
  await add("m1", "course_new", "新課程一", tw(D, 21));
  const cfg = await loadConfig(env.DB);
  await saveConfig(env.DB, { ...cfg, app: { ...cfg.app, quietFrom: 20, quietTo: 8, nightFrom: 22 } });
  assert.equal(await flushPushes(env, fetcher, tw(D, 21, 1)), 1);
  assert.deepEqual(got.map((x) => x.title), ["課程已開通"], "晚上 9 點只響重要的");
  await add("m1", "order", "深夜的審核結果", tw(D, 23));
  await add("m1", "course_new", "新課程二", tw(D, 23));
  await add("m1", "course_new", "已經看過的", tw(D, 23), true);
  await add("m1", "badge", "新徽章", tw(D, 23));
  await add("m2", "course_new", "只有一則", tw(D, 23));
  await add("m3", "order", "沒有裝置的人", tw(D, 23));
  assert.equal(await flushPushes(env, fetcher, tw(D, 23, 5)), 0, "深夜都不響");
  got.length = 0;
  assert.equal(await flushPushes(env, fetcher, tw("2026-12-11", 8, 1)), 2);
  const m1 = got.find((x) => x.url.endsWith("/a"))!;
  assert.equal(m1.title, "你有 3 則新通知", "夜裡累積的合併成一則");
  assert.match(m1.body, /新課程一/);
  assert.doesNotMatch(m1.body, /看過|徽章/);
  assert.equal(got.find((x) => x.url.endsWith("/b"))!.title, "只有一則", "只有一則就照原樣");
  assert.equal((await row("新徽章")).pushed, 1);
  assert.equal((await row("沒有裝置的人")).pushed, 1);
  got.length = 0;
  assert.equal(await flushPushes(env, fetcher, tw("2026-12-11", 8, 2)), 0, "不會重複");
});

test("推播：對方忙就保留、2 分鐘後自動重送、最多 5 次；兩個排程同時跑也只送一次；一支壞了不影響另一支", async () => {
  const { env, got, add, row, fetcher, setReply } = await lab([{ sub: "m1", url: "https://push.example.com/a" }, { sub: "m1", url: "https://push.example.com/dead" }]);
  const t = tw(D, 12);
  setReply((u) => (u.endsWith("/dead") ? 410 : 503));
  await add("m1", "order", "課程已開通", t);
  assert.equal(await flushPushes(env, fetcher, t + 1000), 0);
  assert.equal((await row("課程已開通")).pushed, 2, "還沒送到，留著");
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM push_subscriptions").first<{ n: number }>())!.n, 1, "失效的那支移除");
  setReply(() => 201);
  assert.equal(await flushPushes(env, fetcher, t + 60_000), 0, "2 分鐘內不搶著重送");
  const both = await Promise.all([flushPushes(env, fetcher, t + 130_000), flushPushes(env, fetcher, t + 130_000)]);
  assert.equal(both[0]! + both[1]!, 1, "同時兩個排程只送一次");
  assert.equal(got.length, 1);
  assert.deepEqual({ ...(await row("課程已開通")) }, { pushed: 1, push_try: 2 });
  const log = (await env.DB.prepare("SELECT result, COUNT(*) AS n FROM push_log GROUP BY result ORDER BY result").all<{ result: string; n: number }>()).results;
  assert.deepEqual(log.map((x) => [x.result, x.n]), [["fail", 1], ["gone", 1], ["ok", 1]]);
  // 一直送不出去：5 次後放棄
  setReply(() => 503);
  await add("m1", "order", "一直忙", t);
  for (let i = 0; i < 8; i++) await flushPushes(env, fetcher, t + 1000 + i * 130_000);
  assert.deepEqual({ ...(await row("一直忙")) }, { pushed: 1, push_try: 5 });
});

test("推播：「明天開課」隔天就不再響；聊天的推播同一個出口、記錄送達", async () => {
  const { env, got, add, fetcher } = await lab([{ sub: "m1", url: "https://web.push.apple.com/x" }]);
  await add("m1", "reminder", "明天開課提醒", tw(D, 23));
  assert.equal(await flushPushes(env, fetcher, tw("2026-12-11", 9)), 0);
  const r = await pushToMember(env, "m1", { title: "小明", body: "你好", link: "/chat/3" }, { kind: "chat", fetcher });
  assert.deepEqual([r.devices, r.ok], [1, 1]);
  assert.equal(got[0]!.title, "小明");
  const l = await env.DB.prepare("SELECT kind, vendor, result FROM push_log").first<{ kind: string; vendor: string; result: string }>();
  assert.deepEqual({ ...l }, { kind: "chat", vendor: "apple", result: "ok" });
});

test("我的裝置：列出白話名稱、可以移除；手機換了推播網址自動接上，不能冒充別人", async () => {
  const phone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.6 Mobile/15E148 Safari/604.1";
  const mac = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/159.0.0.0 Safari/537.36";
  assert.deepEqual([deviceName(phone), deviceName(mac), deviceName("Mozilla/5.0 (Linux; Android 10; K) AppleWebKit/537.36 Chrome/159.0.0.0 Mobile Safari/537.36")], ["iPhone", "Mac 電腦・Chrome", "Android 手機・Chrome"]);
  const { env, sub } = await lab([{ sub: "demo-student", url: "https://push.example.com/a", ua: phone }, { sub: "demo-student", url: "https://push.example.com/b", ua: mac }, { sub: "demo-silver", url: "https://push.example.com/c", ua: mac }]);
  const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const token = (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub: "demo-student" })).data.token;
  const list = (await call<PushDevice[]>("GET", "/push/devices", token)).data;
  assert.deepEqual(list.map((x) => x.name).sort(), ["Mac 電腦・Chrome", "iPhone"].sort());
  assert.ok(!JSON.stringify(list).includes("push.example.com"), "不把推播網址給畫面");
  // 別人的裝置移除不了
  await call("DELETE", `/push/devices/${await deviceId("https://push.example.com/c")}`, token);
  await call("DELETE", `/push/devices/${await deviceId("https://push.example.com/b")}`, token);
  const left = async () => (await env.DB.prepare("SELECT endpoint, member_sub AS s FROM push_subscriptions ORDER BY endpoint").all<{ endpoint: string; s: string }>()).results.map((x) => [x.endpoint.slice(-1), x.s]);
  assert.deepEqual(await left(), [["a", "demo-student"], ["c", "demo-silver"]]);
  // 背景程式換網址（沒有登入）：知道舊網址才換得了
  const fresh = { endpoint: "https://push.example.com/z", keys: sub };
  assert.equal((await call<{ ok: boolean }>("POST", "/push/renew", undefined, { old: "https://push.example.com/nobody", sub: fresh })).data.ok, false);
  assert.equal((await call<{ ok: boolean }>("POST", "/push/renew", undefined, { old: "https://push.example.com/a", sub: fresh })).data.ok, true);
  assert.deepEqual(await left(), [["c", "demo-silver"], ["z", "demo-student"]]);
  // 新消息小查詢＋一次標成已讀（只動自己的）
  const add = (id: string, who: string) => env.DB.prepare("INSERT INTO notifications (id, recipient_sub, type, title, body, link, created_at) VALUES (?, ?, 'order', ?, '內容', '/x', ?)").bind(id, who, id, new Date(Date.now() - (id === "n1" ? 5000 : 0)).toISOString()).run();
  await add("n1", "demo-student");
  await add("n2", "demo-student");
  await add("n3", "demo-silver");
  const pulse = (await call<NoticePulse>("GET", "/notifications/pulse", token)).data;
  assert.deepEqual([pulse.n, pulse.last?.id, pulse.last?.link], [2, "n2", "/x"]);
  await call("POST", "/notifications/read-many", token, { ids: ["n1", "n2", "n3"] });
  assert.equal((await call<NoticePulse>("GET", "/notifications/pulse", token)).data.n, 0);
  assert.equal((await env.DB.prepare("SELECT read_at AS r FROM notifications WHERE id = 'n3'").first<{ r: string | null }>())?.r, null);
  assert.equal((await call("GET", "/notifications/pulse")).status, 401);
});
