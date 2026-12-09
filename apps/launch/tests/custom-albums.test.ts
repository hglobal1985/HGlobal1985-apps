import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-09：自建相簿（新增相簿）。超級管理員在相簿任何一層新增、可多層；中心底下的相簿開放給該中心能管理相片的人。
type R2Bucket = NonNullable<Env["MEDIA"]>;
const memR2 = (): R2Bucket => {
  const m = new Map<string, Uint8Array>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array) => void m.set(k, new Uint8Array(v as ArrayBuffer)),
    get: async (k: string) => (m.has(k) ? { body: new Response(m.get(k)! as unknown as BodyInit).body } : null),
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.byteLength } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [], truncated: false }),
  } as unknown as R2Bucket;
};
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 50 }, (_, i) => i)]);
type Folder = { id: string; kind: string; key: string; title: string; count: number; parent?: string; canEdit: boolean; canAddAlbum?: boolean; locked: boolean };
type Albums = { total: number; groups: { id: string; folders: Folder[] }[]; customs?: Folder[]; canAddAlbum?: boolean };

test("自建相簿：超級管理員多層新增、改名、上傳、刪空相簿；中心會長只能在自己中心底下新增", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: memR2() };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; bytes?: Uint8Array; json?: unknown } = {}) => {
    const res = await handleApi(
      new Request(`https://learn.test/api/v2${path}`, {
        method,
        headers: { ...(opts.json ? { "content-type": "application/json" } : {}), ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) },
        body: (opts.json ? JSON.stringify(opts.json) : opts.bytes) as unknown as BodyInit | undefined,
      }),
      env,
    );
    const text = await res.text();
    return { status: res.status, data: (text.startsWith("{") || text.startsWith("[") ? JSON.parse(text) : text) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { json: { sub } })).data.token;
  const [admin, pres, stu] = await Promise.all([login("demo-admin"), login("demo-president"), login("demo-student")]);

  // 相簿首頁：只有超級管理員能新增
  assert.equal((await call<Albums>("GET", "/albums", { token: admin })).data.canAddAlbum, true);
  assert.equal((await call<Albums>("GET", "/albums", { token: pres })).data.canAddAlbum, undefined);
  assert.equal((await call("POST", "/admin/custom-albums", { token: pres, json: { parent: "", name: "年會" } })).status, 403, "會長不能在相簿首頁新增");
  assert.equal((await call("POST", "/admin/custom-albums", { token: admin, json: { parent: "", name: "" } })).status, 400, "要有名稱");
  const top = await call<{ id: string; key: string }>("POST", "/admin/custom-albums", { token: admin, json: { parent: "", name: "2026 年會" } });
  assert.equal(top.status, 200);
  assert.equal((await call("POST", "/admin/custom-albums", { token: admin, json: { parent: "", name: "2026 年會" } })).status, 409, "同一層不可同名");
  // 多層：在剛建的相簿裡再建
  const sub = await call<{ id: string; key: string }>("POST", "/admin/custom-albums", { token: admin, json: { parent: top.data.id, name: "第一天" } });
  assert.equal(sub.status, 200);

  // 空相簿：訪客看不到，管理者看得到
  assert.equal((await call<Albums>("GET", "/albums")).data.customs, undefined, "空相簿不給訪客看");
  const adm = (await call<Albums>("GET", "/albums", { token: admin })).data;
  assert.deepEqual(adm.customs!.map((c) => [c.title, c.parent ?? ""]).sort(), [["2026 年會", ""], ["第一天", top.data.id]]);

  // 上傳：超級管理員可以，一般會員、別人不行（自建相簿只有我）
  assert.equal((await call("PUT", `/admin/cover-media?kind=course&key=${sub.data.key}&w=10&h=10`, { token: stu, bytes: jpeg })).status, 403);
  assert.equal((await call("PUT", `/admin/cover-media?kind=course&key=${sub.data.key}&w=10&h=10`, { token: admin, bytes: jpeg })).status, 200);
  const guest = (await call<Albums>("GET", "/albums")).data;
  assert.deepEqual(guest.customs!.map((c) => c.title).sort(), ["2026 年會", "第一天"], "底下有照片＝上層也顯示");
  assert.equal(guest.total, 1);
  const f = await call<{ folder: Folder; items: unknown[] }>("GET", `/albums/folder?id=${encodeURIComponent(sub.data.id)}`);
  assert.equal(f.status, 200);
  assert.equal(f.data.items.length, 1);
  assert.equal(f.data.folder.parent, top.data.id);

  // 改名、刪除：有東西不能刪；空的可以
  assert.equal((await call("PUT", `/admin/custom-albums/${top.data.id.slice(6)}`, { token: stu, json: { name: "x" } })).status, 403);
  assert.equal((await call("PUT", `/admin/custom-albums/${top.data.id.slice(6)}`, { token: admin, json: { name: "2026 寰宇年會" } })).status, 200);
  assert.equal((await call("DELETE", `/admin/custom-albums/${top.data.id.slice(6)}`, { token: admin })).status, 409, "有下一層相簿不能刪");
  assert.equal((await call("DELETE", `/admin/custom-albums/${sub.data.id.slice(6)}`, { token: admin })).status, 409, "有照片不能刪");
  const empty = await call<{ id: string }>("POST", "/admin/custom-albums", { token: admin, json: { parent: top.data.id, name: "空的" } });
  assert.equal((await call("DELETE", `/admin/custom-albums/${empty.data.id.slice(6)}`, { token: admin })).status, 200);

  // 中心底下：台北中心會長可以在台北中心的 EDM 相簿裡新增、上傳；台中中心不行
  await call("PUT", `/admin/cover-media?kind=center&key=${encodeURIComponent("台北中心")}&scope=edm&w=10&h=10`, { token: admin, bytes: jpeg });
  await call("PUT", `/admin/cover-media?kind=center&key=${encodeURIComponent("台中中心")}&scope=edm&w=10&h=10`, { token: admin, bytes: jpeg });
  const pa = (await call<Albums>("GET", "/albums", { token: pres })).data;
  const tp = pa.groups.flatMap((g) => g.folders).find((x) => x.title === "台北中心")!;
  const tc = pa.groups.flatMap((g) => g.folders).find((x) => x.title === "台中中心")!;
  assert.equal(tp.canAddAlbum, true, "自己中心可以新增相簿");
  assert.equal(tc.canAddAlbum, undefined, "別的中心不行");
  assert.equal((await call("POST", "/admin/custom-albums", { token: pres, json: { parent: tc.id, name: "活動" } })).status, 403);
  const ca = await call<{ id: string; key: string }>("POST", "/admin/custom-albums", { token: pres, json: { parent: tp.id, name: "活動" } });
  assert.equal(ca.status, 200);
  const cb = await call<{ id: string; key: string }>("POST", "/admin/custom-albums", { token: pres, json: { parent: ca.data.id, name: "12 月" } });
  assert.equal(cb.status, 200, "中心底下的相簿裡也能再新增");
  assert.equal((await call("PUT", `/admin/cover-media?kind=course&key=${cb.data.key}&w=10&h=10`, { token: pres, bytes: jpeg })).status, 200, "會長可上傳到自己中心的相簿");
  const after = (await call<Albums>("GET", "/albums")).data.customs!;
  assert.equal(after.find((c) => c.title === "活動")!.parent, tp.id, "顯示在台北中心 EDM 相簿裡");

  // 搜尋找得到的照片會帶自建相簿的位置
  const search = await call<{ items: { folderId: string }[] }>("GET", "/albums/search?q=zz");
  assert.equal(search.status, 200);
});
