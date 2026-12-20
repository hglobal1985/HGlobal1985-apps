import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { flushTrash } from "./trash-helper.ts";

// 最簡單的假 R2：只記得放進去的東西。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array | ArrayBufferView, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: new Uint8Array(v as ArrayBuffer), httpMetadata: o?.httpMetadata }),
    get: async (k: string) => (m.has(k) ? { ...m.get(k)!, body: new Response(m.get(k)!.body as unknown as BodyInit).body } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket;
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 50 }, (_, i) => i)]);

test("中心每月課表：上傳、更換、查詢、刪除、權限與通知", async () => {
  const bucket = memR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown; bytes?: Uint8Array } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { ...(opts.bytes ? {} : { "content-type": "application/json" }), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: (opts.bytes as unknown as BodyInit | undefined) ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, a] = await Promise.all([login("demo-admin"), login("demo-student")]);
  type Sch = { items: { ym: string; url: string }[] };
  const C = encodeURIComponent("台北中心");
  assert.deepEqual((await call<Sch>("GET", `/center-schedules?center=${C}`)).data.items, [], "沒上傳過是空的，訪客也能讀");
  await call("POST", "/center-subscription", { token: a, body: { center: "台北中心" } });

  assert.equal((await call("PUT", `/admin/center-schedules?center=${C}&ym=2026-11`, { token: a, bytes: jpeg })).status, 403, "一般會員不能上傳");
  assert.equal((await call("PUT", `/admin/center-schedules?center=${C}&ym=2026-13`, { token: admin, bytes: jpeg })).status, 400, "月份要正確");
  assert.equal((await call("PUT", `/admin/center-schedules?center=${C}&ym=2026-11`, { token: admin, bytes: new Uint8Array([1, 2, 3]) })).status, 400, "不是圖片");
  const up = await call<Sch>("PUT", `/admin/center-schedules?center=${C}&ym=2026-11`, { token: admin, bytes: jpeg });
  assert.equal(up.status, 200);
  assert.equal(up.data.items.length, 1);
  await call("PUT", `/admin/center-schedules?center=${C}&ym=2026-10`, { token: admin, bytes: jpeg });
  const list = (await call<Sch>("GET", `/center-schedules?center=${C}`)).data.items;
  assert.deepEqual(list.map((x) => x.ym), ["2026-11", "2026-10"], "新的月份在前");
  // 公開圖片網址可以讀到
  const img = await handleApi(new Request(`https://learn.test${list[0]!.url}`), env);
  assert.equal(img.status, 200);

  // 新月份通知訂閱者；上傳的人自己不收通知、改寫進發送紀錄（杜杜龍 2026-12-06）；更換同月不重複通知
  const titles = async (t: string) => (await call<{ title: string; body: string }[]>("GET", "/notifications", { token: t })).data;
  assert.equal((await titles(a)).filter((n) => n.title.includes("課表上架")).length, 2);
  assert.equal((await titles(admin)).filter((n) => n.title.includes("課表上架")).length, 0);
  assert.ok((await call<{ title: string; sent: number }[]>("GET", "/notice-log", { token: admin })).data.some((r) => r.title.includes("課表上架") && r.sent === 1));
  const before = (bucket as unknown as { _keys: () => string[] })._keys().length;
  await call("PUT", `/admin/center-schedules?center=${C}&ym=2026-11`, { token: admin, bytes: jpeg });
  assert.equal((await titles(a)).filter((n) => n.title.includes("課表上架")).length, 2, "更換同一個月不再通知");
  await flushTrash(env);
  assert.equal((bucket as unknown as { _keys: () => string[] })._keys().length, before, "更換後舊檔被刪掉，不留殘檔");

  // 課表上傳進度（杜杜龍 2026-12-08）：只有超級管理員與總部秘書能看；中心清單以中央為準，沒上傳的中心也要列出來
  await env.DB.prepare("INSERT INTO central_snapshots (key, value) VALUES ('centers', ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value").bind(JSON.stringify(["台北中心", "中山中心"])).run();
  await env.DB.prepare("INSERT INTO center_schedules (center_key, center_label, ym, image_key, edited_by) VALUES ('舊中心', '舊中心', '2026-05', 'schedule/x/old.jpg', 'demo-admin')").run();
  type Prog = { thisMonth: string; firstMonth: string; centers: { key: string; label: string; gone?: boolean; months: Record<string, { url: string; at: string; by: string }> }[] };
  assert.equal((await call("GET", "/admin/schedule-progress")).status, 401, "沒登入不能看");
  assert.equal((await call("GET", "/admin/schedule-progress", { token: a })).status, 403, "一般會員不能看");
  assert.equal((await call("GET", "/admin/schedule-progress", { token: await login("demo-president") })).status, 403, "會長不能看");
  const prog = (await call<Prog>("GET", "/admin/schedule-progress", { token: admin })).data;
  assert.match(prog.thisMonth, /^\d{4}-\d{2}$/);
  assert.equal(prog.firstMonth, "2026-05");
  assert.deepEqual(prog.centers.map((c) => c.label), ["台北中心", "中山中心", "舊中心"]);
  assert.deepEqual(Object.keys(prog.centers[0]!.months).sort(), ["2026-10", "2026-11"]);
  assert.match(prog.centers[0]!.months["2026-11"]!.url, /^\/api\/v2\//);
  assert.deepEqual(prog.centers[1]!.months, {}, "沒上傳過的中心也要列出來");
  assert.equal(prog.centers[2]!.gone, true, "已不在中央清單、但有歷史課表的中心排最後");
  await env.DB.prepare("DELETE FROM center_schedules WHERE center_key = '舊中心'").run();

  assert.equal((await call("DELETE", `/admin/center-schedules?center=${C}&ym=2026-10`, { token: a })).status, 403);
  const del = await call<Sch>("DELETE", `/admin/center-schedules?center=${C}&ym=2026-10`, { token: admin });
  assert.deepEqual(del.data.items.map((x) => x.ym), ["2026-11"]);
  await flushTrash(env);
  assert.equal((bucket as unknown as { _keys: () => string[] })._keys().length, before - 1, "刪除時連雲端檔案一起清掉");
});

test("課表存檔格式套用相簿設定（杜杜龍 2026-12-09）：上傳存成 AVIF；舊 JPEG 課表由排程轉成 AVIF、換檔名、版本 +1、刪舊檔；失敗記下不重試", async () => {
  const { convertSchedules, scheduleOverride } = await import("../src/schedule-convert.ts");
  const bucket = memR2();
  let calls = 0;
  let broken = false;
  const IMAGES = {
    info: async () => ({ width: 2048, height: 1152 }),
    input: () => ({
      transform: () => ({
        output: async (o: { format: string }) => {
          calls++;
          if (broken) throw new Error("x");
          return { response: () => new Response(new Uint8Array(o.format === "image/avif" ? 10 : 20)) };
        },
      }),
    }),
  } as unknown as Env["IMAGES"];
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: bucket, IMAGES };
  const keys = () => (bucket as unknown as { _keys: () => string[] })._keys();
  assert.deepEqual(scheduleOverride({ albumScope: "treasure", albumFormat: "avif", albumQuality: 60 }), { format: "avif", quality: 60 }, "試行範圍只有百寶箱也照樣套用");
  assert.equal(scheduleOverride({ albumScope: "off", albumFormat: "avif", albumQuality: 60 }), undefined, "相簿設定不啟用就照舊 JPEG");
  const res = await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub: "demo-admin" }) }), env);
  const admin = ((await res.json()) as { token: string }).token;
  const up = await handleApi(new Request(`https://learn.test/api/v2/admin/center-schedules?center=${encodeURIComponent("台北中心")}&ym=2026-11`, { method: "PUT", headers: { authorization: `Bearer ${admin}` }, body: jpeg as unknown as BodyInit }), env);
  assert.equal(up.status, 200);
  const row = await env.DB.prepare("SELECT image_key AS k FROM center_schedules WHERE ym = '2026-11'").first<{ k: string }>();
  assert.match(row!.k, /^schedule\/.+\.avif$/, "新上傳的課表存成 AVIF");
  // 舊課表（JPEG）
  await bucket.put("schedule/a/old1.jpg", jpeg.buffer, { httpMetadata: { contentType: "image/jpeg" } });
  await bucket.put("schedule/a/old2.jpg", jpeg.buffer, { httpMetadata: { contentType: "image/jpeg" } });
  await env.DB.prepare("INSERT INTO center_schedules (center_key, center_label, ym, image_key, edited_by) VALUES ('台北中心', '台北中心', '2026-05', 'schedule/a/old1.jpg', 'demo-admin'), ('台北中心', '台北中心', '2026-04', 'schedule/a/old2.jpg', 'demo-admin')").run();
  assert.equal(await convertSchedules(env), 2);
  const { results } = await env.DB.prepare("SELECT ym, image_key AS k, version FROM center_schedules WHERE ym IN ('2026-04', '2026-05') ORDER BY ym").all<{ ym: string; k: string; version: number }>();
  assert.ok(results.every((r) => r.k.endsWith(".avif") && r.version === 2), "換成 AVIF 新檔名、版本 +1");
  await flushTrash(env);
  assert.ok(!keys().includes("schedule/a/old1.jpg") && !keys().includes("schedule/a/old2.jpg"), "舊檔刪掉");
  await flushTrash(env);
  assert.ok(results.every((r) => keys().includes(r.k)), "新檔有存進去");
  const before = calls;
  assert.equal(await convertSchedules(env), 0, "都轉好了就不再處理");
  assert.equal(calls, before);
  // 轉檔失敗：原樣保留、記下來不再重試
  await bucket.put("schedule/a/bad.jpg", jpeg.buffer, { httpMetadata: { contentType: "image/jpeg" } });
  await env.DB.prepare("INSERT INTO center_schedules (center_key, center_label, ym, image_key, edited_by) VALUES ('台北中心', '台北中心', '2026-03', 'schedule/a/bad.jpg', 'demo-admin')").run();
  broken = true;
  assert.equal(await convertSchedules(env), 0);
  assert.equal((await env.DB.prepare("SELECT image_key AS k FROM center_schedules WHERE ym = '2026-03'").first<{ k: string }>())!.k, "schedule/a/bad.jpg");
  const tried = calls;
  assert.equal(await convertSchedules(env), 0);
  assert.equal(calls, tried, "失敗過的不再重試");
});
