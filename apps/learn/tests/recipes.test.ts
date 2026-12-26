/** 食譜：投稿、審核、照片、短網址、分類、換上傳者、復原。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type RecipePage, type RecipesPage, recipeLead, recipeLines, recipeParts } from "../src/shared.ts";
import { cardOf, worldWithPages } from "./cards.ts";
import { type World, world } from "./world.ts";

type Res = { status: number; body: any };
const post = (w: World, who: string, path: string, body: unknown = {}) => w.as(who).post(path, body) as Promise<Res>;
const put = (w: World, who: string, path: string, body: unknown = {}) => w.as(who).put(path, body) as Promise<Res>;
const list = async (w: World, who: string, q = "") => (await w.as(who).get<RecipesPage>(`/recipes${q && `?q=${encodeURIComponent(q)}`}`)).body;
const page = (w: World, who: string, id: string) => w.as(who).get<RecipePage>(`/recipes/${id}`);
/** 晚幾秒才做的工作：時間到了。 */
const later = async (w: World) => {
  await w.drain();
  w.env.DB.raw.exec("UPDATE jobs SET run_at = '2000-01-01T00:00:00.000Z' WHERE kind = 'recipes.tell'");
  await w.drain(true);
};
const notes = (w: World, who: string) => w.all("SELECT type, title, link FROM notices WHERE member_id = ? ORDER BY created_at", who);
const BODY = "材料：\n雞蛋 2 顆\n\nhttps://youtu.be/dQw4w9WgXcQ\n做法：\n打勻";
async function sent(w: World, who = "newbie", title = "番茄炒蛋") {
  const { id } = (await post(w, who, "/recipes")).body;
  const r = await put(w, who, `/recipes/${id}`, { title, body: BODY, kind: "rk1", send: true });
  assert.equal(r.status, 200);
  return { id: id as string, undo: r.body.undo.id as string };
}
const kinds = (w: World) => w.env.DB.raw.exec("INSERT INTO recipe_kinds (id, name, pos) VALUES ('rk1', '中式', 1), ('rk2', '點心', 2)");

test("會員投稿：等審核時只有自己和總部看得到；通過才上線、拿到短網址", async () => {
  const w = await worldWithPages();
  kinds(w);
  const { id } = (await post(w, "newbie", "/recipes")).body;
  assert.equal((await post(w, "newbie", "/recipes")).body.id, id, "開了沒寫的直接拿來用");
  assert.equal((await put(w, "newbie", `/recipes/${id}`, { send: true })).body.error.code, "need_title");
  assert.equal((await put(w, "newbie", `/recipes/${id}`, { title: "番茄炒蛋", send: true })).body.error.code, "need_body");
  const r = await put(w, "newbie", `/recipes/${id}`, { title: "番茄炒蛋", body: BODY, kind: "rk1", send: true });
  assert.deepEqual([r.body.state, r.body.undo.label], ["wait", "已送出，等總部審核"]);
  assert.deepEqual([(await list(w, "newbie")).items.map((x) => x.state), (await list(w, "partner")).items, (await page(w, "partner", id)).status], [["wait"], [], 404]);
  await later(w);
  assert.deepEqual(notes(w, "secretary").map((x) => x.type), ["task"]);
  const todos = (await w.as("secretary").get("/todos")).body.groups.find((g: any) => g.kind === "recipe");
  assert.deepEqual([todos.n, todos.items[0].title, todos.items[0].buttons.length], [1, "番茄炒蛋", 2]);
  assert.equal((await post(w, "newbie", `/recipes/${id}/review`, { ok: true })).status, 403);
  assert.equal((await post(w, "secretary", `/recipes/${id}/review`, { ok: true })).status, 200);
  await later(w);
  const p = (await page(w, "guest", id)).body;
  assert.deepEqual([p.path, p.no, p.state, p.videos, p.kind.name, p.edit, p.author?.id], ["/icook/001", 1, "on", 1, "中式", false, "newbie"]);
  assert.deepEqual(p.parts.map((x) => ("video" in x ? x.ref : x.text)), ["材料：\n雞蛋 2 顆", "dQw4w9WgXcQ", "做法：\n打勻"]);
  assert.deepEqual(notes(w, "newbie").map((x) => [x.title, x.link]), [["你的食譜上線了", "/icook/001"]]);
  assert.equal(notes(w, "secretary").length, 0, "處理完，「待審核」那一則就收掉");
  // 短網址：大小寫都認；舊的開頭也能用
  w.env.DB.raw.exec("UPDATE settings SET value_json = json_set(value_json, '$.recipeAliases', json('[\"cook\"]')) WHERE key = 'share'; INSERT OR IGNORE INTO settings (key, value_json, ver, updated_at, by_id) VALUES ('share', '{\"recipeAliases\":[\"cook\"]}', 1, '', ''); UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  w.env.MEMORY!.notes.clear();
  const at = async (path: string) => (await w.as("super").get(`/at?path=${path}`)).body;
  assert.deepEqual([(await at("/icook/001")).id, (await at("/ICOOK/1")).to, (await at("/cook/001")).to, (await at("/icook/009")).kind], [id, "/icook/001", "/icook/001", "none"]);
  const card = await cardOf(w, "/icook/001");
  assert.deepEqual([card.title, card.about], ["番茄炒蛋 | 寰宇行動大學 🎓", "材料： 雞蛋 2 顆 做法： 打勻"]);
});

test("退回要寫原因、改好再送；上線後作者自己改直接生效、別人不能改", async () => {
  const w = await world();
  kinds(w);
  const { id } = await sent(w);
  assert.equal((await post(w, "super", `/recipes/${id}/review`, { ok: false })).body.error.code, "need_why");
  await post(w, "super", `/recipes/${id}/review`, { ok: false, why: "請補上照片" });
  await later(w);
  assert.deepEqual([(await page(w, "newbie", id)).body.why, notes(w, "newbie")[0]!.title], ["請補上照片", "你的食譜要再改一下"]);
  await put(w, "newbie", `/recipes/${id}`, { body: "加了照片", send: true });
  await post(w, "super", `/recipes/${id}/review`, { ok: true });
  assert.equal((await post(w, "super", `/recipes/${id}/review`, { ok: true })).status, 409);
  const set = await put(w, "newbie", `/recipes/${id}`, { title: "番茄炒蛋（改良）" });
  assert.deepEqual([set.body.state, (await page(w, "guest", id)).body.title], ["on", "番茄炒蛋（改良）"]);
  await post(w, "newbie", `/undo/${set.body.undo.id}`);
  assert.equal((await page(w, "guest", id)).body.title, "番茄炒蛋");
  assert.equal((await put(w, "partner", `/recipes/${id}`, { title: "亂改" })).status, 403);
  assert.equal((await put(w, "secretary", `/recipes/${id}/author`, { member: "partner" })).status, 200);
  assert.deepEqual([(await page(w, "guest", id)).body.author?.id, (await put(w, "newbie", `/recipes/${id}`, { title: "還想改" })).status], ["partner", 403]);
});

test("總部寫的直接上線；五秒內復原，就不會有人收到通知", async () => {
  const w = await world();
  kinds(w);
  const a = await sent(w, "secretary", "總部的湯");
  assert.equal((await page(w, "guest", a.id)).body.state, "on");
  await later(w);
  assert.equal(notes(w, "secretary").length, 0);
  const b = await sent(w);
  await post(w, "newbie", `/undo/${b.undo}`);
  await later(w);
  assert.deepEqual([(await page(w, "newbie", b.id)).body.state, notes(w, "super").length], ["draft", 0]);
  // 搜尋：名稱、作法都找
  await sent(w, "super", "檸檬塔");
  assert.deepEqual([(await list(w, "guest", "檸檬 打勻")).items.map((x) => x.title), (await list(w, "guest", "沒有這個")).items.length], [["檸檬塔"], 0]);
  // 刪掉再復原
  const gone = (await w.as("secretary").del(`/recipes/${a.id}`)) as Res;
  assert.equal((await page(w, "guest", a.id)).status, 404);
  await post(w, "secretary", `/undo/${gone.body.undo.id}`);
  assert.equal((await page(w, "guest", a.id)).body.path, "/icook/001");
});

test("分類：總部新增、改名、排序、刪除，刪掉可以復原", async () => {
  const w = await world();
  kinds(w);
  const { id } = await sent(w, "super");
  assert.equal((await post(w, "partner", "/recipe-kinds", { name: "湯品" })).status, 403);
  const add = await post(w, "secretary", "/recipe-kinds", { name: "湯品" });
  assert.deepEqual(add.body.kinds.map((k: any) => k.name), ["中式", "點心", "湯品"]);
  assert.equal((await post(w, "secretary", "/recipe-kinds", { name: "湯品" })).status, 409);
  const set = await put(w, "secretary", "/recipe-kinds", { ids: [add.body.id, "rk1", "rk2"], id: "rk2", name: "甜點" });
  assert.deepEqual(set.body.kinds.map((k: any) => k.name), ["湯品", "中式", "甜點"]);
  const gone = (await w.as("secretary").del("/recipe-kinds/rk1")) as Res;
  assert.equal((await page(w, "guest", id)).body.kind.name, "");
  await post(w, "secretary", `/undo/${gone.body.undo.id}`);
  assert.deepEqual([(await page(w, "guest", id)).body.kind.name, (await list(w, "guest")).kinds.map((k) => k.count)], ["中式", [0, 1, 0]]);
});

test("作法拆成一段一段：獨立一行的影片才變成影片", () => {
  assert.deepEqual(recipeParts("看這裡 https://youtu.be/dQw4w9WgXcQ"), [{ text: "看這裡 https://youtu.be/dQw4w9WgXcQ" }]);
  assert.equal(recipeLead("開頭 https://a.b/c 結尾"), "開頭 結尾");
  // 「材料：」「做法：」這種短標題行自動變成小標題；後面直接接的字放到下一行
  assert.deepEqual(recipeLines("作者：林示範\n\n\n材料（2人份）：\n蛋 2 顆\n做法：1. 打勻\n\n").map((x) => (x.head ? `【${x.text}】` : x.text)), ["作者：林示範", "", "【材料（2人份）】", "蛋 2 顆", "【做法】", "1. 打勻"]);
});
