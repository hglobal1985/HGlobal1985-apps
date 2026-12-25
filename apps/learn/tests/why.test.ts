import assert from "node:assert/strict";
import { test } from "node:test";
import type { WhyPage } from "../../../packages/shared/src/index.ts";
import { world } from "./world.ts";

const ask = async (w: Awaited<ReturnType<typeof world>>, as: string, who: string, course: string, lesson = "") => (await w.as(as).get(`/admin/why?who=${who}&course=${course}${lesson ? `&lesson=${lesson}` : ""}`)) as { status: number; body: WhyPage };
const bad = (p: WhyPage) => p.rows.filter((r) => !r.ok).map((r) => r.key);

test("為什麼看不到：說的和會員自己打開時看到的一樣", async () => {
  const w = await world();
  const rows = w.env.DB.raw.prepare("SELECT id FROM courses").all() as { id: string }[];
  for (const who of ["partner", "newbie", "consumer", "outsider", "president", "founder"]) {
    for (const { id } of rows) {
      const own = await w.as(who).get(`/courses/${id}`);
      const page = await ask(w, "super", who, id);
      assert.equal(page.status, 200, JSON.stringify(page.body));
      assert.equal(page.body.open, bad(page.body).length === 0, `${who} ${id}`);
      // 會員自己打開是「從連結進來」的，私密連結的課會打得開；其他的一定一樣
      if (own.status === 200 && !own.body.card.scope.startsWith("link_")) assert.equal(page.body.open, own.body.card.gate.open, `${who} ${id} ${JSON.stringify(page.body.rows)}`);
    }
  }
});
test("訪客也查得到；找課可以打名字、也可以貼會員傳來的網址", async () => {
  const w = await world();
  const guest = await ask(w, "super", "guest", "c-night");
  assert.equal(guest.status, 200);
  assert.equal(guest.body.who, null);
  const night = (await w.as("super").get(`/courses/c-night`)).body.card;
  const items = async (q: string, as = "super") => (await w.as(as).get(`/admin/why/items?q=${encodeURIComponent(q)}`)).body.items as WhyPage["item"][];
  assert.ok((await items(night.title.slice(0, 3))).some((x) => x.course === "c-night" && !x.lesson));
  const link = await items(`我打不開這個 https://learn.hglobal1985.com/night/2026?1 請幫我看`);
  assert.deepEqual([link[0]?.course, !!link[0]?.lesson, link.at(-1)?.lesson], ["c-night", true, null]);
  assert.deepEqual(await items("https://learn.hglobal1985.com/nothing-here-999"), []);
  // 沒上架的課，不能編它的人找不到
  const draft = (await w.as("super").get("/admin/why/items?q=" + encodeURIComponent((w.env.DB.raw.prepare("SELECT title FROM courses WHERE id = 'c-draft'").get() as { title: string }).title))).body.items;
  assert.ok(draft.some((x: { course: string }) => x.course === "c-draft"));
});
test("會長只能查自己中心的人；一般會員不能用", async () => {
  const w = await world();
  const boss = w.cards.find((x) => x.id === "president")!;
  const same = w.cards.find((x) => x.registered && x.id !== "president" && x.center?.id === boss.center?.id);
  const other = w.cards.find((x) => x.registered && x.center && x.center.id !== boss.center?.id) ?? w.cards.find((x) => x.registered && !x.center)!;
  if (same) assert.equal((await ask(w, "president", same.id, "c-night")).status, 200);
  assert.equal((await ask(w, "president", other.id, "c-night")).status, 403);
  assert.equal((await ask(w, "partner", "partner", "c-night")).status, 403);
  const found = (await w.as("president").get(`/admin/why/people?ids=${other.id}`)).body;
  assert.deepEqual(found.items, []);
  assert.match(found.note, /你負責的中心/);
});
