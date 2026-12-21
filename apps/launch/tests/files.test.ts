// 檔案總管第一階段（杜杜龍 2026-12-19）：指紋比對不重複存、分段續傳、誰看得到、品牌、回收桶、版本、訂閱通知、和會員儲存櫃互不干擾。
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { FileCoverStatus, FileHome, FileList, FileNoCover, FileSimilarGroup, FileUsage, FileTrashRow, FileUploadStart } from "../src/contract/files.ts";
import { fileTypeOf, isVideoSiteUrl, linkGuess } from "../src/contract/files.ts";
import { canvaType, classifyLinks, type LinkDeps } from "../src/core/link-type.ts";
import type { LockerItemPage } from "../src/contract/locker.ts";
import { notifyBrands, purgeExpiredTrash } from "../src/core/files.ts";
import { runScan } from "../src/core/files-scan.ts";
import { saveSearchSettings } from "../src/search-settings.ts";
import { readDocImages, readDocPages, type DocReader } from "../src/core/doc-text.ts";
import { coverStatus, renderDocCovers, type CoverShot } from "../src/core/doc-cover.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

function fakeR2() {
  const objects = new Map<string, Uint8Array>();
  const uploads = new Map<string, { key: string; parts: Map<number, Uint8Array> }>();
  const bucket = {
    async head(k: string) { const o = objects.get(k); return o ? { size: o.byteLength } : null; },
    async get(k: string) { const o = objects.get(k); return o ? { size: o.byteLength, httpMetadata: {}, body: new Response(o as Uint8Array<ArrayBuffer>).body! } : null; },
    async delete(k: string) { objects.delete(k); },
    async put(k: string, v: ArrayBuffer) { objects.set(k, new Uint8Array(v)); },
    async list() { return { objects: [], truncated: false }; },
    async createMultipartUpload(key: string) { const id = `u${uploads.size + 1}`; uploads.set(id, { key, parts: new Map() }); return { uploadId: id }; },
    resumeMultipartUpload(key: string, id: string) {
      const u = uploads.get(id)!;
      return {
        async uploadPart(n: number, v: ArrayBuffer) { u.parts.set(n, new Uint8Array(v)); return { partNumber: n, etag: `e${n}` }; },
        async complete(parts: { partNumber: number }[]) {
          const chunks = parts.sort((a, b) => a.partNumber - b.partNumber).map((p) => u.parts.get(p.partNumber)!);
          const data = new Uint8Array(chunks.reduce((n, c) => n + c.byteLength, 0));
          let off = 0;
          for (const c of chunks) (data.set(c, off), (off += c.byteLength));
          objects.set(key, data);
        },
        async abort() { uploads.delete(id); },
      };
    },
  };
  return { bucket: bucket as never, objects };
}
const sha = (b: Uint8Array) => createHash("sha256").update(b).digest("hex");
const bytes = (s: string) => new TextEncoder().encode(s);

function setup() {
  const r2 = fakeR2();
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on", MEDIA: r2.bucket, MEDIA_URL_SECRET: "s" };
  const call = async <T = unknown>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { ...(token ? { authorization: `Bearer ${token}` } : {}), ...(body instanceof Uint8Array ? {} : { "content-type": "application/json" }) }, body: body === undefined ? undefined : body instanceof Uint8Array ? (body as Uint8Array<ArrayBuffer>) : JSON.stringify(body) }), env);
    return { status: res.status, data: ((res.headers.get("content-type") ?? "").includes("json") ? await res.json() : null) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  /** 走完整的上傳流程，回傳最後的狀態。 */
  const upload = async (token: string, data: Uint8Array, meta: Record<string, unknown>) => {
    const start = await call<FileUploadStart>("POST", "/files/upload/start", token, { hash: sha(data), size: data.byteLength, ...meta });
    assert.equal(start.status, 200, JSON.stringify(start.data));
    if (start.data.state !== "upload") return start.data;
    assert.equal((await call("PUT", `/files/upload/part?u=${start.data.uploadId}&n=1`, token, data)).status, 200);
    const done = await call<{ id: string }>("POST", "/files/upload/complete", token, { uploadId: start.data.uploadId, ...meta });
    assert.equal(done.status, 200, JSON.stringify(done.data));
    return { state: "uploaded" as const, id: done.data.id };
  };
  return { env, r2, call, login, upload };
}

test("檔案總管：同一份內容只存一份、第二次上傳只加品牌；誰看得到；品牌數量", async () => {
  const { env, r2, call, login, upload } = setup();
  await env.DB.prepare("INSERT INTO brand_logos (id, name) VALUES ('b1', '紐崔萊'), ('b2', '雅姿')").run();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  // 一般會員不能上傳
  assert.equal((await call("POST", "/files/upload/start", student, { hash: "a".repeat(64), size: 3, name: "x.pdf" })).status, 403);
  assert.equal((await call("POST", "/files/upload/start", undefined, { hash: "a".repeat(64), size: 3, name: "x.pdf" })).status, 401);

  const pdf = bytes("%PDF-1.4 hello");
  const a = await upload(admin, pdf, { name: "產品簡報.pdf", mime: "application/pdf", brands: ["b1", "nope"], aud: "members" });
  assert.equal(a.state, "uploaded");
  const id = (a as { id: string }).id;
  assert.ok(r2.objects.has(`blob/${sha(pdf).slice(0, 2)}/${sha(pdf)}`));
  assert.equal(r2.objects.size, 1);

  // 同一個檔案再傳一次（換了檔名、勾另一個品牌）：不再存、不再上傳，只把品牌加上去
  const again = await upload(admin, pdf, { name: "另一個名字.pdf", mime: "application/pdf", brands: ["b2"], aud: "public" });
  assert.deepEqual(again, { state: "dup", id, name: "產品簡報.pdf", added: ["b2"] });
  assert.equal(r2.objects.size, 1);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM locker_items WHERE owner_sub = 'fm-library'").first<{ n: number }>())!.n, 1);

  // 內容和指紋對不上：作廢
  const bad = await call<FileUploadStart>("POST", "/files/upload/start", admin, { hash: "b".repeat(64), size: 3, name: "bad.pdf" });
  assert.equal(bad.data.state, "upload");
  if (bad.data.state === "upload") {
    await call("PUT", `/files/upload/part?u=${bad.data.uploadId}&n=1`, admin, bytes("abc"));
    const r = await call<{ error: { code: string } }>("POST", "/files/upload/complete", admin, { uploadId: bad.data.uploadId, name: "bad.pdf" });
    assert.equal(r.status, 400);
  }
  assert.equal(r2.objects.size, 1);

  // 只有管理員看得到的檔案
  const secret = await upload(admin, bytes("secret"), { name: "內部.docx", brands: ["b1"], aud: "admin" });
  const sid = (secret as { id: string }).id;

  const home = (await call<FileHome>("GET", "/files/home", student)).data;
  assert.equal(home.can.manage, false);
  assert.equal(home.brands.find((b) => b.id === "b1")!.count, 2); // 數量一律是總數，學生也看到 2（杜杜龍 2026-12-21），但清單仍只列看得到的
  assert.deepEqual(home.recent.map((x) => x.id), [id]);
  const homeA = (await call<FileHome>("GET", "/files/home", admin)).data;
  assert.equal(homeA.can.manage, true);
  assert.equal(homeA.brands.find((b) => b.id === "b1")!.count, 2);

  const list = (await call<FileList>("GET", "/files/list?brand=b1", student)).data;
  assert.deepEqual(list.items.map((x) => x.id), [id]);
  assert.equal(list.items[0]!.ftype, "doc");
  assert.deepEqual(list.items[0]!.brandIds.sort(), ["b1", "b2"]);
  assert.equal(list.brand?.name, "紐崔萊");
  // 訪客：全部會員的檔案看不到
  assert.equal((await call<FileList>("GET", "/files/list?brand=b1")).data.items.length, 0);
  assert.equal((await call<FileList>("GET", "/files/list?q=" + encodeURIComponent("內部"), admin)).data.items.length, 1);
  assert.equal((await call<FileList>("GET", "/files/list?q=" + encodeURIComponent("內部"), student)).data.items.length, 0);

  // 單一檔案頁：共用雲頻道那一頁，多帶品牌；看不到的 403
  const page = await call<LockerItemPage>("GET", `/locker/item/${id}`, student);
  assert.equal(page.status, 200);
  assert.equal(page.data.ownerName, "夥伴頻道共享");
  assert.deepEqual(page.data.library!.brands.map((b) => b.id).sort(), ["b1", "b2"]);
  assert.equal(page.data.can.edit, false);
  assert.equal((await call("GET", `/locker/item/${sid}`, student)).status, 403);
  assert.equal((await call("GET", `/locker/item/${id}`)).status, 403);
  assert.equal((await call<LockerItemPage>("GET", `/locker/item/${sid}`, admin)).data.can.edit, true);
  // 會員不能改、不能刪；也不能把檔案總管當成一個儲存櫃打開
  assert.equal((await call("PUT", `/locker/items/${id}`, student, { name: "x" })).status, 403);
  assert.equal((await call("DELETE", `/locker/items/${id}`, student)).status, 403);
  assert.equal((await call("GET", "/locker/view?owner=fm-library", admin)).status, 404);
  // 留言與讚照常
  assert.equal((await call("POST", `/locker/items/${id}/like`, student)).status, 200);

  // 批次：改成公開 → 訪客看得到
  assert.equal((await call("POST", "/files/batch", admin, { ids: [id], aud: "public", removeBrands: ["b2"] })).status, 200);
  assert.equal((await call<FileList>("GET", "/files/list?brand=b1")).data.items.length, 1);
  assert.equal((await call<FileList>("GET", "/files/list?brand=b2", admin)).data.items.length, 0);
  assert.equal((await call("GET", `/locker/item/${id}`)).status, 200);
});

test("檔案總管：續傳、換新版與回復、回收桶與永久刪除、訂閱通知", async () => {
  const { env, r2, call, login, upload } = setup();
  await env.DB.prepare("INSERT INTO brand_logos (id, name) VALUES ('b1', '紐崔萊')").run();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  assert.equal((await call<{ subscribed: boolean }>("POST", "/files/brands/b1/subscribe", student)).data.subscribed, true);

  // 續傳：傳了一段後重新開始，伺服器回報已經傳過
  const v1 = bytes("version one");
  const s1 = await call<FileUploadStart>("POST", "/files/upload/start", admin, { hash: sha(v1), size: v1.byteLength, name: "a.pdf" });
  assert.equal(s1.data.state, "upload");
  const up = s1.data as Extract<FileUploadStart, { state: "upload" }>;
  await call("PUT", `/files/upload/part?u=${up.uploadId}&n=1`, admin, v1);
  const s2 = await call<FileUploadStart>("POST", "/files/upload/start", admin, { hash: sha(v1), size: v1.byteLength, name: "a.pdf" });
  assert.deepEqual(s2.data, { state: "upload", uploadId: up.uploadId, chunkBytes: up.chunkBytes, done: [1] });
  const id = (await call<{ id: string }>("POST", "/files/upload/complete", admin, { uploadId: up.uploadId, name: "a.pdf", mime: "application/pdf", brands: ["b1"], aud: "members" })).data.id;
  assert.ok(id);

  // 訂閱者收到一則通知；上傳者自己不會
  assert.equal(await notifyBrands(env.DB), 1);
  assert.equal(await notifyBrands(env.DB), 0);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM notifications WHERE type = 'brand_new'").first<{ n: number }>())!.n, 1);

  // 換新版：編號不變、舊版留在紀錄；回復舊版
  const v2 = bytes("version two!!");
  const rep = await upload(admin, v2, { name: "b.pdf", mime: "application/pdf", replace: id });
  assert.equal((rep as { id: string }).id, id);
  let page = (await call<LockerItemPage>("GET", `/locker/item/${id}`, admin)).data;
  assert.equal(page.library!.ver, 2);
  assert.equal(page.library!.versions.length, 1);
  assert.equal(page.item.bytes, v2.byteLength);
  assert.equal(r2.objects.size, 2);
  assert.equal((await call("POST", `/files/items/${id}/versions/${page.library!.versions[0]!.id}/restore`, admin)).status, 200);
  page = (await call<LockerItemPage>("GET", `/locker/item/${id}`, admin)).data;
  assert.equal(page.library!.ver, 3);
  assert.equal(page.item.bytes, v1.byteLength);
  assert.equal(page.library!.versions.length, 1);
  assert.equal(r2.objects.size, 2); // 兩版的內容都還在

  // 丟進回收桶 → 清單看不到、檔案還在；同一個檔案再上傳＝直接還原
  assert.equal((await call("DELETE", `/locker/items/${id}`, admin)).status, 200);
  assert.equal((await call<FileList>("GET", "/files/list", admin)).data.items.length, 0);
  assert.equal((await call("GET", `/locker/item/${id}`, admin)).status, 404);
  assert.equal(r2.objects.size, 2);
  assert.equal((await call<{ rows: FileTrashRow[] }>("GET", "/files/admin/trash", admin)).data.rows.length, 1);
  assert.equal((await call("GET", "/files/admin/trash", student)).status, 403);
  assert.deepEqual(await upload(admin, v1, { name: "a.pdf" }), { state: "restored", id, name: "a.pdf" });
  assert.equal((await call<FileList>("GET", "/files/list?brand=b1", admin)).data.items.length, 1);

  // 永久刪除：檔案本體與舊版一起清掉
  await call("POST", "/files/trash", admin, { ids: [id] });
  await env.DB.prepare("UPDATE file_trash SET purge_at = '2000-01-01'").run();
  assert.equal(await purgeExpiredTrash(env, env.DB), 1);
  assert.equal(r2.objects.size, 0);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM file_blobs").first<{ n: number }>())!.n, 0);
});

test("檔案總管：舊檔盤點——內容一樣的課程附件只收一份，記下哪裡在用，不動課程", async () => {
  const { env, r2, call, login } = setup();
  const admin = await login("demo-admin");
  const course = (await call<{ id: string }>("POST", "/admin/courses", admin, { title: "盤點課", priceTwd: 0, viewScope: "all" })).data;
  const lesson = (await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 1").bind(course.id).first<{ id: string }>())!.id;
  const data = bytes("same file");
  r2.objects.set("att/1.pdf", data);
  r2.objects.set("att/2.pdf", data);
  for (const n of [1, 2]) await env.DB.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES (?, ?, ?, ?, ?, ?, 'application/pdf', 'file', 'pdf', 'demo-admin')").bind(`a${n}`, lesson, course.id, `講義${n}.pdf`, `att/${n}.pdf`, data.byteLength).run();
  const st = await runScan(env, env.DB, { sub: "demo-admin", name: "管理員" });
  assert.deepEqual({ total: st.total, added: st.added, dups: st.dups, left: st.left, savedBytes: st.savedBytes }, { total: 2, added: 1, dups: 1, left: 0, savedBytes: data.byteLength });
  assert.ok(r2.objects.has("att/1.pdf") && r2.objects.has("att/2.pdf")); // 課程原本的檔案不動
  const list = (await call<FileList>("GET", "/files/list", admin)).data;
  assert.equal(list.items.length, 1);
  assert.equal(list.items[0]!.aud, "admin");
  assert.equal(list.items[0]!.uses, 2);
  const page = (await call<LockerItemPage>("GET", `/locker/item/${list.items[0]!.id}`, admin)).data;
  assert.equal(page.library!.uses.length, 2);
  assert.equal(page.library!.uses[0]!.href, `/course/${course.id}?lesson=${lesson}`);
  // 編輯教材面板的「檔案」分欄：查得到收在哪個檔案、品牌（杜杜龍 2026-12-20）；不存在的檔案回「還沒收進」
  const of = (await call<{ itemId: string | null; brands: string[] }>("GET", "/files/of-attachment/a2", admin)).data;
  assert.deepEqual(of, { itemId: list.items[0]!.id, brands: [], brandIds: [] });
  assert.deepEqual((await call("GET", "/files/of-attachment/nope", admin)).data, { itemId: null, brands: [], brandIds: [] });
  // 盤點進來的不通知訂閱者
  assert.equal(await notifyBrands(env.DB), 0);
});

test("檔案只存一份（杜杜龍 2026-12-21）：課程檔案改用檔案庫那一份、剛上傳的舊位置刪掉、刪一個不影響別人、舊檔留給後台決定", async () => {
  const { env, r2, call, login } = setup();
  const admin = await login("demo-admin");
  const course = (await call<{ id: string }>("POST", "/admin/courses", admin, { title: "一份課", priceTwd: 0, viewScope: "all" })).data;
  const lesson = (await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 1").bind(course.id).first<{ id: string }>())!.id;
  const data = bytes("OPP 簡報");
  r2.objects.set("file/c/1/OPP.pptx", data);
  r2.objects.set("file/c/2/OPP.pptx", data);
  await env.DB.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES ('x1', ?, ?, 'OPP.pptx', 'file/c/1/OPP.pptx', ?, 'application/pdf', 'file', 'file', 'demo-admin')").bind(lesson, course.id, data.byteLength).run();
  await env.DB.prepare("INSERT INTO lesson_extras (id, lesson_id, course_id, name, kind, r2_key, att_type, size, content_type, created_by) VALUES ('x2', ?, ?, 'OPP.pptx', 'file', 'file/c/2/OPP.pptx', 'file', ?, 'application/pdf', 'demo-admin')").bind(lesson, course.id, data.byteLength).run();
  await runScan(env, env.DB, { sub: "demo-admin", name: "管理員" });
  const rows = (await env.DB.prepare("SELECT r2_key, blob_hash FROM lesson_attachments WHERE id = 'x1' UNION ALL SELECT r2_key, blob_hash FROM lesson_extras WHERE id = 'x2'").all<{ r2_key: string; blob_hash: string }>()).results;
  assert.equal(rows.length, 2);
  assert.ok(rows[0]!.r2_key.startsWith("blob/") && rows[0]!.r2_key === rows[1]!.r2_key && rows[0]!.blob_hash === rows[1]!.blob_hash); // 兩個地方指向同一份
  assert.ok(!r2.objects.has("file/c/1/OPP.pptx") && !r2.objects.has("file/c/2/OPP.pptx")); // 剛上傳的舊位置＝搬家，不留第二份
  const key = rows[0]!.r2_key;
  // 刪掉附件：還有教材與檔案總管在用，實體檔案不動
  assert.equal((await call("DELETE", "/admin/lesson-extras/x2", admin)).status, 200);
  assert.ok(r2.objects.has(key));
  // 後台：沒有沒人在用的實體檔案
  const un = (await call<{ blobTotal: number; legacyTotal: number }>("GET", "/admin/unused-files", admin)).data;
  assert.equal(un.blobTotal, 0);
  // 以前存了兩份的舊檔：改指過去，舊的留著記在 file_legacy，後台刪除後才真的刪
  r2.objects.set("file/c/3/old.pptx", data);
  await env.DB.prepare("INSERT INTO lesson_extras (id, lesson_id, course_id, name, kind, r2_key, att_type, size, content_type, created_by) VALUES ('x3', ?, ?, 'old.pptx', 'file', 'file/c/3/old.pptx', 'file', ?, 'application/pdf', 'demo-admin')").bind(lesson, course.id, data.byteLength).run();
  await env.DB.prepare("INSERT INTO file_scan (kind, ref_id, status, hash, bytes, note, at) VALUES ('extra', 'x3', 'dup', ?, ?, '', '2026-12-01')").bind(rows[0]!.blob_hash, data.byteLength).run();
  await runScan(env, env.DB, { sub: "demo-admin", name: "管理員" });
  assert.equal((await env.DB.prepare("SELECT r2_key FROM lesson_extras WHERE id = 'x3'").first<{ r2_key: string }>())!.r2_key, key);
  assert.ok(r2.objects.has("file/c/3/old.pptx"));
  assert.equal((await call<{ legacyTotal: number }>("GET", "/admin/unused-files", admin)).data.legacyTotal, 1);
  assert.equal((await call<{ deleted: number }>("DELETE", "/admin/unused-files?legacy=all", admin)).data.deleted, 1);
  assert.ok(!r2.objects.has("file/c/3/old.pptx") && r2.objects.has(key));
});

test("檔案下載不收音檔：盤點略過聲音教材與音檔附件、上傳音檔被擋（杜杜龍 2026-12-19）", async () => {
  const { env, r2, call, login } = setup();
  const admin = await login("demo-admin");
  const course = (await call<{ id: string }>("POST", "/admin/courses", admin, { title: "音檔課", priceTwd: 0, viewScope: "all" })).data;
  const lesson = (await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 1").bind(course.id).first<{ id: string }>())!.id;
  r2.objects.set("aud/1.m4a", bytes("voice"));
  r2.objects.set("att/9.pdf", bytes("pdf body"));
  await env.DB.prepare("UPDATE lessons SET media_type = 'audio', media_ref = 'aud/1.m4a' WHERE id = ?").bind(lesson).run();
  await env.DB.prepare("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, r2_key, size, content_type, kind, att_type, created_by) VALUES ('m1', ?, ?, '錄音.m4a', 'aud/1.m4a', 5, 'audio/mp4', 'file', 'file', 'demo-admin'), ('p1', ?, ?, '講義.pdf', 'att/9.pdf', 8, 'application/pdf', 'file', 'pdf', 'demo-admin')").bind(lesson, course.id, lesson, course.id).run();
  const st = await runScan(env, env.DB, { sub: "demo-admin", name: "管理員" });
  assert.deepEqual({ total: st.total, added: st.added, left: st.left }, { total: 1, added: 1, left: 0 });
  const list = (await call<FileList>("GET", "/files/list", admin)).data;
  assert.deepEqual(list.items.map((x) => x.name), ["講義.pdf"]);
  const up = await call<{ message?: string }>("POST", "/files/upload/start", admin, { hash: "b".repeat(64), size: 5, name: "演講.mp3", mime: "audio/mpeg" });
  assert.equal(up.status, 400);
  const up2 = await call("POST", "/files/upload/start", admin, { hash: "c".repeat(64), size: 5, name: "演講.M4A", mime: "" });
  assert.equal(up2.status, 400);
});

test("檔案下載分類：文件只認文件格式，其餘算「其他」（杜杜龍 2026-12-19）", () => {
  assert.equal(fileTypeOf("講義.pdf"), "doc");
  assert.equal(fileTypeOf("報表.XLSX"), "doc");
  assert.equal(fileTypeOf("未知", "application/pdf"), "doc");
  assert.equal(fileTypeOf("素材包.zip"), "other");
  assert.equal(fileTypeOf("安裝檔.exe"), "other");
  assert.equal(fileTypeOf("沒有副檔名"), "other");
  assert.equal(fileTypeOf("簡報.key"), "slide");
  assert.equal(fileTypeOf("照片.HEIC"), "image");
  // 影音平台、社群媒體連結算影片
  for (const u of ["https://www.youtube.com/watch?v=abc", "https://m.facebook.com/x/videos/1", "https://www.instagram.com/reel/abc", "https://www.threads.net/@a/post/1", "https://x.com/a/status/1", "https://www.tiktok.com/@a/video/1", "https://v.douyin.com/abc/", "https://www.bilibili.com/video/BV1"]) assert.ok(isVideoSiteUrl(u), u);
  for (const u of ["https://www.amway.com.tw/", "https://notyoutube.com/x", "不是網址"]) assert.ok(!isVideoSiteUrl(u), u);
  // 先看網址：看得出是影片的直接定；社群其他網址要看內容；Canva 用雲端瀏覽器看（杜杜龍 2026-12-19）
  for (const u of ["https://www.youtube.com/watch?v=abc", "https://m.facebook.com/x/videos/1", "https://www.facebook.com/reel/123", "https://fb.watch/abc/", "https://www.instagram.com/reel/abc", "https://www.tiktok.com/@a/video/1", "https://v.douyin.com/abc/"]) assert.equal(linkGuess(u), "video", u);
  for (const u of ["https://www.instagram.com/p/abc", "https://www.facebook.com/someone/posts/1", "https://www.threads.net/@a/post/1", "https://x.com/a/status/1", "https://www.xiaohongshu.com/explore/1", "https://www.dcard.tw/f/a/p/1"]) assert.equal(linkGuess(u), "check", u);
  for (const u of ["https://www.canva.com/design/DAF1/abc/view", "https://canva.link/abc"]) assert.equal(linkGuess(u), "canva", u);
  for (const u of ["https://abc.canva.site/", "https://www.amway.com.tw/", "不是網址"]) assert.equal(linkGuess(u), "other", u);
  assert.equal(canvaType({ video: true, pages: 1, w: 1920, h: 1080, image: null }), "video");
  assert.equal(canvaType({ video: false, pages: 12, w: 1920, h: 1080, image: null }), "slide");
  assert.equal(canvaType({ video: false, pages: 3, w: 794, h: 1123, image: null }), "doc");
  assert.equal(canvaType({ video: false, pages: 1, w: 1080, h: 1350, image: null }), "image");
});

test("連結類型先看內容：社群貼文不是影片就歸其他、Canva 照內容分；手動改過就不再自動改（杜杜龍 2026-12-19）", async () => {
  const { env, call, login } = setup();
  const sent: unknown[] = [];
  env.JOBS = { send: async (b) => void sent.push(b) };
  const admin = await login("demo-admin");
  const add = async (url: string) => (await call<{ id: string }>("POST", "/files/links", admin, { url, name: url.slice(8, 40) })).data.id;
  const reel = await add("https://www.facebook.com/reel/123");
  const post = await add("https://www.instagram.com/p/photo1");
  const clip = await add("https://www.instagram.com/p/clip1");
  const deck = await add("https://www.canva.com/design/DAF1/abc/view");
  const priv = await add("https://www.canva.com/design/DAF2/xyz/view");
  assert.ok(sent.some((b) => (b as { type?: string }).type === "link-type"), "新增連結丟進背景佇列");
  const typeOf = async (id: string) => ({ ...(await env.DB.prepare("SELECT ftype, link_chk FROM locker_items WHERE id = ?").bind(id).first<{ ftype: string; link_chk: number }>())! });
  assert.deepEqual(await typeOf(reel), { ftype: "video", link_chk: 1 }, "網址看得出是影片：直接定");
  assert.deepEqual(await typeOf(post), { ftype: "other", link_chk: 0 }, "還沒看內容：先放其他");
  const deps: LinkDeps = {
    social: async (u) => u.includes("clip"),
    canva: async (u) => {
      if (u.includes("DAF2")) throw Error("要登入才看得到");
      return { video: false, pages: 8, w: 1920, h: 1080, image: null };
    },
  };
  assert.deepEqual(await classifyLinks(env, { deps }), { done: 3, failed: 1 });
  assert.equal((await typeOf(post)).ftype, "other", "照片貼文不是影片");
  assert.equal((await typeOf(clip)).ftype, "video", "網頁標明是影片才算影片");
  assert.equal((await typeOf(deck)).ftype, "slide", "Canva 多頁橫的＝簡報");
  assert.deepEqual(await typeOf(priv), { ftype: "other", link_chk: -1 }, "打不開：先放其他，下次再試");
  // 手動改類型：系統不再自動改
  assert.equal((await call("PUT", `/locker/items/${priv}`, admin, { ftype: "doc" })).status, 200);
  assert.deepEqual(await typeOf(priv), { ftype: "doc", link_chk: 1 });
  assert.equal((await env.DB.prepare("SELECT ftype FROM file_meta WHERE item_id = ?").bind(priv).first<{ ftype: string }>())!.ftype, "doc", "清單篩選用的 file_meta 一起改");
  assert.deepEqual(await classifyLinks(env, { deps }), { done: 0, failed: 0 }, "手動改過的不再判斷");
  const page = await call<LockerItemPage>("GET", `/locker/item/${priv}`, admin);
  assert.equal(page.data.library?.typeBy, "manual");
  assert.equal((await call("PUT", `/locker/items/${priv}`, admin, { ftype: "audio" })).status, 400, "連結不能改成音檔");
  // 交還給系統判斷
  assert.equal((await call("PUT", `/locker/items/${priv}`, admin, { ftype: "auto" })).status, 200);
  assert.equal((await call<LockerItemPage>("GET", `/locker/item/${priv}`, admin)).data.library?.typeBy, "pending");
});

test("檔案總管：課程的教材／附件用連結引用檔案（不再存一份），記下哪裡在用；附件刪掉就不算", async () => {
  const { env, r2, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const a = await upload(admin, bytes("%PDF-1.4 library"), { name: "產品簡報.pdf", mime: "application/pdf", aud: "members" });
  assert.equal(a.state, "uploaded");
  const fileId = (a as { id: string }).id;
  const stored = r2.objects.size;
  const course = (await call<{ id: string }>("POST", "/admin/courses", admin, { title: "引用課", priceTwd: 0, viewScope: "all" })).data;
  const lesson = (await env.DB.prepare("SELECT id FROM lessons WHERE course_id = ? LIMIT 1").bind(course.id).first<{ id: string }>())!.id;
  // 附件：名稱空白＝自動帶入檔案總管的檔名
  const ex = await call<{ id: string }>("POST", `/admin/lessons/${lesson}/extras`, admin, { url: `https://learn.test/f/${fileId}` });
  assert.equal(ex.status, 200, JSON.stringify(ex.data));
  assert.equal((await env.DB.prepare("SELECT name FROM lesson_extras WHERE id = ?").bind(ex.data.id).first<{ name: string }>())!.name, "產品簡報.pdf");
  // 教材：整個教材就是這個檔案的連結
  const mat = await call("POST", `/admin/courses/${course.id}/materials`, admin, { url: `https://learn.test/f/${fileId}` });
  assert.equal(mat.status, 200, JSON.stringify(mat.data));
  assert.equal(r2.objects.size, stored); // 沒有多存任何檔案
  let page = (await call<LockerItemPage>("GET", `/locker/item/${fileId}`, admin)).data;
  assert.deepEqual(page.library!.uses.map((u) => u.where.split(" · ").pop()).sort(), ["教材", "附件"]);
  assert.equal((await call<FileList>("GET", "/files/list", admin)).data.items[0]!.uses, 2);
  // 別的網站的網址、不是檔案總管的檔案：不記
  await call("POST", `/admin/lessons/${lesson}/extras`, admin, { url: "https://example.com/f/abcdef", name: "外站" });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM file_uses").first<{ n: number }>())!.n, 2);
  // 附件刪掉：打開檔案頁時就不再列出
  assert.equal((await call("DELETE", `/admin/lesson-extras/${ex.data.id}`, admin)).status, 200);
  page = (await call<LockerItemPage>("GET", `/locker/item/${fileId}`, admin)).data;
  assert.deepEqual(page.library!.uses.map((u) => u.where.split(" · ").pop()), ["教材"]);
});

test("檔案總管：資料夾——多層、看不到的進不去、改資料夾權限套用到裡面全部檔案、刪資料夾不刪檔案", async () => {
  const { env, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  assert.equal((await call("POST", "/files/folders", student, { name: "x" })).status, 403);
  const top = (await call<{ id: string }>("POST", "/files/folders", admin, { name: "產品" })).data.id;
  const sub = (await call<{ id: string }>("POST", "/files/folders", admin, { name: "簡報", parent: top })).data.id;
  assert.equal((await call("POST", "/files/folders", admin, { name: "簡報", parent: top })).status, 409); // 同一層不能同名
  assert.equal((await call("PUT", `/files/folders/${top}`, admin, { parent: sub })).status, 400); // 不能搬進自己裡面
  // 上傳進資料夾：沒指定權限就跟資料夾一樣（預設全部會員）
  const a = (await upload(admin, bytes("in sub"), { name: "a.pdf", mime: "application/pdf", folder: sub })) as { id: string };
  const b = (await upload(admin, bytes("in top"), { name: "b.pdf", mime: "application/pdf", folder: top })) as { id: string };
  const c = (await upload(admin, bytes("no folder"), { name: "c.pdf", mime: "application/pdf" })) as { id: string };
  let home = (await call<FileHome>("GET", "/files/home", student)).data;
  assert.deepEqual(home.folders.map((f) => [f.name, f.count, f.subs]), [["產品", 1, 1]]);
  let page = (await call<FileList>("GET", `/files/list?folder=${sub}`, student)).data;
  assert.deepEqual(page.items.map((x) => x.name), ["a.pdf"]);
  assert.deepEqual(page.folder!.path.map((x) => x.name), ["產品"]);
  assert.equal((await call<LockerItemPage>("GET", `/locker/item/${a.id}`, student)).data.library!.folder!.path, "產品 › 簡報");
  // 把上層改成「只有管理員」：裡面（含子資料夾）的檔案一起變，會員看不到資料夾也看不到檔案；不在資料夾裡的不受影響
  const put = await call<{ files: number }>("PUT", `/files/folders/${top}`, admin, { aud: "admin" });
  assert.equal(put.data.files, 2);
  home = (await call<FileHome>("GET", "/files/home", student)).data;
  assert.equal(home.folders.length, 0);
  assert.equal((await call("GET", `/files/list?folder=${sub}`, student)).status, 404);
  assert.equal((await call("GET", `/locker/item/${a.id}`, student)).status, 403);
  assert.deepEqual((await call<FileList>("GET", "/files/list", student)).data.items.map((x) => x.name), ["c.pdf"]);
  // 搬檔案進資料夾（權限不變）、再刪掉資料夾：檔案與子資料夾移到上一層，檔案都還在
  assert.equal((await call<{ count: number }>("POST", "/files/batch", admin, { ids: [c.id], folder: sub })).data.count, 1);
  assert.equal((await call<FileList>("GET", `/files/list?folder=${sub}`, admin)).data.items.length, 2);
  assert.equal((await call("DELETE", `/files/folders/${sub}`, admin)).status, 200);
  page = (await call<FileList>("GET", `/files/list?folder=${top}`, admin)).data;
  assert.deepEqual(page.items.map((x) => x.name).sort(), ["a.pdf", "b.pdf", "c.pdf"]);
  assert.equal(page.folder!.children.length, 0);
  assert.equal((await call("DELETE", `/files/folders/${top}`, admin)).status, 200);
  assert.equal((await call<FileList>("GET", "/files/list", admin)).data.items.length, 3);
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM file_meta WHERE folder_id != ''").first<{ n: number }>())!.n, 0);
  void b;
});

test("會員雲頻道共用底層檔案庫：不同會員傳一樣的檔案只存一份、刪到沒人用才真的刪、分段上傳與更換檔案也一樣", async () => {
  const { addLockerFile, deleteItems, startLockerUpload, putLockerUploadPart, finishLockerUpload } = await import("../src/core/locker.ts");
  const { env, r2 } = setup();
  const db = env.DB;
  for (const o of ["m-a", "m-b"]) await db.prepare("INSERT INTO locker_quota_overrides (member_sub, gb) VALUES (?, 5)").bind(o).run();
  const by = (sub: string) => ({ sub, name: sub });
  const rowOf = (id: string) => db.prepare("SELECT id, r2_key, thumb_key, blob_hash, content_hash, bytes FROM locker_items WHERE id = ?").bind(id).first<{ id: string; r2_key: string; thumb_key: string | null; blob_hash: string; content_hash: string; bytes: number }>();
  const blobs = () => [...r2.objects.keys()].filter((k) => k.startsWith("blob/")).sort();
  const stream = (b: Uint8Array) => new Response(b as Uint8Array<ArrayBuffer>).body as ReadableStream<Uint8Array>;

  // 一、記憶體內容（LINE 小檔、網頁小檔）：兩位會員傳同一個檔，雲端只有一份
  const doc = bytes("一份講義 PDF 的內容");
  const a1 = (await addLockerFile(env, db, { owner: "m-a", by: by("m-a"), source: "line", name: "講義.pdf", mime: "application/pdf", data: doc.buffer as ArrayBuffer }))!;
  const b1 = (await addLockerFile(env, db, { owner: "m-b", by: by("m-b"), source: "upload", name: "同一份.pdf", mime: "application/pdf", data: doc.buffer as ArrayBuffer }))!;
  const [ra, rb] = [(await rowOf(a1))!, (await rowOf(b1))!];
  assert.equal(ra.blob_hash, sha(doc));
  assert.equal(ra.r2_key, rb.r2_key, "兩位會員指到同一份");
  assert.deepEqual(blobs(), [ra.r2_key], "雲端只存一份");
  assert.equal(rb.bytes, doc.byteLength, "各自的空間照算");
  // 同一位會員再傳一次：照舊說「已經存過了」
  await assert.rejects(() => addLockerFile(env, db, { owner: "m-a", by: by("m-a"), source: "line", name: "講義.pdf", mime: "application/pdf", data: doc.buffer as ArrayBuffer }), /已經存過/);
  // 甲刪掉：乙還在用，檔案要留著；乙也刪掉才真的刪
  await deleteItems(env, db, [ra]);
  assert.deepEqual(blobs(), [rb.r2_key], "還有人在用，不可以刪");
  await deleteItems(env, db, [rb]);
  assert.deepEqual(blobs(), [], "沒有人用了才刪");
  assert.equal((await db.prepare("SELECT COUNT(*) AS n FROM file_blobs").first<{ n: number }>())!.n, 0);

  // 二、串流（LINE 大檔）：先到暫存位置，算出指紋；全站已經有同一份就用舊的、剛傳的不留
  const video = bytes("很大的影片".repeat(50));
  const a2 = (await addLockerFile(env, db, { owner: "m-a", by: by("m-a"), source: "line", name: "v.mp4", mime: "video/mp4", stream: stream(video), size: video.byteLength, thumb: new Uint8Array([0xff, 0xd8, 1, 2, 3]).buffer as ArrayBuffer }))!;
  const r2a = (await rowOf(a2))!;
  assert.match(r2a.r2_key, /^blob\/up\/m-a\//, "第一份就地登記，不再複製");
  assert.equal(r2a.blob_hash, sha(video));
  assert.equal(r2a.content_hash, sha(video));
  assert.ok(r2a.thumb_key?.startsWith("blob/"), "縮圖跟著內容走");
  const b2 = (await addLockerFile(env, db, { owner: "m-b", by: by("m-b"), source: "line", name: "另一個檔名.mp4", mime: "video/mp4", stream: stream(video), size: video.byteLength }))!;
  const r2b = (await rowOf(b2))!;
  assert.equal(r2b.r2_key, r2a.r2_key);
  assert.equal(r2b.thumb_key, r2a.thumb_key, "第二位直接有縮圖");
  assert.deepEqual(blobs(), [r2a.r2_key, r2a.thumb_key].sort(), "乙剛傳的那份暫存檔沒有留下來");
  // 讀取網址簽得出來、驗得過
  const { rawUrl, verifyRawUrl } = await import("../src/core/locker.ts");
  assert.equal(await verifyRawUrl(env, new URL(`https://learn.test${await rawUrl(env, r2b.r2_key)}`)), r2b.r2_key);

  // 三、網頁分段上傳：傳到 blob/up/自己/…，別人的位置寫不進去；完成後和全站比對
  const st = await startLockerUpload(env, db, { owner: "m-b", name: "big.mp4", mime: "video/mp4", size: video.byteLength + 1 });
  assert.match(st.key, /^blob\/up\/m-b\//);
  await assert.rejects(() => putLockerUploadPart(env, "m-a", st.key, st.uploadId, 1, video.buffer as ArrayBuffer));
  const other = bytes("另一支影片");
  const st2 = await startLockerUpload(env, db, { owner: "m-b", name: "c.mp4", mime: "video/mp4", size: other.byteLength });
  const part = await putLockerUploadPart(env, "m-b", st2.key, st2.uploadId, 1, other.buffer as ArrayBuffer);
  const b3 = await finishLockerUpload(env, db, { owner: "m-b", by: by("m-b"), source: "upload", name: "c.mp4", mime: "video/mp4", key: st2.key, uploadId: st2.uploadId, parts: [part] });
  const r3 = (await rowOf(b3))!;
  assert.equal(r3.blob_hash, sha(other));
  assert.equal(r3.r2_key, st2.key);
  // 甲用分段上傳傳同一支：用乙那一份，甲剛傳的刪掉
  const st3 = await startLockerUpload(env, db, { owner: "m-a", name: "c2.mp4", mime: "video/mp4", size: other.byteLength });
  const part3 = await putLockerUploadPart(env, "m-a", st3.key, st3.uploadId, 1, other.buffer as ArrayBuffer);
  const a3 = await finishLockerUpload(env, db, { owner: "m-a", by: by("m-a"), source: "upload", name: "c2.mp4", mime: "video/mp4", key: st3.key, uploadId: st3.uploadId, parts: [part3] });
  assert.equal((await rowOf(a3))!.r2_key, st2.key);
  assert.equal(r2.objects.has(st3.key), false);

  // 四、甲刪掉第二段的影片：乙還看得到；檔案總管傳同一份也共用
  await deleteItems(env, db, [r2a]);
  assert.ok(r2.objects.has(r2b.r2_key));
  assert.ok(r2.objects.has(r2b.thumb_key!), "縮圖也還在");
  await deleteItems(env, db, [r2b]);
  assert.equal(r2.objects.has(r2b.r2_key), false);
  assert.equal(r2.objects.has(r2b.thumb_key!), false, "沒人用了，縮圖一起刪");
});

test("預覽版：會員雲頻道照舊存在自己的位置（正式站的舊程式才讀得到）", async () => {
  const { addLockerFile, startLockerUpload } = await import("../src/core/locker.ts");
  const { env, r2 } = setup();
  env.PREVIEW = "1";
  await env.DB.prepare("INSERT INTO locker_quota_overrides (member_sub, gb) VALUES ('m-a', 5)").run();
  const id = (await addLockerFile(env, env.DB, { owner: "m-a", by: { sub: "m-a", name: "甲" }, source: "upload", name: "a.pdf", mime: "application/pdf", data: bytes("內容").buffer as ArrayBuffer }))!;
  const row = (await env.DB.prepare("SELECT r2_key, blob_hash FROM locker_items WHERE id = ?").bind(id).first<{ r2_key: string; blob_hash: string | null }>())!;
  assert.match(row.r2_key, /^locker\/m-a\//);
  assert.equal(row.blob_hash, null);
  assert.ok(r2.objects.has(row.r2_key));
  assert.match((await startLockerUpload(env, env.DB, { owner: "m-a", name: "b.mp4", mime: "video/mp4", size: 10 })).key, /^locker\/m-a\//);
});

test("檔案總管第五批：觀看與下載次數、操作紀錄（到期日已移除）", async () => {
  const { env, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const a = (await upload(admin, bytes("會到期的活動簡報"), { name: "活動.pdf", mime: "application/pdf" })) as { id: string };
  const b = (await upload(admin, bytes("長期素材"), { name: "長期.pdf", mime: "application/pdf" })) as { id: string };
  const names = async (token?: string, q = "") => (await call<FileList>("GET", `/files/list${q}`, token)).data.items.map((i) => i.name).sort();
  assert.deepEqual(await names(student), ["活動.pdf", "長期.pdf"]);

  // 到期日功能已移除（杜杜龍 2026-12-19「移除到期日功能，改回原本有的重新命名」）：送了也不會存
  assert.equal((await call("PUT", `/locker/items/${a.id}`, admin, { expireOn: "2020-01-01" })).status, 200);
  assert.deepEqual(await names(student), ["活動.pdf", "長期.pdf"]);
  assert.equal((await call("GET", "/files/admin/expiring", admin)).status, 404, "到期清單網址已拿掉");

  // 觀看與下載次數
  for (let i = 0; i < 3; i++) assert.equal((await call("GET", `/locker/item/${b.id}`, student)).status, 200);
  const page = (await call<LockerItemPage>("GET", `/locker/item/${b.id}`, student)).data;
  assert.equal(page.library!.stats, undefined, "統計只給管理員");
  assert.equal(page.library!.log, undefined);
  const dlUrl = `${page.item.url}&dl=1`;
  assert.ok(page.item.url);
  for (const range of [undefined, "bytes=0-3", "bytes=4-"]) {
    const res = await handleApi(new Request(`https://learn.test${dlUrl}`, { headers: range ? { range } : {} }), env);
    assert.ok(res.status === 200 || res.status === 206, String(res.status));
    await res.arrayBuffer();
  }
  await new Promise((r) => setTimeout(r, 30));
  const lib = (await call<LockerItemPage>("GET", `/locker/item/${b.id}`, admin)).data.library!;
  assert.equal(lib.stats!.views >= 4, true);
  assert.equal(lib.stats!.views30 >= 4, true);
  assert.equal(lib.stats!.downloads, 2, "從頭開始的才算（續傳的後段不重複算）");
  assert.deepEqual((await names(student, "?sort=hot"))[0] !== undefined, true);
  assert.equal((await call<FileList>("GET", "/files/list?sort=hot", student)).data.items[0]!.id, b.id, "最多人看排最前面");

  // 操作紀錄
  assert.equal((await call("PUT", `/locker/items/${b.id}`, admin, { name: "長期素材.pdf", aud: "platinum" })).status, 200);
  const f = await call<{ id: string }>("POST", "/files/folders", admin, { name: "活動" });
  assert.equal((await call("POST", "/files/batch", admin, { ids: [b.id], folder: f.data.id })).status, 200);
  assert.equal((await call("POST", "/files/trash", admin, { ids: [b.id] })).status, 200);
  assert.equal((await call("POST", "/files/admin/trash/restore", admin, { ids: [b.id] })).status, 200);
  const log = await call<{ rows: { action: string; name: string; detail: string; byName: string }[]; next: number | null }>("GET", `/files/admin/log?item=${b.id}`, admin);
  assert.deepEqual(log.data.rows.map((r) => r.action), ["restore", "trash", "move", "aud", "rename", "upload"]);
  assert.match(log.data.rows[3]!.detail, /寰宇白金以上/);
  assert.match(log.data.rows[2]!.detail, /活動/);
  assert.ok(log.data.rows[0]!.byName);
  const all = await call<{ rows: { action: string }[] }>("GET", "/files/admin/log", admin);
  assert.ok(all.data.rows.some((r) => r.action === "folder_new"));
  assert.equal((await call("GET", "/files/admin/log", student)).status, 403);
  assert.equal((await call<LockerItemPage>("GET", `/locker/item/${b.id}`, admin)).data.library!.log!.length, 6);
  // 永久刪除：紀錄留著
  assert.equal((await call("POST", "/files/trash", admin, { ids: [b.id] })).status, 200);
  assert.equal((await call("POST", "/files/admin/trash/purge", admin, { ids: [b.id] })).status, 200);
  assert.equal((await call<{ rows: { action: string }[] }>("GET", `/files/admin/log?item=${b.id}`, admin)).data.rows[0]!.action, "purge");
});

test("檔案總管第六批：用量統計、疑似重複（到期通知已移除）", async () => {
  const { env, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const tw = (shift: number) => new Date(Date.now() + 8 * 3600_000 + shift * 86400_000).toISOString().slice(0, 10);
  const a = (await upload(admin, bytes("第一版簡報"), { name: "說明會.pdf", mime: "application/pdf" })) as { id: string };
  const b = (await upload(admin, bytes("第二版簡報，內容不同"), { name: "說明會.PDF", mime: "application/pdf" })) as { id: string };
  const c = (await upload(admin, bytes("另一個檔"), { name: "別的.pdf", mime: "application/pdf" })) as { id: string };
  // 用量統計：只有管理員
  assert.equal((await call("GET", "/files/admin/usage", student)).status, 403);
  await call("GET", `/locker/item/${a.id}`, student);
  const u = (await call<FileUsage>("GET", "/files/admin/usage", admin)).data;
  const docs = u.types.find((t) => t.key === "doc")!;
  assert.equal(docs.files, 3);
  assert.ok(docs.bytes > 0);
  assert.equal(u.brands.find((x) => x.key === "")?.name, "未分類");
  assert.equal(u.top[0]?.id, a.id);
  assert.ok(u.top[0]!.views30 >= 1);

  // 疑似重複：檔名一樣（不分大小寫）、內容不同
  assert.equal((await call("GET", "/files/admin/similar", student)).status, 403);
  const sim = (await call<{ groups: FileSimilarGroup[] }>("GET", "/files/admin/similar", admin)).data.groups;
  assert.equal(sim.length, 1);
  assert.equal(sim[0]!.why, "name");
  assert.deepEqual(sim[0]!.items.map((x) => x.id).sort(), [a.id, b.id].sort());
});

test("檔案總管第七批：搜尋涵蓋文件內文與逐字稿、照檔名建議品牌", async () => {
  const { env, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const a = (await upload(admin, bytes("簡報檔本體"), { name: "說明會.pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" })) as { id: string };
  const b = (await upload(admin, bytes("影片本體"), { name: "分享.mp4", mime: "video/mp4" })) as { id: string };
  const find = async (q: string, token = student) => (await call<FileList>("GET", `/files/list?q=${encodeURIComponent(q)}`, token)).data.items.map((i) => [i.name, !!i.inText]);

  // 文件內文：只有管理員能存；存了就搜得到，而且標示「內容符合」
  assert.equal((await call("PUT", `/files/items/${a.id}/text`, student, { text: "偷改" })).status, 403);
  const saved = await call<{ chars: number }>("PUT", `/files/items/${a.id}/text`, admin, { text: "  益生菌\n\n的 三大   好處  " });
  assert.equal(saved.data.chars, "益生菌 的 三大 好處".length, "空白收成一格");
  assert.deepEqual(await find("益生菌"), [["說明會.pptx", true]]);
  assert.deepEqual(await find("說明會"), [["說明會.pptx", false]], "檔名符合的不標");
  assert.deepEqual(await find("菌"), [], "一個字不找內文");
  assert.deepEqual(await find("100%"), [], "萬用字元當成一般的字");

  // 逐字稿與摘要
  await env.DB.batch([
    env.DB.prepare("INSERT INTO locker_transcripts (item_id, owner_sub, member_sub, status, summary) VALUES (?, 'fm-library', 'demo-admin', 'done', '談事業願景')").bind(b.id),
    env.DB.prepare("INSERT INTO locker_transcript_parts (item_id, part, text) VALUES (?, 1, '今天要分享的是紐崔萊蛋白素')").bind(b.id),
  ]);
  assert.deepEqual(await find("蛋白素"), [["分享.mp4", true]]);
  assert.deepEqual(await find("事業願景"), [["分享.mp4", true]]);
  await env.DB.prepare("UPDATE locker_transcripts SET enabled = 0 WHERE item_id = ?").bind(b.id).run();
  assert.deepEqual(await find("蛋白素"), [], "逐字稿關掉就不找");

  // 清掉內文；永久刪除時一起清
  await call("PUT", `/files/items/${a.id}/text`, admin, { text: "" });
  assert.deepEqual(await find("益生菌"), []);
  await call("PUT", `/files/items/${a.id}/text`, admin, { text: "益生菌" });
  await call("POST", "/files/trash", admin, { ids: [a.id] });
  await call("POST", "/files/admin/trash/purge", admin, { ids: [a.id] });
  assert.equal((await env.DB.prepare("SELECT COUNT(*) AS n FROM file_text").first<{ n: number }>())!.n, 0);

  // 照檔名建議品牌
  const { suggestBrands } = await import("../src/contract/files.ts");
  const brands = [{ id: "n", name: "紐崔萊 Nutrilite" }, { id: "a", name: "雅芝 Artistry" }, { id: "x", name: "XS" }];
  assert.deepEqual(suggestBrands(brands, "2026 nutrilite 新品.pdf"), ["n"]);
  assert.deepEqual(suggestBrands(brands, "雅芝保養＋紐崔萊.key"), ["n", "a"]);
  assert.deepEqual(suggestBrands(brands, "xs 能量飲.mp4"), [], "太短的詞不算，避免誤中");
  assert.deepEqual(suggestBrands(brands, "會議紀錄.docx"), []);
});

test("檔案總管第七批：文件裡一小段一小段的字，中文直接相連、英文之間補空白", async () => {
  const { glueText } = await import("../src/contract/files.ts");
  assert.equal(glueText(["益", "生", "菌", "的", " ", "好處"]), "益生菌的 好處");
  assert.equal(glueText(["Probiotic", "benefits", "2026", "新品"]), "Probiotic benefits 2026新品");
  assert.equal(glueText(["", "獎金", "制度"]), "獎金制度");
});

test("補做封面：列出檔案下載裡還沒有封面的檔案（不含連結、舊版 Office），補好就不再列（杜杜龍 2026-12-19）", async () => {
  const { call, login, upload } = setup();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const a = (await upload(admin, bytes("簡報本體"), { name: "說明會.key", mime: "application/x-iwork-keynote-sffkey" })) as { id: string };
  await upload(admin, bytes("舊簡報"), { name: "舊的.ppt", mime: "application/vnd.ms-powerpoint" });
  await upload(admin, bytes("新簡報"), { name: "新的.pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" });
  assert.equal((await call("GET", "/files/admin/no-cover", student)).status, 403);
  let rows = (await call<{ rows: FileNoCover[] }>("GET", "/files/admin/no-cover", admin)).data.rows;
  assert.deepEqual(rows.map((r) => r.name), ["說明會.key"], "舊版 .ppt 做不出封面不列；.pptx 由雲端瀏覽器背景做，不列");
  assert.match(rows[0]!.url, /\/locker\/raw\?/);
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 0xff, 0xd9]);
  assert.equal((await call("PUT", `/locker/items/${a.id}/thumb`, admin, jpg)).status, 200);
  rows = (await call<{ rows: FileNoCover[] }>("GET", "/files/admin/no-cover", admin)).data.rows;
  assert.equal(rows.length, 0);
});

test("背景封面：上傳 PowerPoint／Word／PDF 後排進佇列，雲端瀏覽器做好存成封面；瀏覽器自動小縮圖不蓋掉；失敗兩次停、可重試（杜杜龍 2026-12-19）", async () => {
  const { env, r2, call, login, upload } = setup();
  const sent: unknown[] = [];
  env.JOBS = { send: async (b) => void sent.push(b) };
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  const p = (await upload(admin, bytes("簡報A"), { name: "說明會.pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" })) as { id: string };
  await upload(admin, bytes("文件B"), { name: "規章.docx", mime: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
  await upload(admin, bytes("照片C"), { name: "合照.jpg", mime: "image/jpeg" });
  assert.ok(sent.some((b) => (b as { type?: string }).type === "doc-cover"), "上傳完成丟進背景佇列");
  assert.equal((await call("GET", "/files/admin/covers", student)).status, 403);
  assert.deepEqual((await call<FileCoverStatus>("GET", "/files/admin/covers", admin)).data, { done: 0, queued: 2, failed: 0, links: 0 }, "只算簡報、Word、PDF");
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 0xff, 0xd9]);
  const kinds: string[] = [];
  const ok: CoverShot = async (job) => (kinds.push(job.kind), assert.match(job.url, /^\/api\/v2\/locker\/raw\?/), { bytes: jpg.slice(), pages: job.kind === "pptx" ? 12 : undefined });
  assert.deepEqual(await renderDocCovers(env, { shot: ok }), { done: 2, failed: 0 });
  assert.deepEqual(kinds.sort(), ["docx", "pptx"]);
  assert.deepEqual(await coverStatus(env.DB), { done: 2, queued: 0, failed: 0 });
  const it = await env.DB.prepare("SELECT i.thumb_key, m.pages FROM locker_items i JOIN file_meta m ON m.item_id = i.id WHERE i.id = ?").bind(p.id).first<{ thumb_key: string; pages: number }>();
  assert.ok(it?.thumb_key && r2.objects.has(it.thumb_key), "封面存進去了");
  assert.equal(it.pages, 12, "順便補上頁數");
  // 瀏覽器上傳時自動做的小縮圖（auto=1）：雲端已做好就不蓋掉
  const small = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 9, 0xff, 0xd9]);
  assert.equal((await call("PUT", `/locker/items/${p.id}/thumb?auto=1`, admin, small)).status, 200);
  assert.equal(r2.objects.get(it.thumb_key)!.byteLength, jpg.byteLength);
  assert.deepEqual(new Uint8Array(r2.objects.get(it.thumb_key)!), jpg, "雲端封面沒被小縮圖蓋掉");
  // 失敗：第一次 -1（下次再試）、第二次 -2（不再自動試）；按「失敗的再試一次」改回排隊
  await upload(admin, bytes("%PDF 壞掉"), { name: "壞掉.pdf", mime: "application/pdf" });
  const bad: CoverShot = async () => { throw Error("畫不出第一頁"); };
  assert.deepEqual(await renderDocCovers(env, { shot: bad }), { done: 0, failed: 1 });
  assert.deepEqual(await coverStatus(env.DB), { done: 2, queued: 1, failed: 0 });
  await renderDocCovers(env, { shot: bad });
  assert.deepEqual(await coverStatus(env.DB), { done: 2, queued: 0, failed: 1 });
  assert.deepEqual(await renderDocCovers(env, { shot: ok }), { done: 0, failed: 0 }, "失敗兩次的不再自動做");
  // 瀏覽器開不起來：整批停下、不算檔案失敗
  await env.DB.prepare("UPDATE file_blobs SET cover_srv = 0 WHERE cover_srv = -2").run();
  const down: CoverShot = async () => { throw Object.assign(Error("too many"), { code: "launch" }); };
  assert.deepEqual(await renderDocCovers(env, { shot: down }), { done: 0, failed: 0 });
  assert.deepEqual(await coverStatus(env.DB), { done: 2, queued: 1, failed: 0 });
});

test("文件內容讀字：每一頁的字＋插圖讀字（同一張圖只讀一次），存進搜尋文字、預覽頁逐字稿分頁看得到；可關閉、失敗兩次停（杜杜龍 2026-12-19）", async () => {
  const { env, r2, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const p = (await upload(admin, bytes("簡報內容"), { name: "事業說明.pptx", mime: "application/vnd.openxmlformats-officedocument.presentationml.presentation" })) as { id: string };
  const q = (await upload(admin, bytes("另一份"), { name: "產品.pdf", mime: "application/pdf" })) as { id: string };
  await upload(admin, bytes("照片"), { name: "合照.jpg", mime: "image/jpeg" });
  const before = await call<LockerItemPage>("GET", `/locker/item/${p.id}`, admin);
  assert.equal(before.data.docText?.status, "queued", "還沒讀：顯示排隊中");
  const img = Buffer.from([0xff, 0xd8, 0xff, 0xd9]).toString("base64");
  const exts: string[] = [];
  const reader: DocReader = async (_b, _s, ext) => {
    exts.push(ext);
    return { pages: 3, items: [{ n: 1, text: "寰宇事業 說明會", imgs: [{ h: "logo1", b64: img }] }, { n: 2, text: "", imgs: [{ h: "pic2", b64: img, page: true }] }, { n: 3, text: "結語", imgs: [{ h: "logo1" }] }] };
  };
  assert.deepEqual(await readDocPages(env, { limit: 5, reader }), { done: 2, failed: 0 });
  assert.deepEqual(exts.sort(), ["pdf", "pptx"], "照片不讀");
  assert.ok(r2.objects.has("docimg/logo1.jpg") && r2.objects.has("docimg/pic2.jpg"), "插圖暫存等讀字");
  let doc = (await call<LockerItemPage>("GET", `/locker/item/${p.id}`, admin)).data.docText!;
  assert.equal(doc.status, "done");
  assert.equal(doc.total, 3);
  assert.equal(doc.pending, 3);
  assert.deepEqual(doc.pages.map((x) => x.n), [1, 3], "沒字的頁先不列");
  // 讀圖：跟著 AI 設定（這裡是免費模型）；同一張 Logo 兩份檔案共用，只讀一次
  const asked: number[] = [];
  env.AI = { run: async () => (asked.push(1), { response: "插圖裡的字：寰宇鑽石" }) } as never;
  assert.deepEqual(await readDocImages(env, { limit: 10 }), { done: 2, failed: 0 });
  assert.equal(asked.length, 2, "兩張不同的圖各讀一次");
  assert.ok(!r2.objects.has("docimg/logo1.jpg"), "讀完刪掉暫存圖");
  doc = (await call<LockerItemPage>("GET", `/locker/item/${p.id}`, admin)).data.docText!;
  assert.equal(doc.pending, 0);
  assert.deepEqual(doc.pages.map((x) => [x.n, x.ocr]), [[1, ["插圖裡的字：寰宇鑽石"]], [2, ["插圖裡的字：寰宇鑽石"]], [3, ["插圖裡的字：寰宇鑽石"]]]);
  const body = (await env.DB.prepare("SELECT body FROM file_text WHERE item_id = ?").bind(q.id).first<{ body: string }>())!.body;
  assert.match(body, /寰宇事業 說明會/);
  assert.match(body, /寰宇鑽石/);
  // 關掉插圖讀字：不再呼叫 AI
  await env.DB.prepare("INSERT INTO ocr_cache (hash, r2_key) VALUES ('x9', 'docimg/x9.jpg')").run();
  await saveSearchSettings(env.DB, { docOcrEnabled: false });
  assert.deepEqual(await readDocImages(env, { limit: 10 }), { done: 0, failed: 0 });
  // 讀不出來：第一次 -1、第二次停下顯示失敗
  const bad: DocReader = async () => { throw Error("壞掉"); };
  await env.DB.prepare("UPDATE locker_items SET dtext = 0 WHERE id = ?").bind(q.id).run();
  await readDocPages(env, { reader: bad });
  await readDocPages(env, { reader: bad });
  assert.equal((await call<LockerItemPage>("GET", `/locker/item/${q.id}`, admin)).data.docText?.status, "failed");
});

test("影片自動縮圖：沒有縮圖的檔案下載影片由伺服器擷取畫面；已有縮圖的不動、做不到的失敗兩次不再試（杜杜龍 2026-12-20）", async () => {
  const { env, r2, call, login, upload } = setup();
  const admin = await login("demo-admin");
  const v = (await upload(admin, bytes("影片A"), { name: "講座.mp4", mime: "video/mp4" })) as { id: string };
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 0, 0x10, 0x4a, 0x46, 0x49, 0x46, 0, 1, 1, 0, 0, 0xff, 0xd9]);
  const times: string[] = [];
  let broken = false;
  env.VIDEO = {
    input: () => ({
      transform: () => ({ output: (o: { time?: string }) => ({ response: async () => (times.push(o.time ?? ""), broken ? new Response("bad", { status: 415 }) : new Response(jpg.slice())) }) }),
      output: () => ({ response: async () => new Response("") }),
    }),
  };
  const noShot = async () => { throw Error("不該叫雲端瀏覽器"); };
  assert.deepEqual(await renderDocCovers(env, { shot: noShot }), { done: 1, failed: 0 });
  assert.deepEqual(times, ["1s"], "擷取第 1 秒");
  const it = await env.DB.prepare("SELECT thumb_key FROM locker_items WHERE id = ?").bind(v.id).first<{ thumb_key: string }>();
  assert.ok(it?.thumb_key && r2.objects.has(it.thumb_key), "縮圖存進去了");
  const page = await call<{ item: { coverReady?: boolean } }>("GET", `/locker/item/${v.id}`, admin);
  assert.equal(page.data.item.coverReady, undefined, "影片照常加暗色，播放鈕看得清楚");
  assert.deepEqual(await renderDocCovers(env, { shot: noShot }), { done: 0, failed: 0 }, "已有縮圖的不再做");
  broken = true;
  await upload(admin, bytes("影片B 壞掉"), { name: "壞掉.mov", mime: "video/quicktime" });
  times.length = 0;
  assert.deepEqual(await renderDocCovers(env, { shot: noShot }), { done: 0, failed: 1 });
  assert.deepEqual(times, ["1s", "0s"], "第 1 秒不行再試第 0 秒");
  await renderDocCovers(env, { shot: noShot });
  assert.deepEqual(await renderDocCovers(env, { shot: noShot }), { done: 0, failed: 0 }, "失敗兩次不再自動試");
});

test("檔案標籤網址與圖示（杜杜龍 2026-12-21）：永久編號自動依序、短網址自訂、/tag/短網址/編號以編號為準、刪掉的編號不再用", async () => {
  const { env, call, login } = setup();
  await env.DB.prepare("INSERT INTO brand_logos (id, name, sort_order) VALUES ('b1', '紐崔萊', 1), ('b2', '雅姿', 2)").run();
  await env.DB.prepare("INSERT INTO file_cats (id, name) VALUES ('c1', '事業'), ('c2', '健管')").run();
  const admin = await login("demo-admin");
  const student = await login("demo-student");
  assert.equal((await call("GET", "/admin/file-tags", student)).status, 403);
  const list = await call<{ brands: { id: string; no: number }[]; cats: { id: string; no: number; name: string }[] }>("GET", "/admin/file-tags", admin);
  assert.equal(list.status, 200, JSON.stringify(list.data));
  const nos = [...list.data.brands, ...list.data.cats].map((x) => x.no);
  assert.equal(new Set(nos).size, nos.length, "編號不重複");
  assert.ok(list.data.cats.some((c) => c.id === "c1"), "沒被檔案用到的分類也列出來");
  const c1 = list.data.cats.find((c) => c.id === "c1")!;
  // 短網址、emoji
  assert.equal((await call("PUT", "/admin/file-tags/c1", admin, { slug: "OPP", emoji: "💼" })).status, 200);
  assert.equal((await call("PUT", "/admin/file-tags/c2", admin, { slug: "opp" })).status, 409, "撞名要擋");
  assert.equal((await call("PUT", "/admin/file-tags/c2", admin, { slug: "123" })).status, 400, "全數字會和永久編號混淆");
  assert.equal((await call("PUT", "/admin/file-tags/c2", admin, { emoji: "健" })).status, 400, "圖示只能 emoji");
  // 訪客也能用網址找到標籤
  assert.equal((await call<{ id: string }>("GET", "/files/tag/opp")).data.id, "c1");
  assert.equal((await call<{ id: string }>("GET", `/files/tag/${c1.no}`)).data.id, "c1");
  const b2 = list.data.brands.find((b) => b.id === "b2")!;
  assert.equal((await call<{ id: string }>("GET", `/files/tag/opp/${b2.no}`)).data.id, "b2", "短網址加編號以編號為準");
  assert.equal((await call("GET", "/files/tag/nope")).status, 404);
  const home = await call<{ brands: { id: string; emoji?: string; slug?: string }[] }>("GET", "/files/home", student);
  assert.deepEqual(home.data.brands.find((b) => b.id === "c1"), { ...home.data.brands.find((b) => b.id === "c1"), emoji: "💼", slug: "opp" });
  // 刪掉品牌：編號保留不再用，新品牌拿下一個號
  assert.equal((await call("DELETE", "/admin/brand-logos/b2", admin)).status, 200);
  assert.equal((await call("GET", `/files/tag/${b2.no}`)).status, 404);
  await env.DB.prepare("INSERT INTO brand_logos (id, name, sort_order) VALUES ('b3', '新品牌', 3)").run();
  const again = await call<{ brands: { id: string; no: number }[] }>("GET", "/admin/file-tags", admin);
  assert.equal(again.data.brands.find((b) => b.id === "b3")!.no, Math.max(...nos) + 1);
});
