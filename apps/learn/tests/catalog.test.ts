/** 目錄、誰看得到、課程卡、分享網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { courseCard, lessonRow } from "../src/domains/catalog/cards.ts";
import type { Domain } from "../src/kernel/domain.ts";
import type { Ctx } from "../src/kernel/ctx.ts";
import { bump } from "../src/kernel/versions.ts";
import { get } from "../src/kernel/router.ts";
import { world } from "./world.ts";

let peek: (c: Ctx) => Promise<unknown> = async () => null;
const probe: Domain = { name: "probe", tables: {}, routes: [get("/t/peek", "guest", (c) => peek(c))] };
const start = () => world({ more: [probe] });
const ask = async <T>(w: Awaited<ReturnType<typeof start>>, who: string, f: (c: Ctx) => Promise<T>): Promise<T> => {
  peek = f;
  const r = await w.as(who).get("/t/peek");
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body as T;
};
const visible = (w: Awaited<ReturnType<typeof start>>, who: string) => ask(w, who, async (c) => (await c.gate()).visible((await c.catalog()).list).map((x) => x.id));

test("目錄：網址、連結區塊、分享編號、堂數", async () => {
  const w = await start();
  const r = await ask(w, "super", async (c) => {
    const cat = await c.catalog();
    const good = cat.courses.get("c-good")!;
    return {
      paths: Object.fromEntries(cat.list.map((x) => [x.id, x.path])),
      items: good.items.map((l) => l.id), learn: cat.courses.get("c-night")!.learn.length, lead: cat.courses.get("c-night")!.lead?.id, person: cat.people.get("p1")!.lessons.map((l) => l.id).slice(0, 2),
    };
  });
  assert.equal(r.paths["c-night"], "/night/2026");
  assert.equal(r.paths["c-class"], "/901/9");
  assert.equal(r.paths["c-amway"], "/course/12");
  assert.ok(r.items.includes("l-n1") && r.items.includes("l-g1"), "連結區塊的教材要在這一頁");
  assert.deepEqual([r.learn, r.lead], [3, "l-n1"], "只有附件的不算一堂");
});
test("上架的課每個人都看得到，能不能看照身分；草稿、封存、私密連結不出現在清單", async () => {
  const w = await start();
  const partner = await visible(w, "partner");
  assert.ok(["c-night", "c-new", "c-class", "c-invite", "c-rank", "c-brand", "c-hg", "c-amway"].every((x) => partner.includes(x)), partner.join());
  assert.ok(!partner.some((x) => ["c-link", "c-old", "c-draft"].includes(x)), partner.join());
  const consumer = await visible(w, "consumer");
  assert.deepEqual(consumer, partner);
  const guest = await visible(w, "guest");
  assert.deepEqual(guest.filter((x) => ["c-good", "c-short"].includes(x)), ["c-good", "c-short"]);
  assert.deepEqual(guest, partner);
  const night = async (who: string) => ask(w, who, async (c) => { const g = await c.gate(); const x = (await c.catalog()).courses.get("c-night")!; return [g.course(x).open, g.course(x).text, g.fits(x)]; });
  assert.deepEqual([await night("partner"), await night("consumer"), await night("guest")], [[true, "", true], [false, "只開放給事業經營者觀看", false], [false, "請先登入", false]]);
  assert.ok((await visible(w, "super")).includes("c-draft"));
});
test("要不要報名、獎銜、自己上台、會長可以", async () => {
  const w = await start();
  const open = (who: string, id: string) => ask(w, who, async (c) => { const g = (await c.gate()).course((await c.catalog()).courses.get(id)!); return [g.see, g.open, g.why]; });
  assert.deepEqual(await open("newbie", "c-class"), [true, false, "enroll"]);
  assert.deepEqual(await open("president", "c-class"), [true, true, null], "自己上台分享的不用報名");
  assert.deepEqual(await open("super", "c-class"), [true, true, null], "可以管理這門課的人不用報名");
  assert.deepEqual(await open("newbie", "c-rank"), [true, false, "rank"]);
  assert.deepEqual(await open("partner", "c-rank"), [true, true, null]);
  assert.deepEqual(await open("founder", "c-invite"), [true, true, null], "創辦人一律直接看");
  assert.deepEqual(await open("guest", "c-hg").then((x) => x[1]), false);
});
test("課程卡和教材列：分享編號用這一頁自己的，鎖住寫原因", async () => {
  const w = await start();
  const r = await ask(w, "newbie", async (c) => {
    const [cat, g] = await Promise.all([c.catalog(), c.gate()]);
    const card = courseCard(c, g, cat.courses.get("c-class")!);
    const good = cat.courses.get("c-good")!;
    return { card, here: lessonRow(g, cat.lessons.get("l-n1")!), there: lessonRow(g, cat.lessons.get("l-n1")!, good) };
  });
  assert.deepEqual([r.card.path, r.card.price, r.card.needsEnroll, r.card.needsReview, r.card.gate.why], ["/901/9", 800, true, true, "enroll"]);
  assert.match(r.card.gate.text, /報名/);
  assert.deepEqual([r.here.no, r.there.no, r.here.people[0]?.name], [1, null, "林示範"]);
});
test("改了內容、加了版本號：管理的人馬上看到新的；別人先拿到舊的，背後重算好，下一次就是新的", async () => {
  const w = await start();
  const title = (who: string) => ask(w, who, async (c) => (await c.catalog()).courses.get("c-good")!.title);
  assert.equal(await title("guest"), "偏鄉愛心活動");
  const change = async (name: string) => {
    w.env.DB.raw.prepare("UPDATE courses SET title = ? WHERE id = 'c-good'").run(name);
    await bump(w.env.DB, "catalog").run();
    w.env.MEMORY!.versionsAt = 0;
  };
  await change("新的名字");
  assert.equal(await title("guest"), "偏鄉愛心活動", "不讓會員等重算");
  await w.drain();
  assert.equal(await title("guest"), "新的名字");
  await change("再改一次");
  assert.equal(await title("super"), "再改一次");
});
test("短網址：課程、系列、中心、人、舊名稱會說要換成哪個", async () => {
  const w = await start();
  const at = async (p: string) => (await w.as("guest").get(`/at?path=${encodeURIComponent(p)}`)).body;
  assert.deepEqual([(await at("/night/2026")).id, (await at("/night")).kind, (await at("/901")).kind, (await at("/speaker001")).kind, (await at("/nothing")).kind], ["c-night", "series", "center", "person", "none"]);
  w.env.DB.raw.exec("INSERT INTO slugs (slug, kind, target_id, moved, created_at) VALUES ('oldnight','series','s-night',1,'2026-01-01T00:00:00.000Z')");
  await bump(w.env.DB, "catalog").run();
  w.env.MEMORY!.versionsAt = 0;
  await at("/night");
  await w.drain();
  assert.equal((await at("/oldnight/2026")).to, "/night/2026");
});
