/** 個人頁上主推的清單和課程：本人挑、大家看；看不到的課不出現。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { MyPicks, Picks } from "../../../packages/shared/src/picks.ts";
import { removeMember } from "../src/kernel/tables.ts";
import { world } from "./world.ts";

const AT = "2026-12-20T00:00:00.000Z";
const start = async () => {
  const w = await world();
  const learn = (member: string, ...courses: string[]) => courses.forEach((c) => w.env.WATCH.raw.prepare("INSERT INTO course_state (member_id, course_id, opened_at, started_at) VALUES (?, ?, ?, ?)").run(member, c, AT, AT));
  const list = async (who: string, title: string, item?: string) => (await w.as(who).post<any>("/lists", { title, ...(item ? { item: { kind: "course", id: item } } : {}) })).body.list.id as string;
  const mine = async (who: string) => (await w.as(who).get<MyPicks>("/members/picks")).body;
  const save = async (who: string, b: object) => (await w.as(who).post<MyPicks>("/members/picks", b)).body;
  const seen = async (who: string | null, id: string) => (await w.as(who ?? "guest").get<Picks>(`/members/${id}/picks`)).body;
  return { w, learn, list, mine, save, seen };
};
const ids = (p: Picks) => ({ lists: p.lists.map((x) => x.id), courses: p.courses.map((x) => x.id) });

test("主推：只能挑自己的清單、報名過或學過的課；要私密連結的課不能挑；順序照送來的", async () => {
  const { w, learn, list, mine, save, seen } = await start();
  learn("partner", "c-new", "c-link", "c-hg", "c-draft");
  const [a, b, other] = [await list("partner", "給新朋友", "c-new"), await list("partner", "還沒放東西"), await list("super", "別人的", "c-new")];
  const first = await mine("partner");
  assert.deepEqual(ids(first), { lists: [], courses: [] });
  assert.ok(first.can.lists.length === 2 && ["c-new", "c-hg"].every((id) => first.can.courses.some((x) => x.id === id)));
  assert.ok(!first.can.courses.some((x) => ["c-link", "c-draft", "c-brand"].includes(x.id)), `私密連結、草稿、沒學過的都不在可以挑的裡面：${first.can.courses.map((x) => x.id)}`);

  const saved = await save("partner", { lists: [b, a, other, a], courses: ["c-hg", "c-brand", "c-link", "c-good"] });
  assert.deepEqual(ids(saved), { lists: [b, a], courses: ["c-hg", "c-good"] });
  assert.deepEqual(ids(await mine("partner")), { lists: [b, a], courses: ["c-hg", "c-good"] });
  // 別人看：空的清單不列；上架的課每個人都看得到標題
  assert.deepEqual(ids(await seen("super", "partner")), { lists: [a], courses: ["c-hg", "c-good"] });
  assert.deepEqual(ids(await seen(null, "partner")), { lists: [a], courses: ["c-hg", "c-good"] });
  assert.match((await seen(null, "partner")).lists[0]!.path!, /^\/TW\d+/);
  // 課下架了：不出現，也不會壞
  w.env.DB.raw.exec("UPDATE courses SET status = 'archived' WHERE id = 'c-good'; UPDATE versions SET n = n + 1");
  assert.deepEqual(ids(await seen("super", "partner")).courses, ["c-hg"]);
  assert.deepEqual(ids(await save("partner", {})), { lists: [], courses: [] });
});

test("主推：最多各六個；沒登入不能存；沒有這個人是 404；刪除帳號一起刪", async () => {
  const { w, list, save } = await start();
  const made: string[] = [];
  await list("super", "第一份", "c-new");
  for (let i = 0; i < 7; i++) w.env.DB.raw.prepare("INSERT INTO lists (id, member_id, title, slug, pos, created_at, updated_at) VALUES (?, 'super', ?, ?, ?, ?, ?)").run(`x${i}`, `第 ${i} 份`, `x${i}`, i, AT, AT), made.push(`x${i}`);
  assert.equal((await save("super", { lists: made })).lists.length, 6);
  assert.equal((await w.as("guest").post("/members/picks", { lists: [] })).status, 401);
  assert.equal((await w.as("super").get("/members/no-such/picks")).status, 404);
  await removeMember(w.env, w.app.tables, "super");
  assert.equal(w.all("SELECT * FROM member_picks").length, 0);
});
