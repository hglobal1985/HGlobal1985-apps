import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createWorker } from "../src/worker.ts";
import { createTestDb } from "./sqlite-d1.ts";

const html = '<!doctype html><html><head><title>寰宇行動大學</title></head><body><div id="root"></div></body></html>';
const files = { "/index.html": { type: "text/html; charset=utf-8", data: btoa(unescape(encodeURIComponent(html))) } };

test("教育中心自訂名稱：權限、讀取、還原預設、分享標題同步", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const admin = await login("demo-admin");
  const president = await login("demo-president"); // 台北中心會長
  const student = await login("demo-student");

  assert.equal((await call("PUT", "/admin/center-name?center=台北中心", student, { name: "亂改" })).status, 403);
  assert.equal((await call("PUT", "/admin/center-name?center=台中中心", president, { name: "別人家" })).status, 403);
  assert.equal((await call("PUT", "/admin/center-name?center=台北中心", president, { name: "大台北教育中心" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-names", student)).data, { 台北中心: "大台北教育中心" });
  // 分享預覽標題用自訂名稱
  await env.DB.prepare("INSERT INTO short_links (slug, kind, value) VALUES ('tp', 'center', '台北中心')").run();
  const w = createWorker(files);
  assert.match(await (await w.fetch(new Request("https://learn.test/tp"), env)).text(), /property="og:title" content="大台北教育中心 \| 寰宇行動大學 🎓"/);
  // 英文縮寫網址只有最高權限管理員能改（中心會長也不行）
  assert.equal((await call("PUT", "/admin/short-links", president, { kind: "center", value: "台北中心", slug: "tpe" })).status, 403);
  // 總部可以改任何中心；空白＝還原預設
  assert.equal((await call("PUT", "/admin/center-name?center=台中中心", admin, { name: "中部教育中心" })).status, 200);
  assert.equal((await call("PUT", "/admin/center-name?center=台北中心", admin, { name: "  " })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-names", student)).data, { 台中中心: "中部教育中心" });
  assert.match(await (await w.fetch(new Request("https://learn.test/tp"), env)).text(), /property="og:title" content="台北中心 \| 寰宇行動大學 🎓"/);
});

test("教育中心地址：權限（同中心 EDM）、讀取、清除", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const [admin, president, student] = await Promise.all(["demo-admin", "demo-president", "demo-student"].map(login));
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", student, { address: "亂改" })).status, 403);
  assert.equal((await call("PUT", "/admin/center-info?center=台中中心", president, { address: "別人家" })).status, 403);
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { address: " 台北市中山區某某路 1 號 " })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-info", student)).data, { 台北中心: "台北市中山區某某路 1 號" });
  assert.equal((await call("GET", "/center-info")).status, 401);
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", admin, { address: "" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-info", student)).data, {}, "空白＝清除");
  // 地址的地圖網址（杜杜龍 2026-12-11）：只收 https；和地址、停車互不影響。
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { address: "台北市某路 1 號", addressUrl: "https://maps.app.goo.gl/x" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-address-url", student)).data, { 台北中心: "https://maps.app.goo.gl/x" });
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { addressUrl: "javascript:alert(1)" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-address-url", student)).data, {}, "不是 https 的網址不收");
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-info", student)).data, { 台北中心: "台北市某路 1 號" }, "改網址不動地址文字");
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", admin, { address: "" })).status, 200);
  // 停車資訊（杜杜龍 2026-12-11）：只改有帶的欄位，地址和停車互不影響；兩個都空就清掉。
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { address: "台北市某路 1 號" })).status, 200);
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { parking: " 地下室 B1 " })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-parking", student)).data, { 台北中心: "地下室 B1" });
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-info", student)).data, { 台北中心: "台北市某路 1 號" }, "改停車不動地址");
  assert.equal((await call("GET", "/center-parking")).status, 401);
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { address: "" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-parking", student)).data, { 台北中心: "地下室 B1" }, "清地址不動停車");
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { parking: [" B1 ", "", "https://maps.app.goo.gl/x"] })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-parking", student)).data, { 台北中心: "B1\nhttps://maps.app.goo.gl/x" }, "多筆停車資訊，空白的去掉");
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { parking: "" })).status, 200);
  assert.deepEqual((await call<Record<string, string>>("GET", "/center-parking", student)).data, {});
});

test("停車場清單：建立、中心帶入（分鐘自己填）、清單改了中心跟著改、刪清單（杜杜龍 2026-12-16）", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const [admin, president, student] = await Promise.all(["demo-admin", "demo-president", "demo-student"].map(login));
  type L = { id: string; name: string; entries: string[]; centers: string[] };
  const lists = [{ name: "民權西路", entries: [{ name: "冠價停車場", url: "https://maps.app.goo.gl/a" }, { name: "嘟嘟房天祥站", url: "javascript:x" }] }];
  assert.equal((await call("PUT", "/admin/parking-lists", president, { lists })).status, 403, "只有超級管理員");
  const r = await call<{ lists: L[] }>("PUT", "/admin/parking-lists", admin, { lists });
  assert.equal(r.status, 200);
  const id = r.data.lists[0]!.id;
  assert.deepEqual(r.data.lists[0]!.entries, ["冠價停車場｜https://maps.app.goo.gl/a", "嘟嘟房天祥站"], "網址只收 https");
  assert.equal((await call<{ lists: L[] }>("GET", "/parking-lists", student)).data.lists.length, 1);
  // 中心帶入清單：名稱網址以清單為準，分鐘用這次填的
  assert.equal((await call("PUT", "/admin/center-info?center=台北中心", president, { parking: ["冠價停車場｜https://x｜3", "嘟嘟房天祥站｜｜5"], parkingList: id })).status, 200);
  const park = async () => (await call<Record<string, string>>("GET", "/center-parking", student)).data["台北中心"];
  assert.equal(await park(), "冠價停車場｜https://maps.app.goo.gl/a｜3\n嘟嘟房天祥站｜｜5");
  assert.deepEqual((await call<{ lists: L[] }>("GET", "/parking-lists", student)).data.lists[0]!.centers, ["台北中心"]);
  // 清單改了：用它的中心跟著改，分鐘保留
  await call("PUT", "/admin/parking-lists", admin, { lists: [{ id, name: "民權西路", entries: [{ name: "嘟嘟房天祥站", url: "https://maps.app.goo.gl/b" }, { name: "新停車場", url: "" }] }] });
  assert.equal(await park(), "嘟嘟房天祥站｜https://maps.app.goo.gl/b｜5\n新停車場");
  // 自己編輯（沒帶 parkingList）＝不再跟著清單
  await call("PUT", "/admin/center-info?center=台北中心", president, { parking: ["自己的"] });
  assert.deepEqual((await call<{ lists: L[] }>("GET", "/parking-lists", student)).data.lists[0]!.centers, []);
  // 再用清單，然後刪掉清單：停車資訊保留
  await call("PUT", "/admin/center-info?center=台北中心", president, { parking: [], parkingList: id });
  await call("PUT", "/admin/parking-lists", admin, { lists: [] });
  assert.equal(await park(), "嘟嘟房天祥站｜https://maps.app.goo.gl/b\n新停車場");
});
