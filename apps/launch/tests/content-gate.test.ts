import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, CourseSummary, UiConfig } from "../src/contract.ts";
import type { Env } from "../src/d1.ts";
import { normalizeApp } from "../src/ui-config.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 非寰宇可瀏覽內容（杜杜龍 2026-12-16）：訪客與非寰宇會員只能用安麗公司主辦、安麗品牌館／官方資源、寰宇文化、美力之星；
// 其他內容照樣看得到標題與詳細頁，但不能播放，並顯示原因。
test("非寰宇限制：訪客「請先註冊登入」、非寰宇「本內容只限寰宇夥伴瀏覽」，寰宇夥伴與管理員不受影響；允許的內容仍守獎銜", async () => {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body ? JSON.stringify(body) : undefined }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const tok = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const admin = await tok("demo-admin");
  const member = await tok("demo-student"); // 寰宇夥伴
  const outsider = await tok("demo-outsider"); // 非寰宇
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  // 四門公開教材（都放在「寰宇課程活動」專區；清單沒設專區時算安麗官方資源）：一般（不允許）、安麗公司主辦、寰宇文化系列、安麗公司主辦但限白金以上
  await run(`INSERT INTO courses (id, title, is_list, status, series, view_scope, is_public, min_rank_code, host_unit, zone) VALUES
    ('cx', '一般教材', 1, 'published', '', 'all', 1, 'none', '台北中心', 'hglobal'),
    ('ca', '安麗教材', 1, 'published', '', 'all', 1, 'none', '安麗公司', 'hglobal'),
    ('cs', '文化教材', 1, 'published', '寰宇文化', 'all', 1, 'none', '', 'hglobal'),
    ('cr', '白金課程', 0, 'published', '', 'all', 0, 'Platinum', '安麗公司', 'hglobal')`);
  for (const id of ["cx", "ca", "cs", "cr"]) await run("INSERT INTO lessons (id, course_id, position, title, kind, media_type, media_ref) VALUES (?, ?, 1, '第一堂', 'lesson', 'youtube', 'dQw4w9WgXcQ')", `l${id}`, id);

  const detail = (id: string, t?: string) => call<CourseDetail>("GET", `/courses/${id}`, t);
  // 訪客
  const gx = (await detail("cx")).data;
  assert.equal(gx.title, "一般教材", "標題與詳細頁照樣看得到");
  assert.deepEqual(gx.gateLines, ["請先註冊登入"]);
  assert.ok(gx.lessons.every((l) => l.locked));
  const gp = await call<{ error: { message: string } }>("GET", "/courses/cx/lessons/lcx/playback");
  assert.equal(gp.status, 401);
  assert.equal(gp.data.error.message, "請先註冊登入");
  assert.equal((await detail("ca")).data.gateLines, undefined, "安麗公司主辦：訪客可用");
  assert.equal((await detail("cs")).data.gateLines, undefined, "寰宇文化系列：訪客可用");
  // 非寰宇會員
  const ox = (await detail("cx", outsider)).data;
  assert.deepEqual(ox.gateLines, ["本內容只限寰宇夥伴瀏覽"]);
  const op = await call<{ error: { message: string } }>("GET", "/courses/cx/lessons/lcx/playback", outsider);
  assert.equal(op.status, 403);
  assert.equal(op.data.error.message, "本內容只限寰宇夥伴瀏覽");
  assert.ok((await detail("ca", outsider)).data.lessons.some((l) => !l.locked), "安麗公司主辦：非寰宇可播放");
  assert.notEqual((await call("GET", "/courses/ca/lessons/lca/playback", outsider)).status, 403);
  const or = (await detail("cr", outsider)).data;
  assert.equal(or.gateLines, undefined, "允許範圍內不顯示寰宇限制");
  assert.ok(or.lessons.every((l) => l.locked), "允許的內容仍要守獎銜與報名（限白金以上的課程）");
  const orp = await call<{ error: { message: string } }>("GET", "/courses/cr/lessons/lcr/playback", outsider);
  assert.equal(orp.status, 403);
  assert.notEqual(orp.data.error.message, "本內容只限寰宇夥伴瀏覽", "不是寰宇限制擋的，原因照原本規則");
  // 清單：看得到，標上原因
  const list = (await call<CourseSummary[]>("GET", "/courses", outsider)).data;
  assert.deepEqual(list.find((c) => c.id === "cx")?.gateLines, ["本內容只限寰宇夥伴瀏覽"]);
  assert.equal(list.find((c) => c.id === "ca")?.gateLines, undefined);
  // 寰宇夥伴與管理員不受影響
  assert.equal((await detail("cx", member)).data.gateLines, undefined);
  assert.ok((await detail("cx", member)).data.lessons.some((l) => !l.locked));
  assert.equal((await detail("cx", admin)).data.gateLines, undefined);

  // 設定頁：杜杜龍改規則（加上台北中心主辦）後，非寰宇就能用；關掉限制全部回到原本規則
  const cfg = (await call<UiConfig>("GET", "/ui-config")).data;
  assert.deepEqual(cfg.app.contentGate.series, ["寰宇文化", "美力之星"]);
  assert.equal((await call("PUT", "/admin/ui-config", outsider, { app: { contentGate: { ...cfg.app.contentGate, hosts: ["安麗公司", "台北中心"] } } })).status, 403, "只有管理員能改");
  await call("PUT", "/admin/ui-config", admin, { app: { contentGate: { ...cfg.app.contentGate, hosts: ["安麗公司", "台北中心"] } } });
  assert.equal((await detail("cx", outsider)).data.gateLines, undefined);
  await call("PUT", "/admin/ui-config", admin, { app: { contentGate: { ...cfg.app.contentGate, on: false } } });
  assert.equal((await detail("cx")).data.gateLines, undefined);
});

test("非寰宇限制設定：存檔前整理（去重、去空白、只收認得的專區）", () => {
  const app = normalizeApp({ contentGate: { on: true, hosts: [" 安麗公司 ", "安麗公司", ""], zones: ["amway_brand", "亂寫"], series: ["寰宇文化"], centerArt: false } });
  assert.deepEqual(app.contentGate, { on: true, hosts: ["安麗公司"], zones: ["amway_brand"], series: ["寰宇文化"], centerArt: false });
  assert.equal(normalizeApp({}).contentGate.on, true, "沒設定時預設開啟");
  assert.deepEqual(normalizeApp({}).contentGate.zones, ["amway_brand", "amway_material"]);
});
