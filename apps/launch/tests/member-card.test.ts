import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 杜杜龍 2026-12-12：個人名片——自我介紹、聯絡連結、主推清單與課程；顯示在個人頁，訪客也看得到。
test("個人名片：存檔檢查、個人頁顯示、訪客只看得到公開課程", async () => {
  const env: Env = { DB: createTestDb(), DEMO_LOGIN: "on" };
  const call = async <T = Record<string, unknown>,>(method: string, path: string, opts: { token?: string; body?: unknown } = {}) => {
    const res = await handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(opts.token ? { authorization: `Bearer ${opts.token}` } : {}) }, body: opts.body === undefined ? undefined : JSON.stringify(opts.body) }), env);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", { body: { sub } })).data.token;
  const [me, other] = await Promise.all([login("demo-student"), login("demo-desk")]);
  const db = env.DB;
  const courses = (await db.prepare("SELECT id, view_scope AS v FROM courses WHERE status = 'published' AND is_list = 0 AND view_scope IN ('all', 'members') ORDER BY view_scope LIMIT 20").all<{ id: string; v: string }>()).results;
  const open = courses.find((c) => c.v === "all");
  const pick = open ?? courses[0]!;
  await db.prepare("INSERT OR IGNORE INTO enrollments (member_sub, course_id) VALUES ('demo-student', ?)").bind(pick.id).run().catch(() => undefined);
  type Mine = { card: { intro: string; links: { label: string; url: string }[]; lists: string[]; courses: string[] }; options: { lists: { id: string }[]; courses: { id: string }[] } };
  const mine0 = (await call<Mine>("GET", "/me/card", { token: me })).data;
  assert.deepEqual(mine0.card, { intro: "", links: [], lists: [], courses: [] });
  assert.equal((await call("GET", "/me/card")).status, 401);
  // 檢查
  assert.equal((await call("PUT", "/me/card", { token: me, body: { intro: "字".repeat(301) } })).status, 400);
  assert.equal((await call("PUT", "/me/card", { token: me, body: { links: [{ label: "壞", url: "javascript:alert(1)" }] } })).status, 400);
  assert.equal((await call("PUT", "/me/card", { token: me, body: { links: Array.from({ length: 5 }, (_, i) => ({ label: `L${i}`, url: "https://line.me/x" })) } })).status, 400);
  const canPick = mine0.options.courses.some((c) => c.id === pick.id);
  const saved = await call<{ card: Mine["card"] }>("PUT", "/me/card", { token: me, body: { intro: "  我是測試學員，歡迎一起學習  ", links: [{ label: "加我 LINE", url: "https://line.me/ti/p/abc" }], lists: ["not-mine"], courses: [pick.id, "no-such-course"] } });
  assert.equal(saved.status, 200);
  assert.equal(saved.data.card.intro, "我是測試學員，歡迎一起學習");
  assert.deepEqual(saved.data.card.lists, [], "不是自己的清單不會存");
  assert.deepEqual(saved.data.card.courses, canPick ? [pick.id] : [], "不在可選範圍的課程不會存");
  // 個人頁：別的會員、訪客都看得到名片
  type P = { nameCard: { intro: string; links: { label: string }[]; courses: { id: string }[] } | null };
  const seen = (await call<P>("GET", "/people?sub=demo-student", { token: other })).data.nameCard;
  assert.equal(seen?.intro, "我是測試學員，歡迎一起學習");
  assert.equal(seen?.links[0]?.label, "加我 LINE");
  const guest = (await call<P>("GET", "/people?sub=demo-student")).data.nameCard;
  assert.equal(guest?.intro, "我是測試學員，歡迎一起學習");
  if (canPick) assert.deepEqual(guest!.courses.map((c) => c.id), pick.v === "all" ? [pick.id] : [], "訪客只看得到完全公開的課程");
  // 沒寫名片的人＝null
  assert.equal((await call<P>("GET", "/people?sub=demo-desk", { token: me })).data.nameCard, null);
  // 清空
  await call("PUT", "/me/card", { token: me, body: {} });
  assert.equal((await call<P>("GET", "/people?sub=demo-student", { token: other })).data.nameCard, null);
});
