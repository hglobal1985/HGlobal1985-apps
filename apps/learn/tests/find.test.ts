/** 找課的抽屜：露出的封面、新 N、看過幾門、學過幾成、按住先看一眼、幫我挑一門。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FindGift, type FindMine, type FindPage, type FindPeek, iso, NEW_DAYS } from "../src/shared.ts";
import { bump } from "../src/kernel/versions.ts";
import { type World, world } from "./world.ts";

type Who = Parameters<World["as"]>[0];
const find = async (w: World, who: Who) => (await w.as(who).get<FindPage>("/find")).body.heads;
const DAY = 86_400_000;
/** 直接改資料庫以後，讓伺服器重新讀目錄。 */
const change = async (w: World, sql: string) => {
  w.env.DB.raw.exec(sql);
  await bump(w.env.DB, "catalog").run();
  w.env.MEMORY!.versionsAt = 0;
  // 管理的人馬上拿到新的，順便把大家的也換好。
  await w.as("super").get("/find");
  await w.drain();
};
const age = (w: World, days: number) => {
  const at = iso(Date.now() - days * DAY);
  return change(w, `UPDATE lessons SET created_at = '${at}'; UPDATE courses SET created_at = '${at}'`);
};
const seen = (w: World, who: string, play: string, done = true) => w.env.WATCH.raw.exec(`INSERT OR REPLACE INTO watch (member_id, play_id, lesson_id, course_id, pct, done_at, first_at, last_at) VALUES ('${who}', '${play}', '', '', ${done ? 100 : 0}, ${done ? `'${iso()}'` : "NULL"}, '${iso()}', '${iso()}')`);

test("新 N：照後台的天數算，超過就不標；0＝都不標", async () => {
  const w = await world();
  const fresh = async () => (await find(w, "partner")).find((h) => h.key === "courses")!;
  await age(w, 1);
  const h = await fresh();
  assert.ok(h.fresh! > 0 && h.fresh! <= h.count!);
  assert.ok(h.tiles.some((t) => t.fresh));
  await age(w, NEW_DAYS.usual + 2);
  assert.equal((await fresh()).fresh, 0);
  const now = (await w.as("super").get<{ value: { newDays: number } }>("/admin/settings/heads")).body.value;
  assert.equal(now.newDays, NEW_DAYS.usual);
  const days = async (newDays: number) => {
    assert.equal((await w.as("super").put("/admin/settings/heads", { change: { newDays } })).status, 200);
    w.env.MEMORY!.versionsAt = 0;
    await fresh();
    await w.drain();
  };
  await days(30);
  assert.ok((await fresh()).fresh! > 0);
  await days(0);
  assert.equal((await fresh()).fresh, 0);
});

test("露出來的封面最多三張、不重複；看過幾門只給會員", async () => {
  const w = await world();
  for (const h of await find(w, "partner")) {
    const src = (h.peeks ?? []).map((p) => p.src);
    assert.ok(src.length <= 3 && new Set(src).size === src.length);
    if (h.tiles.length) assert.ok(h.tiles.every((t) => typeof t.seen === "number"));
  }
  assert.ok((await find(w, "guest")).flatMap((h) => h.tiles).every((t) => t.seen === undefined));
});

test("學過幾成：訪客是空的；看完一支就不是 0", async () => {
  const w = await world();
  const mine = async (who: Who) => (await w.as(who).get<FindMine>("/find/mine")).body.learned;
  assert.deepEqual(await mine("guest"), {});
  assert.equal((await mine("partner")).courses, 0);
  const g = (await w.as("partner").get<FindGift>("/find/gift")).body;
  const play = w.one<{ play_id: string }>(`SELECT play_id FROM lessons WHERE id = '${g.tile!.id}'`)!.play_id;
  seen(w, "partner", play);
  assert.ok(Object.values(await mine("partner")).some((n) => n! > 0 && n! <= 100));
});

test("先看一眼：最多三門；沒有的、亂寫的照規矩回答", async () => {
  const w = await world();
  const tiles = (await find(w, "partner")).flatMap((h) => h.tiles).filter((t) => t.courses && t.lessons);
  assert.ok(tiles.length);
  for (const t of tiles) {
    const r = await w.as("partner").get<FindPeek>(`/find/peek?kind=${t.kind}&id=${t.id}`);
    assert.equal(r.status, 200, `${t.kind} ${t.id}`);
    assert.ok(r.body.rows.length > 0 && r.body.rows.length <= 3, t.title);
  }
  for (const kind of ["series", "brand", "center", "course"]) assert.equal((await w.as("partner").get(`/find/peek?kind=${kind}&id=nope`)).status, 404);
  assert.equal((await w.as("partner").get("/find/peek?kind=x&id=1")).status, 400);
});

test("幫我挑一門：不重複、不挑看過的；全看過就說清楚", async () => {
  const w = await world();
  const pick = async (who: Who, not: string[] = []) => (await w.as(who).get<FindGift>(`/find/gift?not=${not.join(",")}`)).body;
  const ids: string[] = [];
  for (let g = await pick("partner"); g.tile && !ids.includes(g.tile.id); g = await pick("partner", ids)) ids.push(g.tile.id);
  assert.ok(ids.length > 0);
  // 打開一下就關掉的還會再挑到；看完的不會。
  const plays = new Set(w.all<{ play_id: string }>(`SELECT play_id FROM lessons WHERE id IN (${ids.map((x) => `'${x}'`).join(",")})`).map((r) => r.play_id));
  for (const p of plays) seen(w, "partner", p, false);
  assert.ok((await pick("partner")).tile);
  for (const p of plays) seen(w, "partner", p);
  assert.deepEqual(await pick("partner"), { tile: null, course: "", why: "seen" });
  await change(w, "UPDATE lessons SET media_id = NULL");
  assert.equal((await pick("partner")).why, "none");
});
