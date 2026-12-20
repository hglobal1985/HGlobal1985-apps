import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { flushTrash } from "./trash-helper.ts";

// 杜杜龍 2026-12-07：課程頁「人物」名片、分享者人物封面照、相簿「人物封面照」。
type R2Bucket = NonNullable<Env["MEDIA"]>;
function memR2(): R2Bucket & { _keys: () => string[] } {
  const m = new Map<string, { body: Uint8Array; httpMetadata?: { contentType?: string } }>();
  return {
    put: async (k: string, v: ArrayBuffer | Uint8Array, o?: { httpMetadata?: { contentType?: string } }) => void m.set(k, { body: new Uint8Array(v as ArrayBuffer), httpMetadata: o?.httpMetadata }),
    get: async (k: string) => (m.has(k) ? { ...m.get(k)!, body: new Response(m.get(k)!.body as unknown as BodyInit).body } : null),
    head: async (k: string) => (m.has(k) ? { size: m.get(k)!.body.byteLength, httpMetadata: m.get(k)!.httpMetadata } : null),
    delete: async (k: string) => void m.delete(k),
    list: async () => ({ objects: [...m.keys()].map((key) => ({ key, size: 1 })), truncated: false }),
    _keys: () => [...m.keys()],
  } as unknown as R2Bucket & { _keys: () => string[] };
}
const jpeg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, ...Array.from({ length: 50 }, (_, i) => i)]);

test("課程頁「人物」：需登入、只算看得到的課程、手動獎銜職稱取最近一筆、教材多的排前面", async () => {
  const db = createTestDb();
  const env = { DB: db, DEMO_LOGIN: "on" } as never;
  const login = async (sub: string) => ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token;
  const get = async (path: string, token?: string) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { headers: token ? { authorization: `Bearer ${token}` } : {} }), env);
    return { status: res.status, data: (await res.json()) as Record<string, any> };
  };
  assert.equal((await get("/people/list")).status, 401); // 未登入擋下
  const rank = (await db.prepare("SELECT code, name FROM ranks WHERE code <> 'none' ORDER BY sort_order LIMIT 1").first<{ code: string; name: string }>())!;
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('pp1', '人物課一', 'published', 'all'), ('pp2', '人物課二', 'published', 'all'), ('pp3', '只限連結', 'published', 'link_login')").run();
  await db
    .prepare(
      `INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer, sharer_rank, sharer_title, event_date, extra_sharers) VALUES
       ('pq1', 'pp1', 0, '舊的', 'material', 'youtube', '名片甲', '', '舊職稱', '2025-01-01', '[]'),
       ('pq2', 'pp2', 0, '新的', 'material', 'youtube', '名片 甲', ?1, '新職稱', '2026-01-01', '[]'),
       ('pq3', 'pp1', 1, '別人的', 'material', 'youtube', '名片乙', '', '', '2026-02-01', ?2),
       ('pq4', 'pp3', 0, '看不到', 'material', 'youtube', '名片丙', '', '', '2026-03-01', '[]')`,
    )
    .bind(rank.code, JSON.stringify([{ name: "名片甲", rank: "", title: "" }]))
    .run();
  const t = await login("demo-student");
  const r = await get("/people/list", t);
  assert.equal(r.status, 200);
  const people = r.data.people as { key: string; name: string; lessons: number; courses: number; rankName: string; title: string; center: string; photoUrl: string | null; bound: boolean }[];
  const a = people.find((p) => p.key === "名片甲")!;
  assert.equal(a.lessons, 3); // 主分享者兩堂（名字有空白也算同一人）＋其他分享者一堂
  assert.equal(a.courses, 2);
  assert.equal(a.rankName, rank.name); // 最近一筆手動獎銜
  assert.equal(a.title, "新職稱");
  assert.equal(a.center, ""); // 沒綁定沒有中心
  assert.equal(a.bound, false);
  assert.equal(people[0]!.key, "名片甲"); // 教材多的排前面
  assert.ok(!people.some((p) => p.key === "名片丙"), "只限連結的課程不算");
});

test("分享者人物封面照：設定頁上傳原圖與裁切封面、取代舊檔、音檔與相簿與認識他都用它、移除後退回音檔封面", async () => {
  const db = createTestDb();
  const bucket = memR2();
  const env: Env = { DB: db, DEMO_LOGIN: "on", MEDIA: bucket };
  const login = async (sub: string) => ((await (await handleApi(new Request("https://learn.test/api/v2/auth/demo", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sub }) }), env)).json()) as { token: string }).token;
  const call = async (method: string, path: string, token?: string, body?: BodyInit) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: token ? { authorization: `Bearer ${token}` } : {}, body }), env);
    return { status: res.status, data: (await res.json().catch(() => ({}))) as Record<string, any> };
  };
  const admin = await login("demo-admin");
  const learner = await login("demo-student");
  await db.prepare("INSERT INTO courses (id, title, status, view_scope) VALUES ('ph1', '音檔課', 'published', 'all')").run();
  await db.prepare("INSERT INTO lessons (id, course_id, position, title, kind, media_type, sharer, cover_key, art_version) VALUES ('pa1', 'ph1', 0, '有封面', 'material', 'audio', '照片甲', 'lesson/pa1/old.jpg', 3), ('pa2', 'ph1', 1, '沒封面', 'material', 'audio', '照片 甲', NULL, 1)").run();
  await bucket.put("lesson/pa1/old.jpg", jpeg.buffer);

  assert.equal((await call("PUT", "/admin/sharers/photo?name=照片甲&part=original", learner, jpeg)).status, 403); // 一般會員不行
  // 分享者本人（已綁定這個名字的會員）可以自己管理人物照（杜杜龍 2026-12-07）
  await db.prepare("INSERT INTO sharer_links (name_key, sharer_name, member_sub, member_name, created_by) VALUES ('照片乙', '照片乙', 'demo-student', '學員', 'x')").run();
  assert.deepEqual((await call("GET", "/my/sharer-names", learner)).data, { names: ["照片乙"], photos: [] });
  const selfUp = await call("PUT", "/admin/sharers/photo?name=照片乙&part=original", learner, jpeg);
  assert.equal(selfUp.status, 200);
  assert.equal((await call("PUT", `/admin/sharers/photo?name=照片乙&part=cover&id=${selfUp.data.id}`, learner, jpeg)).status, 200);
  assert.equal(((await call("GET", "/admin/sharer-photo?name=照片乙", learner)).data.photo.items as unknown[]).length, 1);
  assert.equal((await call("GET", "/admin/sharer-photo?name=照片甲", learner)).status, 403, "別人的人物照不能看管理資料");
  assert.equal((await call("DELETE", `/admin/sharers/photo?name=照片乙&id=${selfUp.data.id}`, learner)).status, 200);
  // 還沒設定：沿用最近一堂音檔的封面
  let list = (await call("GET", "/admin/sharers", admin)).data.sharers as { key: string; photo: { url: string; official: boolean } | null }[];
  assert.ok(list.find((x) => x.key === "照片甲")!.photo!.url.includes("lesson%2Fpa1%2Fold.jpg"));
  assert.equal(list.find((x) => x.key === "照片甲")!.photo!.official, false);

  const up = await call("PUT", "/admin/sharers/photo?name=照片甲&part=original&crop=1,2,30,30", admin, jpeg);
  assert.equal(up.status, 200);
  const pid = up.data.id as string;
  assert.ok(pid);
  assert.equal((await call("PUT", "/admin/sharers/photo?name=照片甲&part=cover", admin, jpeg)).status, 400); // 封面要指定哪一張
  assert.equal((await call("PUT", `/admin/sharers/photo?name=照片甲&part=cover&id=${pid}`, admin, jpeg)).status, 200);
  const row = (await db.prepare("SELECT photo_key, photo_crop, cover_key FROM sharer_photos WHERE name_key = '照片甲'").first<{ photo_key: string; photo_crop: string; cover_key: string }>())!;
  assert.match(row.photo_key, /^lesson\/sharer\/orig-/);
  assert.match(row.cover_key, /^lesson\/sharer\//);
  assert.deepEqual(JSON.parse(row.photo_crop), { x: 1, y: 2, w: 30, h: 30 });
  const after = ((await call("GET", "/admin/sharers", admin)).data.sharers as { key: string; photo: { items: { id: string }[]; urls: string[] } }[]).find((x) => x.key === "照片甲")!.photo;
  assert.deepEqual(after.items.map((x) => x.id), [pid]);
  assert.equal(after.urls.length, 2, "照片池＝設定頁的人物照＋音檔上傳的封面");

  // 只改裁切（空白內容）不換檔；再上傳一次會刪掉舊檔
  assert.equal((await call("PUT", `/admin/sharers/photo?name=照片甲&part=original&crop=0,0,40,40&id=${pid}`, admin, new Uint8Array())).status, 200);
  assert.equal((await db.prepare("SELECT photo_key FROM sharer_photos WHERE name_key = '照片甲'").first<{ photo_key: string }>())!.photo_key, row.photo_key);
  assert.equal((await call("PUT", `/admin/sharers/photo?name=照片甲&part=cover&id=${pid}`, admin, jpeg)).status, 200);
  await flushTrash(env);
  assert.ok(!bucket._keys().includes(row.cover_key), "舊的封面檔要刪掉");

  // 音檔封面：有自己上傳的封面＝固定用它（杜杜龍 2026-12-11）；沒有＝每次從照片池隨機（2026-12-07）；自己的封面另外回 ownCoverUrl 給編輯畫面
  const cover = (await db.prepare("SELECT cover_key FROM sharer_photos WHERE name_key = '照片甲'").first<{ cover_key: string }>())!.cover_key;
  const shown = { pa1: new Set<string>(), pa2: new Set<string>() };
  for (let i = 0; i < 30; i++) {
    const d = (await call("GET", "/courses/ph1", admin)).data as { lessons: { id: string; coverUrl: string; ownCoverUrl?: string; sharerPhotoCount?: number }[] };
    for (const id of ["pa1", "pa2"] as const) shown[id].add(d.lessons.find((l) => l.id === id)!.coverUrl.includes("old.jpg") ? "old" : d.lessons.find((l) => l.id === id)!.coverUrl.includes(encodeURIComponent(cover)) ? "own" : "?");
    if (i === 0) {
      assert.ok(d.lessons.find((l) => l.id === "pa1")!.ownCoverUrl!.includes("old.jpg"));
      assert.equal(d.lessons.find((l) => l.id === "pa2")!.ownCoverUrl, undefined);
      assert.equal(d.lessons.find((l) => l.id === "pa2")!.sharerPhotoCount, 2);
    }
  }
  assert.deepEqual([...shown.pa1].sort(), ["old"], "自己上傳封面的音檔固定用自己的（杜杜龍 2026-12-11）");
  assert.deepEqual([...shown.pa2].sort(), ["old", "own"]);
  // 教材編輯畫面：回整個照片池
  assert.equal(((await call("GET", "/admin/sharer-photo?name=照片 甲", admin)).data.urls as string[]).length, 2);
  // 公開圖片網址服務它（使用中）
  assert.equal((await handleApi(new Request(`https://learn.test/api/v2/media/pub?k=${encodeURIComponent(cover)}&v=1`), env)).status, 200);
  // 相簿「人物封面照」：一個人一個資料夾，含正式人物照＋音檔封面；只能看
  const albums = (await call("GET", "/albums", admin)).data as { groups: { id: string; label: string; folders: { id: string; count: number; canEdit: boolean }[] }[] };
  const g = albums.groups.find((x) => x.id === "person")!;
  assert.equal(g.label, "人物封面照");
  const f = g.folders.find((x) => x.id === "person:照片甲")!;
  assert.equal(f.count, 1); // 只放上傳時的原始照片；裁切後的大頭照、沒有原始檔的舊音檔封面不放（杜杜龍 2026-12-07）
  assert.equal(f.canEdit, false);
  const albumItems = (await call("GET", `/albums/folder?id=${encodeURIComponent(f.id)}`, admin)).data.items as { url: string }[];
  assert.equal(albumItems.length, 1);
  assert.ok(albumItems[0]!.url.includes("orig-"), "相簿放原始照片");
  // 封面庫：人物封面照含正式人物照，原圖（edmUrl）用原始照片
  const lib = (await call("GET", "/admin/cover-library", admin)).data as { people: { id: string; edmUrl: string | null }[]; unused: { key: string }[] };
  assert.ok(lib.people.some((p) => p.id === `sharer:${pid}` && p.edmUrl?.includes("orig-")));
  assert.ok(!lib.unused.some((u) => u.key.startsWith("lesson/sharer/")), "使用中的人物照不能被當成未使用");

  // 一人可以多張（杜杜龍 2026-12-07）：再新增一張，兩張都列出、每次讀取隨機挑一張
  const up2 = await call("PUT", "/admin/sharers/photo?name=照片 甲&part=original", admin, jpeg);
  const pid2 = up2.data.id as string;
  assert.ok(pid2 && pid2 !== pid);
  assert.equal((await call("PUT", `/admin/sharers/photo?name=照片甲&part=cover&id=${pid2}`, admin, jpeg)).status, 200);
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM sharer_photos WHERE name_key = '照片甲'").first<{ n: number }>())!.n, 2);
  const two = ((await call("GET", "/admin/sharers", admin)).data.sharers as { key: string; photo: { url: string; urls: string[]; items: { id: string }[] } }[]).find((x) => x.key === "照片甲")!.photo;
  assert.deepEqual(two.items.map((x) => x.id), [pid, pid2]);
  assert.equal(two.urls.length, 3);
  assert.ok(two.urls.includes(two.url));
  const seen = new Set<string>();
  for (let i = 0; i < 30; i++) seen.add(((await call("GET", "/admin/sharer-photo?name=照片甲", admin)).data.url as string));
  assert.equal(seen.size, 3, "每次讀取隨機挑一張");
  const card = ((await call("GET", "/people/list", admin)).data.people as { key: string; photoUrls: string[] }[]).find((x) => x.key === "照片甲")!;
  assert.equal(card.photoUrls.length, 3);
  // 只刪其中一張
  assert.equal((await call("DELETE", `/admin/sharers/photo?name=照片甲&id=${pid2}`, admin)).status, 200);
  assert.deepEqual((await db.prepare("SELECT id FROM sharer_photos WHERE name_key = '照片甲'").all<{ id: string }>()).results.map((r) => r.id), [pid]);

  // 移除全部：檔案一起刪，退回最近一堂音檔的封面
  assert.equal((await call("DELETE", "/admin/sharers/photo?name=照片甲", admin)).status, 200);
  await flushTrash(env);
  assert.ok(!bucket._keys().some((k) => k.startsWith("lesson/sharer/")));
  list = (await call("GET", "/admin/sharers", admin)).data.sharers;
  assert.equal(list.find((x) => x.key === "照片甲")!.photo!.official, false);
});
