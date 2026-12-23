import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { albumGroupPhotos, albumPhotosUnder, type AlbumFolder } from "../src/contract.ts";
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

test("自建相簿：相簿改唯讀後（杜杜龍 2026-12-20）任何人都不能新增、改名、刪除、上傳；舊的照樣看得到", async () => {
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
  const [admin, pres] = await Promise.all([login("demo-admin"), login("demo-president")]);
  // 一律擋下新增（超級管理員也一樣）
  for (const t of [admin, pres]) {
    const r = await call<{ error?: { code?: string } }>("POST", "/admin/custom-albums", { token: t, json: { parent: "", name: "新相簿" } });
    assert.equal(r.status, 403);
  }
  // 舊資料：改名、刪除、上傳都擋下；相簿清單照樣列出
  await env.DB.prepare("INSERT INTO custom_albums (id, parent, name, center_key, created_by) VALUES ('a1', '', '舊相簿', NULL, 'demo-admin')").run();
  assert.equal((await call("PUT", "/admin/custom-albums/a1", { token: admin, json: { name: "改名" } })).status, 403);
  assert.equal((await call("DELETE", "/admin/custom-albums/a1", { token: admin })).status, 403);
  assert.equal((await call("PUT", `/admin/cover-media?kind=course&key=${encodeURIComponent("alb:a1")}&scope=cover&w=10&h=10`, { token: admin, bytes: jpeg })).status, 403);
  const idx = (await call<Albums>("GET", "/albums", { token: admin })).data;
  assert.ok(idx.customs?.some((c) => c.title === "舊相簿"));
  // 最新上架：課程封面照片會列，自建相簿的照片不列；照片資訊有「用在哪裡」（前往課程頁）
  await env.DB.prepare("INSERT INTO courses (id, title, status) VALUES ('c1', '課程一', 'published')").run();
  await env.DB.prepare("INSERT INTO cover_media (id, owner_kind, owner_key, scope, kind, r2_key, width, height) VALUES ('m1', 'course', 'c1', 'cover', 'image', 'album/c1/a.jpg', 10, 10), ('m2', 'course', 'alb:a1', 'cover', 'image', 'album/x/b.jpg', 10, 10)").run();
  const recent = (await call<{ items: { id: string; folderTitle: string }[] }>("GET", "/albums/recent", { token: admin })).data;
  assert.deepEqual(recent.items.map((x) => x.id), ["m1"]);
  const info = (await call<{ usedAt?: { label: string; href: string }[]; canEdit?: boolean }>("GET", "/cover-media/m1/info", { token: admin })).data;
  assert.ok(info.usedAt?.some((u) => u.href === "/course/c1"), JSON.stringify(info.usedAt));
});

// 杜杜龍 2026-12-23「先做 6」：課程頁色帶的總數＝相簿首頁每個格子的張數加起來；不列出來的不算。
test("相簿張數：類別格子加起來＝總數；非寰宇、Line儲存櫃不算，自建相簿各層都算", () => {
  const f = (id: string, count: number, parent?: string, more: Partial<AlbumFolder> = {}): AlbumFolder => ({ id, kind: "album", key: id, title: id, groupId: "album", count, thumb: null, thumbs: [], locked: false, canEdit: false, ...(parent === undefined ? {} : { parent }), ...more }) as AlbumFolder;
  const customs = [f("a", 2, ""), f("b", 3, "a"), f("c", 4, "center:x:edm"), f("d", 5, "group:edm"), f("line", 9, "", { hidden: true }), f("m", 99, "line"), f("non", 0, "group:person", { superOnly: true }), f("p2", 7, "non")];
  const under = albumPhotosUnder(customs);
  const edm = { id: "edm", label: "中心 EDM", folders: [f("center:x:edm", 10), f("center:y:edm", 20)] };
  const person = { id: "person", label: "人物封面照", folders: [f("person:1", 1)] };
  assert.equal(under("center:x:edm"), 4);
  assert.equal(albumGroupPhotos(edm, under), 39);
  assert.equal(albumGroupPhotos(person, under), 1, "只有超級管理員看得到的不算，大家看到的數字一樣");
  assert.equal(under(""), 5);
});
