import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import { syncAutoShorts } from "../src/core/short-rules.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

type Course = { id: string; listType: string; seriesListType: string | null; isShorts: boolean; lessons: { id: string; title: string; isShort?: boolean; shortManual?: boolean }[] };
type Idx = { lessons: { id: string; isShorts: boolean; isSpeaker: boolean }[] };

function setup() {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  return { env, call, login };
}

async function makeCourse(s: ReturnType<typeof setup>, admin: string, title: string, extra: Record<string, unknown> = {}) {
  const c = (await s.call<Course>("POST", "/admin/courses", admin, { title, hostUnit: "寰宇總部", ...extra })).data;
  await s.call("PATCH", `/admin/courses/${c.id}`, admin, { status: "published" });
  return c.id;
}
async function addVideo(s: ReturnType<typeof setup>, admin: string, courseId: string, title: string, ref: string, minutes: number, more: Record<string, unknown> = {}) {
  const id = (await s.call<Course>("POST", `/admin/courses/${courseId}/lessons`, admin, { title, kind: "material" })).data.lessons.find((l) => l.title === title)!.id;
  await s.call("PATCH", `/admin/lessons/${id}`, admin, { mediaType: "youtube", mediaRef: ref, ...more });
  await s.env.DB.prepare("UPDATE lessons SET duration_minutes = ? WHERE id = ?").bind(minutes, id).run();
  return id;
}

test("短片自動規則：單一影片、未滿 15 分鐘才算；裁切成多段、音檔不算；手動勾過的自動規則不改", async () => {
  const s = setup();
  const admin = await s.login("demo-admin");
  const c = await makeCourse(s, admin, "混合課");
  const short = await addVideo(s, admin, c, "短的", "vidShort001", 8);
  const long = await addVideo(s, admin, c, "長的", "vidLong0001", 40);
  const edge = await addVideo(s, admin, c, "剛好十五", "vidEdge0001", 15);
  const cut = await addVideo(s, admin, c, "裁切段", "vidCut00001", 5, { startSeconds: 0, endSeconds: 300 });
  const sameSrc = await addVideo(s, admin, c, "同一支被裁切過", "vidCut00001", 5);
  await syncAutoShorts(s.env.DB);
  const flags = async () => Object.fromEntries((await s.env.DB.prepare("SELECT id, is_short, short_manual FROM lessons WHERE course_id = ?").bind(c).all<{ id: string; is_short: number; short_manual: number }>()).results.map((r: { id: string; is_short: number; short_manual: number }) => [r.id, [r.is_short, r.short_manual]]));
  let f = await flags();
  assert.deepEqual([f[short], f[long], f[edge], f[cut], f[sameSrc]], [[1, 0], [0, 0], [1, 0], [0, 0], [0, 0]]);
  // 手動：長的勾成短片、短的取消；自動規則重算不改它們
  await s.call("PATCH", `/admin/lessons/${long}`, admin, { isShort: true });
  await s.call("PATCH", `/admin/lessons/${short}`, admin, { isShort: false });
  await syncAutoShorts(s.env.DB);
  f = await flags();
  assert.deepEqual([f[short], f[long]], [[0, 1], [1, 1]]);
  // 編輯面板讀得到目前狀態與是否手動
  const detail = (await s.call<Course>("GET", `/courses/${c}`, admin)).data;
  const l = detail.lessons.find((x) => x.id === long)!;
  assert.equal(l.isShort, true);
  assert.equal(l.shortManual, true);
  // 恢復自動判斷（isShort: null）
  await s.call("PATCH", `/admin/lessons/${long}`, admin, { isShort: null });
  f = await flags();
  assert.deepEqual(f[long], [0, 0]);
  // 單元索引：短片照 is_short
  const idx = (await s.call<Idx>("GET", "/search-index", admin)).data.lessons;
  assert.equal(idx.find((x) => x.id === edge)?.isShorts, true);
  assert.equal(idx.find((x) => x.id === long), undefined, "混合類的一般教材卡，不是短片的教材不進單元索引");
});

test("課程清單類型：系列設定優先；短片類底下影片一律是短片、主題類底下一律是主題", async () => {
  const s = setup();
  const admin = await s.login("demo-admin");
  const a = await makeCourse(s, admin, "系列裡的課", { series: "短片系列" });
  const longA = await addVideo(s, admin, a, "長片", "vidLongA001", 50);
  const b = await makeCourse(s, admin, "主題課", { listType: "theme" });
  const vb = await addVideo(s, admin, b, "新品介紹", "vidThemeB01", 50);
  let idx = (await s.call<Idx>("GET", "/search-index", admin)).data.lessons;
  assert.equal(idx.find((x) => x.id === longA), undefined, "還是混合類：40 分以上不是短片");
  assert.equal(idx.find((x) => x.id === vb)?.isSpeaker, true, "教材卡自己設主題類");
  // 系列設成短片類（只有超級管理員能改）
  assert.equal((await s.call("PUT", "/admin/series-settings", admin, { series: "短片系列", listType: "shorts" })).status, 200);
  const settings = (await s.call<{ series: string; listType: string }[]>("GET", "/series-settings")).data;
  assert.equal(settings.find((x) => x.series === "短片系列")?.listType, "shorts");
  idx = (await s.call<Idx>("GET", "/search-index", admin)).data.lessons;
  assert.equal(idx.find((x) => x.id === longA)?.isShorts, true, "短片類：不看片長");
  const ca = (await s.call<Course>("GET", `/courses/${a}`, admin)).data;
  assert.equal(ca.seriesListType, "shorts");
  assert.equal(ca.isShorts, true);
  // 系列優先：教材卡自己設主題類，系列是短片類 → 照系列
  await s.call("PATCH", `/admin/courses/${a}`, admin, { listType: "theme" });
  idx = (await s.call<Idx>("GET", "/search-index", admin)).data.lessons;
  assert.equal(idx.find((x) => x.id === longA)?.isShorts, true);
  assert.equal(idx.find((x) => x.id === longA)?.isSpeaker, false);
  // 系列改回混合類 → 教材卡自己的主題類生效
  await s.call("PUT", "/admin/series-settings", admin, { series: "短片系列", listType: "mixed" });
  idx = (await s.call<Idx>("GET", "/search-index", admin)).data.lessons;
  assert.equal(idx.find((x) => x.id === longA)?.isSpeaker, true);
  assert.equal(idx.find((x) => x.id === longA)?.isShorts, false);
});

test("重新掃描全站：先預覽（手動改過的另外列出），要輸入 ok；可選保留或覆蓋手動設定", async () => {
  const s = setup();
  const admin = await s.login("demo-admin");
  const student = await s.login("demo-student");
  const c = await makeCourse(s, admin, "掃描課");
  const v10 = await addVideo(s, admin, c, "十分鐘", "vidTen00001", 10);
  const v20 = await addVideo(s, admin, c, "二十分鐘", "vidTwenty01", 20);
  const v25 = await addVideo(s, admin, c, "二十五分鐘", "vidTwenty05", 25);
  await syncAutoShorts(s.env.DB);
  await s.call("PATCH", `/admin/lessons/${v25}`, admin, { isShort: false }); // 手動：不是短片
  assert.equal((await s.call("GET", "/admin/short-rule", student)).status, 403);
  const rule = (await s.call<{ maxMinutes: number; shorts: number; manual: number }>("GET", "/admin/short-rule", admin)).data;
  assert.equal(rule.maxMinutes, 15);
  assert.equal(rule.manual, 1);
  // 門檻改 30 分：二十分鐘會變短片（自動），二十五分鐘手動過＝衝突
  const pv = (await s.call<{ toOn: { id: string }[]; toOff: { id: string }[]; manual: { id: string; next: boolean }[]; counts: { toOn: number; manual: number } }>("GET", "/admin/short-rule/preview?minutes=30", admin)).data;
  assert.deepEqual(pv.toOn.map((x) => x.id), [v20]);
  assert.deepEqual(pv.toOff, []);
  assert.deepEqual(pv.manual.map((x) => [x.id, x.next]), [[v25, true]]);
  // 沒輸入 ok 不執行
  assert.equal((await s.call("POST", "/admin/short-rule/apply", admin, { maxMinutes: 30, overwriteManual: false })).status, 400);
  assert.equal((await s.call("POST", "/admin/short-rule/apply", student, { maxMinutes: 30, overwriteManual: false, confirm: "ok" })).status, 403);
  // 保留手動
  const r1 = (await s.call<{ ok: boolean; changed: number; manualReset: number }>("POST", "/admin/short-rule/apply", admin, { maxMinutes: 30, overwriteManual: false, confirm: "ok" })).data;
  assert.deepEqual([r1.changed, r1.manualReset], [1, 0]);
  const get = async (id: string) => ({ ...(await s.env.DB.prepare("SELECT is_short, short_manual FROM lessons WHERE id = ?").bind(id).first<{ is_short: number; short_manual: number }>())! });
  assert.deepEqual(await get(v20), { is_short: 1, short_manual: 0 });
  assert.deepEqual(await get(v25), { is_short: 0, short_manual: 1 });
  assert.deepEqual(await get(v10), { is_short: 1, short_manual: 0 });
  assert.equal((await s.call<{ maxMinutes: number }>("GET", "/admin/short-rule", admin)).data.maxMinutes, 30, "門檻存起來，之後新匯入照新門檻");
  // 覆蓋手動
  const r2 = (await s.call<{ changed: number; manualReset: number }>("POST", "/admin/short-rule/apply", admin, { maxMinutes: 30, overwriteManual: true, confirm: "OK" })).data;
  assert.equal(r2.manualReset, 1);
  assert.deepEqual(await get(v25), { is_short: 1, short_manual: 0 });
});

test("「一般」併入「未分類」：沒填分類的新教材卡是未分類；存分類時拿掉「一般」", async () => {
  const s = setup();
  const admin = await s.login("demo-admin");
  const c = (await s.call<{ id: string; category: string }>("POST", "/admin/courses", admin, { title: "沒分類", hostUnit: "寰宇總部" })).data;
  assert.equal(c.category, "");
  // 直接寫資料庫、沒給分類（品牌卡、同步建立的教材卡就是這樣）→ 觸發器改成未分類
  await s.env.DB.prepare("INSERT INTO courses (id, title) VALUES ('craw0001', '同步建立')").run();
  assert.equal((await s.env.DB.prepare("SELECT category FROM courses WHERE id = 'craw0001'").first<{ category: string }>())?.category, "");
  const saved = (await s.call<{ category: string }>("PATCH", `/admin/courses/${c.id}`, admin, { category: "一般、培訓" })).data;
  assert.equal(saved.category, "培訓");
  const only = (await s.call<{ category: string }>("PATCH", `/admin/courses/${c.id}`, admin, { category: "一般" })).data;
  assert.equal(only.category, "");
});
