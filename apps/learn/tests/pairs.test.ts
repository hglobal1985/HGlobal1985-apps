/** 「可能是夫妻」的建議：表揚大會的上台名單，兩位兩位配。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import type { PairPage } from "../../../packages/shared/src/pairs.ts";
import type { TodayPage } from "../src/shared.ts";
import { runWatches } from "../src/domains/notices/owner.ts";
import { Job } from "../src/kernel/jobs.ts";
import { world } from "./world.ts";

const NAMES = ["甲一", "乙一", "丙一", "丁一", "戊一", "己一"];
/** 把示範的「成功之夜」當成表揚大會，三筆教材各放幾位。 */
async function stage(found: Record<string, { id: string | null; coupled?: boolean }>) {
  const asked: string[][] = [];
  const w = await world({
    id: {
      "names/match": (b) => {
        const { names } = b as { names: string[] };
        asked.push(names);
        return { list: names.filter((n) => found[n]).map((name) => ({ name, id: found[name]!.id, registered: true, coupled: !!found[name]!.coupled })) };
      },
    },
  });
  const db = w.env.DB.raw;
  db.exec("INSERT INTO slugs (slug, kind, target_id, moved, created_at) VALUES ('Award', 'series', 's-night', 0, '2026-01-01'); DELETE FROM lesson_people");
  NAMES.forEach((n, i) => db.exec(`INSERT INTO people (id, name, member_id, created_at, updated_at) VALUES ('x${i}', '${n}', ${i === 0 ? "'president'" : "NULL"}, 'a', 'a')`));
  const put = (lesson: string, list: number[]) => list.forEach((i, pos) => db.exec(`INSERT INTO lesson_people (lesson_id, pos, person_id) VALUES ('${lesson}', ${pos}, 'x${i}')`));
  put("l-n1", [0, 1, 2, 3]);
  put("l-n2", [1, 0]);
  put("l-n3", [4, 5]);
  db.exec("UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
  return { w, asked, page: async () => (await w.as("super").get<PairPage>("/members/pairs")).body };
}
test("排在一起的配成一對，同一對只列一次、寫出現幾筆；誰已經是夫妻就不再問", async () => {
  const { page, asked } = await stage({ 丙一: { id: "book-3", coupled: true }, 己一: { id: null } });
  const r = await page();
  assert.deepEqual(r.list.map((x) => [x.a.name, x.a.id, x.b.name, x.b.id, x.n]), [["甲一", "president", "乙一", null, 2], ["戊一", null, "己一", null, 1]]);
  assert.equal(r.list[0]!.course.title, "成功之夜 2026");
  assert.ok(asked.every((x) => !x.includes("甲一")), "已經連到會員的不用再問名字");
});
test("按過「不是」「單身」的不再列、往後繼續配；可以拿回來；只有超級管理員能用", async () => {
  const { w, page } = await stage({});
  assert.deepEqual((await page()).list.map((x) => x.key), ["乙一|甲一", "丁一|丙一", "己一|戊一"].map((k) => k.split("|").sort().join("|")));
  let r = (await w.as("super").post<PairPage>("/members/pairs/skip", { names: ["甲一", "乙一"] })).body;
  assert.deepEqual(r.list.map((x) => `${x.a.name}${x.b.name}`), ["乙一丙一", "戊一己一"]);
  r = (await w.as("super").post<PairPage>("/members/pairs/skip", { names: ["戊一"] })).body;
  assert.deepEqual(r.list.map((x) => `${x.a.name}${x.b.name}`), ["乙一丙一"]);
  assert.deepEqual(r.skipped.map((x) => x.names).sort(), [["戊一"], ["甲一", "乙一"]].sort());
  for (const s of r.skipped) r = (await w.as("super").post<PairPage>("/members/pairs/back", { key: s.key })).body;
  assert.equal(r.list.length, 3);
  assert.equal((await w.as("super").post("/members/pairs/skip", { names: ["甲一", " 甲 一"] })).status, 400);
  assert.equal((await w.as("secretary").get("/members/pairs")).status, 403);
});
test("主動提醒：第一次只記下來，之後有新的一對才通知一次", async () => {
  const { w } = await stage({ 甲一: { id: null, coupled: true }, 戊一: { id: null, coupled: true } });
  const job = () => new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  const told = () => w.all<{ title: string }>("SELECT title FROM notices WHERE title LIKE '%夫妻%'").map((x) => x.title);
  await runWatches(job(), { force: true, only: ["couples"] });
  assert.deepEqual(told(), []);
  w.env.DB.raw.exec("INSERT INTO people (id, name, created_at, updated_at) VALUES ('y1', '庚一', 'a', 'a'), ('y2', '辛一', 'a', 'a'); INSERT INTO lesson_people (lesson_id, pos, person_id) VALUES ('l-class1', 1, 'y1'), ('l-class1', 2, 'y2'), ('l-n3', 2, 'y1'), ('l-n3', 3, 'y2'); UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
  await runWatches(job(), { force: true, only: ["couples"] });
  assert.deepEqual(told(), ["有 1 對上台的人可能是夫妻"]);
});

test("「今天」：會員自己新綁定的夫妻列兩個星期；確認過的不再列；總部綁的、舊的不列", async () => {
  const day = (n: number) => new Date(Date.now() - n * 86_400_000).toISOString();
  const half = (id: string, name: string) => ({ id, name, display: name, short: null, avatar: null, registered: true, rank: null, center: "向陽中心" });
  const one = (id: string, at: string, by: string) => ({ id, people: [half(`${id}a`, "甲示範"), half(`${id}b`, "乙示範")], label: null, custom: null, first: null, mode: "shared", rank: "白金", at, by });
  const list = [one("d1", day(1), "member"), one("d2", day(1), "staff"), one("d3", day(20), "member")];
  const w = await world({ id: { "couples/list": () => ({ list }) } });
  const me = w.as("super");
  const now = async () => (await me.get<TodayPage>("/admin/today")).body.groups.find((g) => g.kind === "couple");
  const g = (await now())!;
  assert.equal(g.n, 1);
  assert.equal(g.items[0]!.title, "甲示範 和 乙示範");
  const [ok, end] = g.items[0]!.buttons!;
  assert.deepEqual(end!.body, { id: "d1a" });
  assert.equal((await me.post(ok!.path, ok!.body)).status, 200);
  assert.equal(await now(), undefined);
});
