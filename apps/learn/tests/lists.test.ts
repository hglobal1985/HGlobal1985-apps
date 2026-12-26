/** 我的最愛：建立、加入、分享網址、點閱、複製、份數、封面、舊網址。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type ListMarks, type ListPage, type ListStats, type MyLists, LIST_COLORS, cleanListCover, clickSource, listSlug } from "../src/shared.ts";
import { Job } from "../src/kernel/jobs.ts";
import { publicLists } from "../src/domains/lists/public.ts";
import { cardOf, worldWithPages } from "./cards.ts";
import { type World, world } from "./world.ts";

type Res = { status: number; body: any };
const post = (w: World, who: string, path: string, body: unknown = {}) => w.as(who).post(path, body) as Promise<Res>;
const put = (w: World, who: string, path: string, body: unknown = {}) => w.as(who).put(path, body) as Promise<Res>;
const mine = async (w: World, who = "partner") => (await w.as(who).get<MyLists>("/lists")).body;
const page = async (w: World, who: string, id: string) => (await w.as(who).get<ListPage>(`/lists/${id}`)).body;
const make = async (w: World, title: string, item?: unknown, who = "partner"): Promise<string> => (await post(w, who, "/lists", { title, item })).body.list.id;

test("建立一份、放各種內容、備註、排順序；新加的在最上面；都可以復原", async () => {
  const w = await world();
  const a = await post(w, "partner", "/lists", { title: "  給新朋友  ", item: { kind: "course", id: "c-good" } });
  assert.deepEqual([a.status, a.body.list.title, a.body.list.count, a.body.undo.label], [200, "給新朋友", 1, "已新增清單"]);
  const id = a.body.list.id;
  assert.match(a.body.list.path, /^\/TW\d+\/[a-z0-9]{6}$/);
  for (const [kind, ref] of [["series", "s-good"], ["center", "u1"], ["brand", "b-food"], ["lesson", "l-class1"], ["person", "p1"]] as const) assert.equal((await put(w, "partner", `/lists/${id}/items`, { kind, id: ref })).status, 200, kind);
  assert.equal((await put(w, "partner", `/lists/${id}/items`, { kind: "course", id: "c-draft" })).status, 404, "還沒上架的不能放");
  assert.equal((await put(w, "partner", `/lists/${id}/items`, { kind: "course", id: "c-good" })).body.undo, null, "已經在裡面，再按一次沒關係");
  const p = await page(w, "partner", id);
  assert.deepEqual(p.items.map((x) => x.kind), ["person", "lesson", "brand", "center", "series", "course"]);
  assert.ok(p.items.every((x) => x.tile?.title && x.tile.path.startsWith("/")), JSON.stringify(p.items.filter((x) => !x.tile)));
  assert.deepEqual([p.mine, p.showCard, p.by?.id, p.set?.mode], [true, true, "partner", "text"]);
  const marks = (await w.as("partner").get<ListMarks>("/lists/marks")).body;
  assert.deepEqual([marks.lists[0]!.count, marks.marks["center:u1"]], [6, [id]]);
  // 備註、順序
  await put(w, "partner", `/lists/${id}/items/${p.items[0]!.id}`, { note: "先看這個" });
  await put(w, "partner", `/lists/${id}/items/order`, { ids: [...p.items].reverse().map((x) => x.id) });
  const q = await page(w, "partner", id);
  assert.deepEqual([q.items[0]!.kind, q.items.at(-1)!.note], ["course", "先看這個"]);
  // 拿掉再復原
  const off = await put(w, "partner", `/lists/${id}/items`, { kind: "person", id: "p1", put: false });
  assert.equal((await page(w, "partner", id)).items.length, 5);
  await post(w, "partner", `/undo/${off.body.undo.id}`);
  assert.equal((await page(w, "partner", id)).items.at(-1)!.note, "先看這個");
  // 整份刪掉再復原
  const gone = (await w.as("partner").del(`/lists/${id}`)) as Res;
  assert.equal((await mine(w)).items.length, 0);
  await post(w, "partner", `/undo/${gone.body.undo.id}`);
  assert.equal((await page(w, "partner", id)).items.length, 6);
  // 下架的留著、標已下架
  w.env.DB.raw.exec("UPDATE courses SET status = 'archived' WHERE id = 'c-good'; UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  assert.equal((await page(w, "super", id)).items.find((x) => x.kind === "course")!.tile, null);
});

test("份數：基本幾份，拿到指定的徽章多幾份；用完會說怎麼多拿", async () => {
  const w = await world();
  w.env.DB.raw.exec("INSERT INTO badges (id, title, about, kind, goal, created_at) VALUES ('b1', '會訂閱', '訂閱一個中心', 'centers', 1, '')");
  await put(w, "super", "/admin/settings/list-limits", { change: { base: 1, more: [{ badge: "b1", add: 2 }, { badge: "nothing", add: 9 }] } });
  await make(w, "第一份");
  const no = await post(w, "partner", "/lists", { title: "第二份" });
  assert.deepEqual([no.status, no.body.error.code], [409, "list_full"]);
  assert.match(no.body.error.message, /完成指定的學習成就/);
  assert.deepEqual((await mine(w)).quota, { base: 1, used: 1, max: 1, more: [{ badge: "b1", title: "會訂閱", about: "訂閱一個中心", add: 2, done: false }] });
  w.env.DB.raw.exec("INSERT INTO member_badges (member_id, badge_id, at) VALUES ('partner', 'b1', '')");
  assert.equal((await post(w, "partner", "/lists", { title: "第二份" })).status, 200);
  assert.equal((await mine(w)).quota.max, 3);
});

test("分享網址：訪客看得到、點閱算人數、主人不算；改網址名稱；沒有會員編號先請他填", async () => {
  const w = await worldWithPages();
  const id = await make(w, "好課推薦", { kind: "course", id: "c-good" });
  const { path } = (await post(w, "partner", `/lists/${id}/share`)).body;
  const at = (await w.as("guest").get(`/at?path=${encodeURIComponent(path)}`)).body;
  assert.deepEqual([at.kind, at.id, at.first, at.title], ["list", id, [`/lists/${id}`], "好課推薦"]);
  const p = await page(w, "guest", id);
  assert.deepEqual([p.mine, p.set, p.items.length, p.by?.id], [false, null, 1, "partner"]);
  for (const who of ["newbie", "newbie", "guest", "partner"]) await post(w, who, `/lists/${id}/hit`, { ref: "https://l.facebook.com/" });
  await post(w, "newbie", `/lists/${id}/hit`, { item: p.items[0]!.id });
  const s = (await w.as("partner").get<ListStats>(`/lists/${id}/stats`)).body;
  assert.deepEqual([s.clicks, s.people, s.shares, s.sources, s.top.map((x) => x.n), s.days.at(-1)!.n], [3, 2, 1, [{ label: "Facebook", n: 3 }], [1], 3]);
  assert.equal((await w.as("newbie").get(`/lists/${id}/stats`)).status, 404);
  assert.equal((await put(w, "partner", `/lists/${id}`, { slug: "ab" })).status, 400);
  const named = await put(w, "partner", `/lists/${id}`, { slug: "My-List", sub: "看完會懂", showCard: false });
  assert.match(named.body.list.path, /\/my-list$/);
  assert.equal((await page(w, "guest", id)).by, null, "主人關掉了名片");
  const card = await cardOf(w, named.body.list.path);
  assert.deepEqual([card.title, card.about], ["好課推薦 | 寰宇行動大學 🎓", "看完會懂"]);
  await w.card("partner", { code: null });
  assert.equal((await post(w, "partner", `/lists/${id}/share`)).body.error.code, "need_code");
});

test("舊網址：只有數字的會員編號、舊的臨時編號都打得開，並換成新網址", async () => {
  const w = await world();
  const id = await make(w, "給新人", { kind: "course", id: "c-good" });
  const now = (await mine(w)).items[0]!;
  w.env.DB.raw.exec(`INSERT INTO list_links (path, list_id) VALUES ('tw0988520/7ghpsv', '${id}')`);
  const at = async (path: string) => (await w.as("guest").get(`/at?path=${encodeURIComponent(path)}`)).body;
  assert.deepEqual([(await at("/tw0988520/7GHPSV")).id, (await at("/tw0988520/7ghpsv")).to], [id, now.path]);
  const digits = now.path!.slice(3);
  assert.deepEqual([(await at(`/${digits}`)).id, (await at(`/${digits}`)).to], [id, now.path]);
  assert.equal((await at("/TW9999999/nothing")).kind, "none");
  // 自己改了網址名稱：傳出去的舊網址還是到得了
  const next = (await put(w, "partner", `/lists/${id}`, { slug: "for-new" })).body.list.path;
  assert.deepEqual([(await at(now.path!)).id, (await at(now.path!)).to], [id, next]);
});

test("複製別人的清單；封面：底色、底圖、內容的圖；短影音拿得到三樣以上的清單", async () => {
  const w = await world();
  w.env.DB.raw.exec("UPDATE courses SET edm_key = 'edm/c-class/a.webp' WHERE id = 'c-class'; UPDATE versions SET n = n + 1");
  const id = await make(w, "好課推薦", { kind: "course", id: "c-good" });
  await put(w, "partner", `/lists/${id}/items`, { kind: "course", id: "c-class" });
  await put(w, "partner", `/lists/${id}/items`, { kind: "series", id: "s-good" });
  const item = (await page(w, "partner", id)).items.find((x) => x.ref === "c-class")!;
  const set = await put(w, "partner", `/lists/${id}`, { cover: { mode: "item", item: item.id, color: "ocean" } });
  assert.deepEqual([set.body.list.cover.text, set.body.list.cover.pic], ["", item.tile!.pic]);
  const copy = await post(w, "newbie", `/lists/${id}/copy`);
  assert.deepEqual([copy.body.list.title, copy.body.list.count, copy.body.list.cover], ["好課推薦", 3, set.body.list.cover]);
  assert.equal((await w.as("partner").get<ListStats>(`/lists/${id}/stats`)).body.copies, 1);
  const list = await publicLists(new Job(w.env, w.exec, { roster: w.roster, id: w.id }, "test", 1, 1));
  assert.deepEqual(list.map((x) => [x.title, x.owner, x.path.startsWith("/TW")]).sort(), [["好課推薦", "newbie", true], ["好課推薦", "partner", true]]);
  assert.equal(cleanListCover({ color: "紅色", mode: "x" }).color, LIST_COLORS[0]);
  assert.deepEqual([listSlug("LINE"), listSlug("a-b"), clickSource("", "Mozilla Line/14.1"), clickSource("", ""), clickSource("https://example.com", "")], [null, "a-b", "LINE", "直接打開", "其他"]);
});

test("用過功能會拿到徽章：過一下才算、一天合成一則通知", async () => {
  const w = await world();
  w.env.DB.raw.exec("INSERT INTO badges (id, title, about, kind, goal, target, created_at) VALUES ('f1', '第一份清單', '', 'feature', 1, 'list_create', ''), ('f2', '收藏家', '', 'feature', 1, 'list_add', ''), ('f3', '三份清單', '', 'lists', 3, '', '')");
  await make(w, "第一份", { kind: "course", id: "c-good" });
  await w.drain();
  w.env.DB.raw.exec("UPDATE jobs SET run_at = '2000-01-01T00:00:00.000Z' WHERE kind = 'achieve.check'");
  await w.drain(true);
  assert.deepEqual(w.all("SELECT badge_id AS id FROM member_badges WHERE member_id = 'partner' ORDER BY 1").map((r: any) => r.id), ["f1", "f2"]);
  assert.deepEqual(w.all("SELECT n, body FROM notices WHERE type = 'badge'").map((r: any) => ({ ...r })), [{ n: 2, body: "第一份清單、收藏家" }]);
});
