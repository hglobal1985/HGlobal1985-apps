import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { cleanSlug } from "../src/core/album-paths.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-11：「檔案與相簿」每個資料夾有自己的網址（繼承上一層），每一層可以自訂。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: new Uint8Array(v as ArrayBuffer), httpMetadata: o?.httpMetadata }),
    get: async (k: string) => (m.has(k) ? { ...m.get(k)!, body: new Response(m.get(k)!.body as unknown as BodyInit).body } : null),
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.body.byteLength, httpMetadata: m.get(k)!.httpMetadata } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [], truncated: false }),
  } as unknown as R2Bucket;
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 50 }, (_, i) => i)]);

test("網址名稱：去掉空白與符號", () => {
  assert.equal(cleanSlug("  12月 領袖/會議？ "), "12月-領袖-會議");
  assert.equal(cleanSlug("Line儲存櫃"), "Line儲存櫃");
  assert.equal(cleanSlug("///"), "");
});

test("檔案與相簿：每一層的網址、用網址找位置、自訂網址名稱", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: memR2() };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown; bytes?: Uint8Array } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { ...(opts.bytes ? {} : { "content-type": "application/json" }), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: (opts.bytes as unknown as BodyInit) ?? (opts.body === undefined ? undefined : JSON.stringify(opts.body)) }), env);
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [admin, student, desk] = await Promise.all(["demo-admin", "demo-student", "demo-desk"].map(login));
  type Folder = { id: string; kind: string; title: string; path?: string; parent?: string };
  type Albums = { groups: { id: string; path?: string; folders: Folder[] }[]; customs?: Folder[]; recipePath?: string; canEditUrl?: boolean };
  type Res = { kind: string; group: string | null; folderId: string | null; owner?: string; lockerFolderId?: string; listed?: boolean };
  const resolve = async (p: string, token?: string) => (await call<Res>("GET", `/albums/resolve?path=${encodeURIComponent(p)}`, { token })).data;
  const C = encodeURIComponent("台北中心");

  // 準備：中心 EDM 一張（才有「中心 EDM」類別與資料夾）、一個自建相簿、一位會員的儲存櫃與資料夾
  assert.equal((await call("PUT", `/admin/cover-media?kind=center&key=${C}&scope=edm&w=100&h=100`, { token: admin, bytes: jpeg })).status, 200);
  // 相簿改唯讀（杜杜龍 2026-12-20）後不能從網址新增自建相簿：直接放一筆舊資料，確認舊的自建相簿網址照樣可用
  assert.equal((await call("POST", "/admin/custom-albums", { token: admin, body: { parent: "", name: "新的" } })).status, 403);
  await env.DB.prepare("INSERT INTO custom_albums (id, parent, name, center_key, created_by) VALUES ('old1', '', '年會 花絮', NULL, 'demo-admin')").run();
  await call("GET", "/locker/mine", { token: student });
  const f1 = (await call<{ id: string }>("POST", "/locker/folders", { token: student, body: { owner: "demo-student", name: "12月 會議" } })).data.id;
  await call("POST", "/locker/links", { token: student, body: { owner: "demo-student", folderId: f1, url: "https://example.com/a", name: "連結" } });

  // 預設網址：類別用代碼、資料夾與相簿用名稱（空白換成連字號）、會員儲存櫃在「Line儲存櫃」底下
  let idx = (await call<Albums>("GET", "/albums", { token: admin })).data;
  assert.equal(idx.canEditUrl, true);
  assert.equal(idx.recipePath, "recipe");
  const edm = idx.groups.find((g) => g.id === "edm")!;
  assert.equal(edm.path, "edm");
  assert.equal(edm.folders[0]!.path, "edm/台北中心");
  const custom = idx.customs!.find((c) => c.title === "年會 花絮")!;
  assert.equal(custom.path, "年會-花絮");
  const root = idx.customs!.find((c) => c.title === "Line儲存櫃")!;
  assert.equal(root.path, "Line儲存櫃");
  assert.equal(idx.customs!.find((c) => c.id === "locker:demo-student")!.path, "Line儲存櫃/測試學員");
  assert.equal((await call<Albums>("GET", "/albums", { token: desk })).data.canEditUrl, undefined);

  // 用網址找位置（不分大小寫）
  assert.deepEqual(await resolve(""), { kind: "home", group: null, folderId: null });
  assert.deepEqual(await resolve("EDM"), { kind: "group", group: "edm", folderId: null });
  assert.deepEqual(await resolve("recipe"), { kind: "group", group: "recipe", folderId: null });
  assert.deepEqual(await resolve("edm/台北中心"), { kind: "folder", group: "edm", folderId: edm.folders[0]!.id });
  assert.deepEqual(await resolve("年會-花絮", admin), { kind: "folder", group: null, folderId: custom.id });
  assert.deepEqual(await resolve("line儲存櫃/測試學員/12月-會議", student), { kind: "locker", group: null, folderId: "locker:demo-student", owner: "demo-student", lockerFolderId: f1, listed: true });
  // 新資料夾、新檔案預設「公開」（杜杜龍 2026-12-21）：訪客也列得到
  assert.equal((await resolve("line儲存櫃/測試學員/12月-會議")).listed, true);
  assert.equal((await resolve("沒有這個")).kind, "none");

  // 儲存櫃畫面帶出每一層的網址
  type View = { lockerPath: string | null; lockerSlug: string; rootPath: string | null; folders: { id: string; path?: string | null }[]; crumbs: { path?: string | null }[] };
  let v = (await call<View>("GET", "/locker/view?owner=demo-student", { token: student })).data;
  assert.equal(v.rootPath, "Line儲存櫃");
  assert.equal(v.lockerPath, "Line儲存櫃/測試學員");
  assert.equal(v.folders[0]!.path, "Line儲存櫃/測試學員/12月-會議");

  // 自訂每一層：只有超級管理員；同一層不能撞名；空白改回預設
  const setSlug = (target: string, slug: string, token = admin) => call("PUT", "/admin/albums/slug", { token, body: { target, slug } });
  assert.equal((await setSlug(root.id, "line", desk)).status, 403);
  assert.equal((await setSlug(root.id, "line")).status, 200);
  assert.equal((await setSlug("group:edm", "poster")).status, 200);
  assert.equal((await setSlug(custom.id, "LINE")).status, 409, "和同一層的 Line儲存櫃撞名");
  assert.equal((await setSlug(custom.id, "poster")).status, 409, "和類別撞名");
  assert.equal((await setSlug(custom.id, "///")).status, 400);
  assert.equal((await setSlug(edm.folders[0]!.id, "tp")).status, 200);
  assert.equal((await setSlug("locker:demo-student", "x")).status, 400, "會員儲存櫃在儲存櫃設定裡改");
  idx = (await call<Albums>("GET", "/albums", { token: admin })).data;
  assert.equal(idx.groups.find((g) => g.id === "edm")!.folders[0]!.path, "poster/tp", "下一層繼承上一層的新網址");
  assert.equal(idx.customs!.find((c) => c.id === "locker:demo-student")!.path, "line/測試學員");
  assert.deepEqual(await resolve("poster/tp"), { kind: "folder", group: "edm", folderId: edm.folders[0]!.id });
  assert.equal((await resolve("edm/台北中心")).kind, "none", "舊的預設網址不再指到它");
  assert.equal((await setSlug("group:edm", "")).status, 200);
  assert.equal((await call<Albums>("GET", "/albums")).data.groups.find((g) => g.id === "edm")!.path, "edm");

  // 儲存櫃與裡面資料夾的網址名稱：主人自己改
  const lockerSlug = (body: Record<string, unknown>, token = student) => call<{ ok: boolean; slug?: string }>("PUT", "/locker/slug", { token, body: { owner: "demo-student", ...body } });
  assert.equal((await lockerSlug({ slug: "ming" }, desk)).status, 403);
  assert.equal((await lockerSlug({ slug: "ming" })).status, 200);
  assert.equal((await lockerSlug({ folderId: f1, slug: "dec" })).status, 200);
  v = (await call<View>("GET", `/locker/view?owner=demo-student&folder=${f1}`, { token: student })).data;
  assert.equal(v.lockerPath, "line/ming");
  assert.equal(v.crumbs[0]!.path, "line/ming/dec");
  assert.equal((await resolve("line/ming/dec")).lockerFolderId, f1);
  const f2 = (await call<{ id: string }>("POST", "/locker/folders", { token: student, body: { owner: "demo-student", name: "另一個" } })).data.id;
  assert.equal((await lockerSlug({ folderId: f2, slug: "DEC" })).status, 409, "同一層資料夾不能撞名");
  assert.equal((await lockerSlug({ slug: "" })).data.slug, "測試學員", "空白＝改回姓名");

  // 沒有公開內容的儲存櫃：不列在別人（不到白金）的總覽，但網址還是找得到是誰的；進去只看得到公開的（這裡一個都沒有）
  // 新檔案、新資料夾預設公開（杜杜龍 2026-12-21）：這裡測「沒有公開內容」，先把它們改成我的團隊
  await env.DB.prepare("UPDATE locker_items SET level = 'team' WHERE owner_sub = 'demo-student'").run();
  await env.DB.prepare("UPDATE locker_folders SET level = 'team' WHERE owner_sub = 'demo-student'").run();
  await env.DB.prepare("UPDATE lockers SET center_key = 'other-center' WHERE owner_sub = 'demo-student'").run(); // 同中心會看得到全部（杜杜龍 2026-12-12），這裡測不同中心
  const hidden = await resolve("line/測試學員", desk);
  assert.equal(hidden.kind, "locker");
  assert.equal(hidden.listed, false);
  const dv = await call<{ items: unknown[]; folders: unknown[]; locker: { tier: number } }>("GET", "/locker/view?owner=demo-student", { token: desk });
  assert.equal(dv.status, 200);
  assert.deepEqual([dv.data.locker.tier, dv.data.items.length, dv.data.folders.length], [0, 0, 0]);
  const gv = await call<{ items: unknown[] }>("GET", "/locker/view?owner=demo-student");
  assert.deepEqual([gv.status, gv.data.items.length], [200, 0], "訪客進得去，但只看得到「公開」的（這裡一個都沒有）");
});
