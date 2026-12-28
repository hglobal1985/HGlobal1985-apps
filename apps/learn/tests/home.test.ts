/** 首頁：小樹、三件小事自己判斷、果實、三步上手；找課的標題列、系列頁、品牌頁、依類別挑。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type BrandPage, type CardsDoc, type CardsTiles, type CardsVer, type FindPage, type FindPerson, type HomePage, type SeriesPage, TASKS, type Task, type TaskOptions, type TaskPreview, cleanTasks, iso, pickTasks, reordered, taskDue, taskLine, twDay } from "../src/shared.ts";
import { strip } from "../src/domains/find/series.ts";
import { type World, world } from "./world.ts";

const home = async (w: World, who: Parameters<World["as"]>[0]) => (await w.as(who).get<HomePage>("/home")).body;
const setTasks = (w: World, list: Partial<Task>[], n = 3) => w.as("super").put("/admin/settings/tasks", { change: { on: true, n, goal: 20, list: list.map((t, i) => ({ id: `t${i}`, on: true, pin: true, n: 1, ...t })) } });

test("訪客：沒有小樹和三件小事，也沒有新上架和分類捷徑", async () => {
  const w = await world();
  const h = await home(w, "guest");
  assert.equal(h.tree, null);
  assert.deepEqual([h.tasks, h.resume, h.steps, h.grove], [[], [], [], null]);
  // 「新上架」和最下面的分類捷徑杜杜龍 2026-12-28 拿掉了；空的兩格只留給換版時還開著的舊畫面。
  assert.deepEqual([(h as unknown as { fresh: [] }).fresh, (h as unknown as { heads: [] }).heads], [[], []]);
});

test("小樹：澆水一天一次，連續天數和累計天數", async () => {
  const w = await world();
  const today = twDay();
  w.env.WATCH.raw.exec(`INSERT INTO watch_days (day, member_id, unit_id, seconds, lessons) VALUES ('${twDay(Date.now() - 86_400_000)}', 'partner', 'u1', 600, 1), ('2026-01-05', 'partner', 'u1', 60, 1)`);
  assert.deepEqual([(await home(w, "partner")).tree!.streak, (await home(w, "partner")).tree!.watered], [1, false]);
  const r = await w.as("partner").post<{ tree: { streak: number; days: number; week: boolean[] } }>("/home/water", {});
  assert.deepEqual([r.body.tree.streak, r.body.tree.days], [2, 3]);
  await w.as("partner").post("/home/water", {});
  assert.deepEqual(w.all("SELECT day, n FROM day_done WHERE member_id = 'partner'"), [{ day: today, n: 1 }]);
  assert.deepEqual((await home(w, "partner")).tree!.week.slice(-2), [true, true]);
});

test("三件小事：系統自己判斷做完沒；全部做完結一顆果實，只算一次", async () => {
  const w = await world();
  await setTasks(w, [{ do: "comment" }, { do: "share" }, { do: "reels", n: 2 }]);
  let h = await home(w, "partner");
  assert.deepEqual(h.tasks.map((t) => [t.do, t.now, t.n, t.done]), [["comment", 0, 1, false], ["share", 0, 1, false], ["reels", 0, 2, false]]);
  w.env.DB.raw.exec(`INSERT INTO comments (id, kind, target_id, member_id, body, created_at) VALUES ('cm1', 'lesson', 'x', 'partner', '好', '${iso()}')`);
  await w.as("partner").post("/did", { what: "copy_link" });
  await w.drain();
  w.env.EVENTS.raw.exec(`INSERT INTO reel_me (member_id, reel, n, views, sec, opened, at) VALUES ('partner', 'a', 1, 1, 9, 0, '${iso()}'), ('partner', 'b', 1, 1, 9, 0, '${iso()}'), ('partner', 'c', 1, 0, 1, 0, '${iso()}')`);
  h = await home(w, "partner");
  assert.deepEqual(h.tasks.map((t) => t.done), [true, true, true]);
  assert.equal(h.tree!.fruits, 1);
  await w.drain();
  assert.equal((await home(w, "partner")).tree!.fruits, 1);
  await w.drain();
  assert.equal(w.one<{ n: number }>("SELECT n FROM day_done WHERE what = 'fruit'")!.n, 1);
});

test("任務給誰看：獎銜、中心、身分；看完的課不再出現；預覽七天", async () => {
  const w = await world();
  const who = { kinds: [], min: "", max: "", units: [], roles: [] };
  await setTasks(w, [{ do: "link", target: "https://example.com/a", text: "看公告", who: { ...who, units: ["u2"] } }, { do: "schedule", who: { ...who, kinds: ["partner"] } }, { do: "course", target: "c-good" }]);
  assert.deepEqual((await home(w, "partner")).tasks.map((t) => t.do), ["schedule", "course"]);
  assert.deepEqual((await home(w, "newbie")).tasks.map((t) => t.do), ["link", "schedule", "course"]);
  assert.equal((await home(w, "consumer")).tasks.some((t) => t.do === "schedule"), false);
  const p = await w.as("super").post<TaskPreview>("/admin/tasks/preview", { person: { kind: "partner", rankLevel: 0, unit: "u2", roles: [] } });
  assert.equal(p.body.days.length, 7);
  assert.equal(p.body.days[0]!.items[0]!.line, "看公告");
  assert.equal((await w.as("partner").post("/admin/tasks/preview", {})).status, 403);
});

test("任務的選項和指定對象：獎銜、中心、名字；活動只列還沒過的、近的在前面；總部才能用", async () => {
  const w = await world();
  const boss = w.as("super");
  type Hit = { items: { id: string; title: string; sub: string }[] };
  const ask = async (kind: string, q = "") => (await boss.get<Hit>(`/admin/tasks/targets?kind=${kind}&q=${encodeURIComponent(q)}`)).body.items;
  const day = (n: number) => twDay(Date.now() + n * 86_400_000);
  w.env.DB.raw.exec(`UPDATE courses SET starts_on = '${day(9)}', ends_on = '${day(10)}' WHERE id = 'c-class'; UPDATE courses SET starts_on = '${day(2)}', ends_on = NULL WHERE id = 'c-free'; UPDATE courses SET starts_on = '${day(-3)}', ends_on = '${day(-1)}' WHERE id = 'c-invite'`);
  w.env.MEMORY!.versionsAt = 0;
  await setTasks(w, [{ do: "course", target: "c-good" }, { do: "series", target: "s-night" }, { do: "enroll", target: "c-class" }, { do: "link", target: "https://example.com/a", text: "看公告" }]);
  const o = (await boss.get<TaskOptions>("/admin/tasks/options")).body;
  assert.ok(o.ranks.length > 3 && o.ranks.every((r) => r.level > 0 && r.name));
  assert.deepEqual([...new Set(o.units.map((u) => u.id))].sort(), o.units.map((u) => u.id).sort());
  assert.ok(o.units.some((u) => u.id === "u1") && !o.units.some((u) => u.id.startsWith("sys")), "系統不是中心，不可以選");
  assert.deepEqual(Object.keys(o.names).sort(), ["c-class", "c-good", "s-night"]);
  assert.ok(Object.values(o.names).every(Boolean));

  const events = await ask("event");
  assert.deepEqual(events.filter((x) => ["c-class", "c-free", "c-invite"].includes(x.id)).map((x) => [x.id, x.sub]), [["c-free", day(2).replaceAll("-", "/")], ["c-class", day(9).replaceAll("-", "/")]]);
  assert.deepEqual((await ask("event", "說明會")).map((x) => x.id), ["c-free"]);
  assert.deepEqual((await ask("series", "成功")).map((x) => x.id), ["s-night"]);
  assert.ok((await ask("course", "幹部培訓")).some((x) => x.id === "c-invite"));
  const lessons = await ask("lesson", "行前說明");
  assert.deepEqual(lessons.map((x) => x.title), ["行前說明"]);
  assert.ok((await ask("course")).every((x) => !["c-old", "c-draft", "c-link"].includes(x.id)), "下架的、沒上架的、只有連結才看得到的不可以選");
  for (const path of ["/admin/tasks/options", "/admin/tasks/targets?kind=event"]) assert.equal((await w.as("partner").get(path)).status, 403, path);
});

test("接著看：沒看完的最近幾支，打不開的不放", async () => {
  const w = await world();
  const l = w.one<{ id: string; play_id: string }>("SELECT id, play_id FROM lessons WHERE course_id = 'c-good' AND media_id IS NOT NULL LIMIT 1")!;
  w.env.WATCH.raw.exec(`INSERT INTO watch (member_id, play_id, lesson_id, course_id, cells, pct, pos_sec, seconds, done_at, first_at, last_at) VALUES
    ('partner', '${l.play_id}', '${l.id}', 'c-good', '', 40, 125, 100, NULL, '2026-12-20T01:00:00.000Z', '2026-12-24T02:00:00.000Z'), ('partner', '沒有了', 'x', 'x', '', 40, 5, 100, NULL, '2026-12-20T01:00:00.000Z', '2026-12-24T03:00:00.000Z')`);
  const h = await home(w, "partner");
  assert.deepEqual(h.resume.map((r) => [r.tile.id, r.pos, r.pct]), [[l.id, 125, 40]]);
  assert.equal(h.tasks.find((t) => t.do === "continue")?.href, h.resume[0]!.tile.path);
});

test("三件小事的挑法：固定的一定在，其他每天輪流；星期、日期區間、活動前幾天", () => {
  const list = cleanTasks(TASKS).list;
  const a = pickTasks(list, 3, "2026-12-25").map((t) => t.id);
  const b = pickTasks(list, 3, "2026-12-26").map((t) => t.id);
  assert.equal(a[0], "t-go");
  assert.equal(a.length, 3);
  assert.notDeepEqual(a, b);
  const when = { on: "week" as const, days: [5], from: "", to: "", before: 3 };
  assert.deepEqual([taskDue(when, "2026-12-25"), taskDue(when, "2026-12-26")], [true, false]);
  assert.equal(taskDue({ ...when, on: "range", from: "2026-12-01", to: "2026-12-24" }, "2026-12-25"), false);
  assert.equal(taskDue({ ...when, on: "event" }, "2026-12-25", ["2026-12-27"]), true);
  assert.equal(taskDue({ ...when, on: "event" }, "2026-12-25", ["2026-12-30"]), false);
  assert.equal(taskLine({ do: "reels", n: 5, text: "" }), "看 5 支短影音");
  assert.equal(cleanTasks({ list: [{ id: "a", do: "link", target: "javascript:alert(1)" }] }).list[0]!.target, "");
});

test("找課：標題列照設定的順序和名稱；系列兩張以上才是系列卡；每一種身分看到的一樣", async () => {
  const w = await world();
  const f = (await w.as("partner").get<FindPage>("/find")).body;
  assert.deepEqual(f.heads.slice(0, 2).map((x) => x.key), ["courses", "centers"]);
  const tiles = f.heads[0]!.tiles;
  assert.ok(tiles.some((t) => t.kind === "series" && t.courses! > 1) || tiles.every((t) => t.kind === "course"));
  assert.ok(tiles.every((t) => t.title && t.path.startsWith("/")));
  await w.as("super").put("/admin/settings/heads", { change: { list: [{ key: "recipes", title: "廚房" }, { key: "courses", title: "" }, { key: "people", title: "寰宇明星" }] } });
  const g = (await w.as("super").get<FindPage>("/find")).body;
  assert.deepEqual(g.heads.slice(0, 2).map((x) => x.title), ["廚房", "寰宇課程"]);
  assert.equal((await w.as("consumer").get<FindPage>("/find")).body.heads.some((x) => x.key === "centers"), true);
});

test("課程卡的標記和順序：排過的在前面、新的接在後面；倒數一定要有天數；存了馬上生效、可以復原", async () => {
  const w = await world();
  const me = w.as("super");
  const ids = async () => (await me.get<FindPage>("/find")).body.heads.find((x) => x.key === "courses")!.tiles.map((x) => x.id);
  const had = await ids();
  assert.ok(had.length > 1);
  const last = had.at(-1)!;
  const page = (await me.get<{ value: CardsDoc; ver: CardsVer }>("/admin/cards")).body;
  assert.equal((await me.put("/admin/cards", { change: { ribbons: { soon: { on: true, text: "快開始了" } } } })).status, 400);
  const r = await me.put<{ value: CardsDoc; undo: { id: string } }>("/admin/cards", { change: { tiles: { list: reordered(page.value.tiles.list, [last]) }, ribbons: { now: { on: true, text: "進行中" } } }, ver: page.ver });
  assert.equal(r.status, 200);
  assert.deepEqual(await ids(), [last, ...had.slice(0, -1)]);
  assert.equal(r.body.value.ribbons.done.text, "已聽完", "沒改到的標記不動");
  const t = (await me.get<CardsTiles>("/admin/cards/tiles")).body;
  assert.equal(t.courses[0]!.id, last);
  assert.ok(t.brands.length > 0 && t.names.courses);
  assert.equal((await me.put("/admin/cards", { change: { tiles: { list: [] } }, ver: page.ver })).status, 409);
  await me.post(`/undo/${r.body.undo.id}`);
  assert.deepEqual(await ids(), had);
  assert.equal((await w.as("secretary").get("/admin/cards")).status, 403);
  assert.deepEqual(reordered(["a", "x", "b"], ["b", "a"]), ["b", "a", "x"], "暫時看不到的留著");
});

test("系列頁、品牌頁、依類別挑", async () => {
  const w = await world();
  const s = await w.as("partner").get<SeriesPage>("/series/s-night");
  assert.equal(s.status, 200);
  assert.ok(s.body.courses.length > 0 && s.body.courses.every((x) => x.row));
  assert.equal((await w.as("partner").get("/series/沒有這個")).status, 404);
  // 系列還在、只是沒有開放給他：不可以說「已經移除」；沒登入的請他登入（2026-12-27 上線那天，分享出去的系列網址）
  const every = w.env.DB.raw.prepare("SELECT id FROM series").all() as { id: string }[];
  const shut = await Promise.all(every.map(async (x) => (await w.as("guest").get<{ error?: { code: string; message: string } }>(`/series/${x.id}`)).body.error));
  assert.ok(shut.every((x) => !x || !x.message.includes("移除")));
  assert.equal(shut[every.findIndex((x) => x.id === "s-night")], undefined, "有上架的課，訪客也看得到系列頁");
  const b = await w.as("partner").get<BrandPage>("/brands/b-food");
  assert.equal(b.status, 200);
  assert.ok(b.body.kinds.length > 0);
  const picks = (await w.as("partner").get<{ groups: { kind: string; items: { value: string; n: number }[] }[] }>("/find/picks")).body.groups;
  const cat = picks.find((x) => x.kind === "cat")?.items[0];
  if (cat) assert.equal((await w.as("partner").get<{ total: number }>(`/find/pick?kind=cat&value=${encodeURIComponent(cat.value)}`)).body.total, cat.n);
  assert.equal((await w.as("partner").get("/find/pick?kind=xx&value=1")).status, 400);
  assert.equal(strip("海外旅遊特攻營第3屆", "海外旅遊特攻營"), "第3屆");
  assert.equal(strip("特攻營", "特攻營"), "特攻營");
});

test("人物：看得到的課裡上過台的寰宇的人；非寰宇的只有超級管理員看得到", async () => {
  const w = await world();
  const ask = async (who: "partner" | "super" | "guest") => (await w.as(who).get<{ items: FindPerson[] }>("/find/people")).body.items;
  const mine = await ask("partner");
  assert.ok(mine.some((p) => p.name === "林示範" && p.rank && p.center));
  assert.ok(!mine.some((p) => p.outside));
  assert.ok((await ask("super")).length >= mine.length);
  assert.ok((await ask("guest")).every((p) => !p.near && !p.followed));
});

test("首頁「快要開始的活動」：平常不出現，後台打開才有；先開給自己時別人看不到", async () => {
  const w = await world();
  const day = twDay(Date.now() + 5 * 86_400_000);
  w.env.DB.raw.exec(`UPDATE courses SET starts_on = '${day}' WHERE status = 'published' AND head = 'courses'`);
  assert.deepEqual((await home(w, "partner")).soon, []);
  const put = async (homeSoon: string) => {
    await w.as("super").put("/admin/switches", { change: { flags: { homeSoon } } });
    // 別人那邊隔幾秒才會看有沒有新的設定，這裡不等。
    w.env.MEMORY!.versionsAt = 0;
  };
  await put("me");
  assert.ok((await home(w, "super")).soon.length > 0);
  assert.deepEqual((await home(w, "partner")).soon, []);
  await put("all");
  assert.ok((await home(w, "partner")).soon.length > 0);
});
