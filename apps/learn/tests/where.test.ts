/** 教育中心自動歸類（杜杜龍 2026-12-27）：中心辦的、沒有選系列的課，自動算「教育中心・○○中心」；不改資料、網址不變，看不看得到照原本那一個判斷。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { seedWhere } from "../dev/demo-where.ts";
import { type CoursePage, diff, type LibPage, type PickGroup, type PickPage, type StudioDoc, type TodoGroup } from "../src/shared.ts";
import { world } from "./world.ts";

async function start() {
  const w = await world();
  await seedWhere(w.env.DB);
  return w;
}
const ids = (r: { body: PickPage }) => r.body.courses.map((x) => x.id).sort();

test("課程頁：沒有系列、中心辦的寫「教育中心・○○中心」，返回也到那個中心；網址不變", async () => {
  const w = await start();
  const page = async (id: string) => (await w.as("partner").get<CoursePage>(`/courses/${id}`)).body;
  const one = await page("w-one");
  assert.deepEqual([one.card.series, one.card.place, one.up, one.card.path], [null, { name: "教育中心・示範二中心", path: "/902" }, "/902", "/902/81"]);
  // 有系列的照舊；安麗公司不是教育中心；沒有寫主辦的什麼都不寫。
  const night = await page("c-night");
  assert.deepEqual([night.card.series?.name, night.card.place], ["成功之夜", undefined]);
  for (const id of ["w-amway", "w-lost"]) assert.deepEqual(await page(id).then((x) => [x.card.series, x.card.place, x.up]), [null, undefined, "/find"], id);
  assert.ok(!JSON.stringify([one, await page("w-lost")]).includes("未分類"));
});

test("找課「哪裡辦的」：總部、教育中心、再選哪一個中心；有系列、沒系列的都找得到，每個人都一樣", async () => {
  const w = await start();
  const groups = (await w.as("partner").get<{ groups: PickGroup[] }>("/find/picks")).body.groups;
  const place = groups.find((g) => g.kind === "place")!;
  assert.deepEqual(place.items.map((x) => x.label), ["總部", "教育中心", "示範一中心", "示範二中心"], "沒有課的中心、安麗公司不列");
  const pick = (who: string, value: string) => w.as(who).get<PickPage>(`/find/pick?kind=place&value=${value}`);
  const all = await pick("partner", "centers");
  assert.deepEqual([all.body.label, ids(all)], ["教育中心", ["c-class", "c-free", "c-invite", "w-hg", "w-one", "w-two"]]);
  assert.equal(place.items[1]!.n, all.body.courses.length, "數字是有幾門課");
  assert.ok(all.body.items.some((x) => x.id === "wl-one"));
  assert.deepEqual(ids(await pick("partner", "u2")), ["c-free", "w-one"]);
  assert.deepEqual(ids(await pick("partner", "hq")), ["w-hq"], "主辦空白、指導單位是總部的算總部");
  // 寰宇夥伴限定的：每個人都找得到，沒登入、不是夥伴的人鎖著，寫原因。
  for (const who of ["guest", "consumer"]) assert.equal((await pick(who, "centers")).body.courses.find((x) => x.id === "w-hg")?.gate.open, false, who);
  const found = await w.as("partner").get(`/search?q=${encodeURIComponent("教育中心 十月分享會")}`);
  assert.ok(JSON.stringify(found.body).includes("w-one"), "搜尋「教育中心」也找得到");
});

test("後台內容清單：哪裡辦的、哪一個中心、還沒歸到系列；每一列寫清楚", async () => {
  const w = await start();
  const list = async (q: string) => (await w.as("super").get<LibPage>(`/admin/content?kind=course&${q}`)).body.items;
  const names = async (q: string) => (await list(q)).map((x) => x.id.slice(2)).sort();
  assert.deepEqual(await names("place=centers"), ["c-class", "c-free", "c-invite", "w-hg", "w-one", "w-two"]);
  assert.deepEqual(await names("place=centers&unit=u2"), ["c-free", "w-one"]);
  assert.deepEqual(await names("place=hq"), ["w-hq"]);
  assert.deepEqual(await names("place=amway"), ["w-amway"]);
  assert.deepEqual(await names("series=none"), ["w-amway", "w-lost"]);
  assert.equal((await names("series=s-none")).length, 5, "以前的連結照樣能用");
  assert.equal((await list("place=centers&unit=u2")).find((x) => x.id === "c:w-one")!.at, "教育中心・示範二中心");
});

test("待辦「還沒歸到系列的課」只算不是中心辦的；選好系列就不見，可以復原", async () => {
  const w = await start();
  const lost = async () => (await w.as("super").get<{ groups: TodoGroup[] }>("/todos")).body.groups.find((g) => g.kind === "unsorted");
  const g = (await lost())!;
  assert.deepEqual([g.items.map((x) => x.id).sort(), g.link], [["unsorted:w-amway", "unsorted:w-lost"], "/admin/content?kind=course&state=published&series=none"]);
  const r = await w.as("super").post("/admin/content", { do: "series", series: "s-new", ids: ["c:w-lost"] });
  assert.equal(r.status, 200);
  assert.deepEqual((await lost())!.items.map((x) => x.id), ["unsorted:w-amway"]);
  await w.as("super").post(`/undo/${r.body.undo[0].id}`);
  assert.equal((await lost())!.n, 2);
});

test("沒有系列的卡換專區只換那一張；改成不選系列，專區留在原本那一區", async () => {
  const w = await start();
  const head = (id: string) => w.env.DB.raw.prepare("SELECT head FROM courses WHERE id = ?").get(id) as { head: string };
  assert.equal((await w.as("super").post("/admin/content", { do: "head", head: "amway", ids: ["c:w-amway"] })).status, 200);
  assert.deepEqual(["w-amway", "w-one", "w-lost"].map((id) => head(id).head), ["amway", "courses", "courses"]);
  const me = w.as("super");
  const was = (await me.get("/studio/courses/w-hq")).body.doc as StudioDoc;
  const doc = structuredClone(was);
  doc.course.series = "s-none";
  assert.equal((await me.post("/studio/courses/w-hq/publish", { edits: diff(was, doc) })).status, 200);
  assert.equal(w.one("SELECT series_id AS s FROM courses WHERE id = 'w-hq'").s, "s-none");
  assert.equal(head("w-hq").head, "courses");
});
