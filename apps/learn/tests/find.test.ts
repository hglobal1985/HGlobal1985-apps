/** 找課：每一區都有封面、每一區的「全部」都打得開、寰宇明星、相簿的開關、在原地打開每一種、幫我挑一個、搜尋照分區。 */
import { talkPic } from "../src/domains/find/open.ts";
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FindGift, type FindInside, type FindPage, type FindPerson, HEAD_LABEL, HEAD_PAGE, type HeadsSetting, type MenuTile, type PickPage, REGION_NAMES, type SearchMore, type SearchPage, type Tile, iso, movedPath, opens, tileKey } from "../src/shared.ts";
import { bump } from "../src/kernel/versions.ts";
import { type World, world } from "./world.ts";

type Who = Parameters<World["as"]>[0];
const heads = async (w: World, who: Who) => (await w.as(who).get<FindPage>("/find")).body.heads;
const inside = (w: World, who: Who, kind: string, id: string, more = "") => w.as(who).get<FindInside>(`/find/in?kind=${kind}&id=${encodeURIComponent(id)}${more}`);
/** 直接改資料庫以後，讓伺服器重新讀目錄。 */
const change = async (w: World, sql: string) => {
  w.env.DB.raw.exec(sql);
  await bump(w.env.DB, "catalog").run();
  w.env.MEMORY!.versionsAt = 0;
  await w.as("super").get("/find");
  await w.drain();
};
/** 後台「找課的標題列」以前存的樣子（直接寫進資料庫，和正式站一樣）。 */
const saved = async (w: World, v: unknown) => {
  w.env.DB.raw.prepare("INSERT OR REPLACE INTO settings (key, value_json, ver, updated_at) VALUES ('heads', ?, 1, '')").run(JSON.stringify(v));
  await bump(w.env.DB, "settings").run();
  w.env.MEMORY!.versionsAt = 0;
  await w.as("super").get("/find");
  await w.drain();
};
const NAMES = ["寰宇明星", "寰宇課程", "教育中心", "安麗資源", "安麗品牌", "食譜", "檔案下載"];
const seen = (w: World, who: string, play: string, done = true) => w.env.WATCH.raw.exec(`INSERT OR REPLACE INTO watch (member_id, play_id, lesson_id, course_id, pct, done_at, first_at, last_at) VALUES ('${who}', '${play}', '', '', ${done ? 100 : 0}, ${done ? `'${iso()}'` : "NULL"}, '${iso()}', '${iso()}')`);

test("每一區的格子都有名稱和去處，同一區不重複；只有數字的捷徑（首頁）不帶格子", async () => {
  const w = await world();
  for (const who of ["super", "partner", "consumer", "guest"] as const)
    for (const h of await heads(w, who)) {
      assert.ok(h.tiles.every((t) => t.title && t.path), `${who} ${h.key}`);
      assert.equal(new Set(h.tiles.map(tileKey)).size, h.tiles.length, `${who} ${h.key}`);
    }
  const by = new Map((await heads(w, "partner")).map((h) => [h.key, h]));
  assert.ok(by.get("files")!.tiles.length > 0 && by.get("files")!.tiles.every((t) => t.kind === "tag"));
  assert.deepEqual([...by.values()].map((h) => h.title), NAMES, "名稱和順序照杜杜龍 2026-12-27 定的");
});

test("教育中心的格子：不寫「已訂閱」；自己的中心標出來；相簿的橫式照片才拿來輪流放", async () => {
  const w = await world();
  const shot = (id: string, unit: string, wide: boolean, at: string) => `('${id}', 'center', '${unit}', 'cover', 1, 'center/${id}.jpg', ${wide ? "1600, 900" : "900, 1600"}, 100, '{}', '', '${at}')`;
  w.env.DB.raw.exec(`INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at) VALUES ${[shot("a1", "u1", true, "2026-01-01"), shot("a2", "u1", true, "2026-01-02"), shot("a3", "u1", false, "2026-01-03"), shot("b1", "u2", true, "2026-01-01")].join(",")}`);
  await w.as("partner").post("/follow", { kind: "center", id: "u1", on: true });
  w.env.MEMORY!.versionsAt = 0;
  const tiles = (await heads(w, "partner")).find((h) => h.key === "centers")!.tiles;
  assert.ok(tiles.every((t) => t.followed === false), "訂閱了也不寫");
  const one = tiles.find((t) => t.id === "u1")!;
  assert.equal(one.pics?.length, 2, "直的不放");
  assert.equal(tiles.find((t) => t.id === "u2")!.pics, undefined, "只有一張不用輪");
  assert.deepEqual(tiles.filter((t) => t.mine).map((t) => t.id), ["u1"], "示範的這一位在一中心");
  assert.ok((await heads(w, "guest")).find((h) => h.key === "centers")!.tiles.every((t) => !t.mine), "沒登入的沒有自己的中心");
});

test("拿掉的三區：格子、搜尋都沒有；別人存起來的網址帶去它自己的頁", async () => {
  const w = await world();
  for (const who of ["super", "partner", "guest"] as const) assert.ok((await heads(w, who)).every((h) => !["mine", "homework", "albums"].includes(h.key)));
  assert.equal(movedPath("/find", "?head=mine"), "/me/stage");
  assert.equal(movedPath("/find", "head=homework"), "/me/apps");
  assert.equal(movedPath("/find", "?head=albums"), "/album");
  for (const q of ["", "?head=courses", "?q=水", "?head=constructor", "?tab=people"]) assert.equal(movedPath("/find", q), null, q);
});

test("相簿的開關：關著時找課、搜尋都沒有，相簿自己的網址照舊；打開就全部回來", async () => {
  const w = await world();
  const me = w.as("partner");
  w.env.DB.raw.exec("INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at) VALUES ('ph1', 'center', 'u1', 'edm', 1, 'edm/u1/a.jpg', 900, 1200, 100, '{}', '', '2026-05-01T00:00:00.000Z'); INSERT INTO image_texts (image, kind, state, text, fields_json, happened_on, scene, at) VALUES ('edm/u1/a.jpg', 'poster', 'done', '母親節烘焙體驗', '[]', '', '', '')");
  const q = async () => (await me.get<SearchPage>(`/search?q=${encodeURIComponent("母親節烘焙")}&zones=1`)).body;
  const off = await q();
  assert.ok(off.zones!.every((z) => z.key !== "albums") && off.groups.every((g) => g.kind !== "photo"));
  const r = await w.as("super").put<{ value: HeadsSetting }>("/admin/settings/heads", { change: { albums: true } });
  assert.equal(r.status, 200);
  w.env.MEMORY!.versionsAt = 0;
  const on = (await heads(w, "partner")).find((h) => h.key === "albums")!;
  assert.deepEqual([on.title, on.href], [HEAD_LABEL.albums, "/album"]);
  assert.ok((await q()).zones!.some((z) => z.key === "albums"));
  assert.ok(on.tiles.length > 0 && on.tiles.every((t) => t.kind === "album" && t.note.endsWith("張")));
  // LINE頻道也是平常關著（杜杜龍 2026-12-31）：打開才出現，它自己的頁一直都在。
  assert.ok((await heads(w, "partner")).every((h) => h.key !== "cloud"));
  await w.as("super").put("/admin/settings/heads", { change: { albums: false, cloud: true } });
  w.env.MEMORY!.versionsAt = 0;
  assert.ok((await heads(w, "partner")).every((h) => h.key !== "albums"));
  assert.ok((await heads(w, "partner")).some((h) => h.key === "cloud"));
  assert.equal((await inside(w, "partner", "album", on.tiles[0]!.id)).status, 200, "分享出去的 ?in=album:… 照樣打得開");
  assert.ok((await me.get<{ groups: unknown[] }>("/albums")).body.groups.length > 0);
});

test("後台以前存過的名稱、順序：自動換成新的；改版以後再改的才照他改的", async () => {
  const w = await world();
  await saved(w, { list: [{ key: "mine", title: "我的上台" }, { key: "courses", title: "寰宇課程" }, { key: "centers", title: "寰宇教育中心" }, { key: "brands", title: "安麗品牌館" }, { key: "albums", title: "相簿" }, { key: "homework", title: "繳作業" }] });
  assert.deepEqual((await heads(w, "partner")).map((h) => h.title), NAMES);
  await saved(w, { list: [{ key: "recipes", title: "廚房" }, { key: "people", title: "寰宇明星" }] });
  const now = await heads(w, "partner");
  assert.deepEqual(now.slice(0, 3).map((h) => h.title), ["廚房", "寰宇明星", "寰宇課程"]);
  // 那一區的整頁、搜尋結果的標題是同一個名稱。
  await saved(w, { list: [{ key: "people", title: "明星老師" }, { key: "courses", title: "全部課程" }] });
  assert.equal((await w.as("partner").get<PickPage>("/find/pick?kind=head&value=courses")).body.label, "全部課程");
  const z = (await w.as("partner").get<SearchPage>(`/search?q=${encodeURIComponent("示範")}&zones=1`)).body.zones!;
  assert.equal(z.find((x) => x.key === "people")!.title, "明星老師");
});

test("每一區標題右邊的「全部」都打得開；一整區的那一頁，找課有的都在裡面", async () => {
  const w = await world();
  const me = w.as("partner");
  for (const h of await heads(w, "partner")) {
    assert.equal(h.href, HEAD_PAGE[h.key]);
    const by = /by=head&value=(\w+)/.exec(h.href)?.[1];
    if (!by) continue;
    const r = await me.get<PickPage>(`/find/pick?kind=head&value=${by}`);
    assert.deepEqual([r.status, r.body.label, r.body.path], [200, h.title, h.href]);
    const { tiles, tags } = r.body.wall!;
    assert.ok(tiles.length > 0 && tiles.length === r.body.total, h.title);
    assert.ok(tiles.every((t) => t.tags.length > 0 && t.tags.every((k) => tags.includes(k))), `${h.title}：每一格都挑得到`);
    if (by === "centers") assert.ok(tags.every((k) => REGION_NAMES.includes(k)));
    if (by === "centers" || by === "brands") assert.deepEqual(new Set(tiles.map((t) => t.id)), new Set(h.tiles.map((t) => t.id)), h.title);
  }
  for (const bad of ["recipes", "people", "nope", "constructor"]) assert.equal((await me.get(`/find/pick?kind=head&value=${bad}`)).status, 404, bad);
});

test("寰宇明星：只有寰宇的人、不寫會員編號、照獎銜排；在原地打開看得到他是誰和他的教材", async () => {
  const w = await world();
  const list = (await heads(w, "partner")).find((h) => h.key === "people")!;
  assert.ok(list.tiles.length > 0 && list.tiles.every((t) => t.kind === "person"));
  const all = (await w.as("super").get<{ items: FindPerson[] }>("/find/people")).body.items;
  assert.ok(list.tiles.every((t) => !all.find((p) => p.id === t.id)?.outside));
  assert.deepEqual((await heads(w, "super")).find((h) => h.key === "people")!.tiles.map((t) => t.id), all.filter((p) => !p.outside).map((p) => p.id), "順序和人物頁一樣；非寰宇的連超級管理員在這一區也看不到");
  for (const t of list.tiles) {
    const p = all.find((x) => x.id === t.id)!;
    assert.deepEqual([t.title, t.note, t.path, t.who?.rank], [p.name, p.titles.join("、"), p.path, p.rank], "獎銜不寫字，改寫傳統職業");
    const r = (await inside(w, "partner", "person", t.id)).body;
    assert.deepEqual([r.kind, r.title, r.path], ["person", t.title, t.path]);
    assert.ok(!r.say.includes(p.rank || "沒有獎銜"), "打開以後也不寫獎銜");
    assert.deepEqual([r.who?.badge, r.who?.jobs], [p.badge, p.titles]);
    if (p.ask) assert.deepEqual(r.who?.ask, { id: p.id, why: "" });
    assert.ok(r.items.length > 0 && r.items.every((x) => x.kind === "lesson"));
    assert.ok(!r.say.some((x) => /教材|次點閱/.test(x)), `打開以後不寫數量：${r.say.join("・")}`);
    assert.ok(![t.title, t.note, ...r.say].some((x) => /[A-Z]{2}\d{4,}/.test(x)), "會員編號不顯示");
    assert.equal(t.followed, false);
    if (!r.follow) continue;
    assert.equal(r.follow.kind, "channel");
    await w.as("partner").post("/follow", { kind: "channel", id: r.follow.id, on: true });
    assert.equal((await heads(w, "partner")).find((h) => h.key === "people")!.tiles.find((x) => x.id === t.id)!.followed, true, "訂閱了，格子記得（畫面不寫「已訂閱」）");
  }
  assert.equal((await inside(w, "partner", "person", "nope")).status, 404);
});

test("手機裡還開著改版以前的網頁：不給他寰宇明星（舊的畫面不認得會壞掉），重新整理以後就有", async () => {
  const w = await world();
  const ask = async (h: Record<string, string>) => (await w.as("partner").get<FindPage>("/find", h)).body.heads.map((x) => x.key);
  assert.ok(!(await ask({ "x-client-platform": "web" })).includes("people"));
  assert.ok((await ask({ "x-client-platform": "web", "x-client-level": "2" })).includes("people"));
});

test("熱門關鍵字那一排拿掉了：給舊畫面的是空的，後台也沒有這一項", async () => {
  const w = await world();
  assert.deepEqual((await w.as("partner").get<FindPage>("/find")).body.tags, []);
  assert.ok(!("tags" in (await w.as("super").get<{ value: object }>("/admin/settings/search")).body.value));
});

test("原地打開：每一種可以打開的格子都打得開，內容和格子上寫的一樣多", async () => {
  const w = await world();
  await change(w, "UPDATE brands SET logo_key = 'pub/brand/a.png'; UPDATE courses SET cover_key = 'pub/course/a.jpg'");
  const all: MenuTile[] = (await heads(w, "partner")).flatMap((h) => h.tiles).filter((t) => opens(t.kind));
  assert.deepEqual([...new Set(all.map((t) => t.kind))].sort(), ["brand", "center", "course", "person", "series", "tag"]);
  for (const t of all) {
    const r = await inside(w, "partner", t.kind, t.id);
    assert.equal(r.status, 200, `${t.kind} ${t.id}`);
    assert.equal(r.body.title, t.title);
    assert.equal(r.body.path, t.path);
    assert.equal(new Set(r.body.items.map(tileKey)).size, r.body.items.length, t.title);
    assert.ok(r.body.items.every((x) => x.title && x.path));
    if (t.kind === "series") assert.equal(r.body.total, t.courses);
    if (t.kind !== "person" && t.kind !== "course") assert.deepEqual(r.body.say, [], `${t.title}：打開以後不寫幾門課、幾個教材、幾次點閱`);
    if (t.kind === "tag") assert.match(t.note, /^\d+ 個檔案$/);
    if (r.body.total <= 60) assert.deepEqual([r.body.items.length, r.body.next], [r.body.total, null]);
  }
  // 每一區可以自己選：設成直接進整頁的，那一區每一格都帶著記號，別區照舊（杜杜龍 2026-12-31）。
  const list = (await w.as("super").get<{ value: HeadsSetting }>("/admin/settings/heads")).body.value.list;
  await w.as("super").put("/admin/settings/heads", { change: { list: list.map((x) => (x.key === "brands" ? { ...x, whole: true } : x)) } });
  w.env.MEMORY!.versionsAt = 0;
  const after = await heads(w, "partner");
  assert.ok(after.every((h) => h.tiles.every((t) => !!t.whole === (h.key === "brands"))));
  // 課程：打開看得到裡面的教材。
  const course = all.length && (await heads(w, "partner")).flatMap((h) => h.tiles).find((t) => t.kind === "course" && t.lessons)!;
  assert.ok(course && (await inside(w, "partner", "course", course.id)).body.items.every((x) => x.kind === "lesson"));
});

test("原地打開：亂寫的、已經沒有的照規矩回答；打不開的內容寫原因", async () => {
  const w = await world();
  for (const kind of ["series", "brand", "center", "album", "tag", "course"]) assert.equal((await inside(w, "partner", kind, "nope")).status, 404, kind);
  assert.equal((await inside(w, "partner", "x", "1")).status, 400);
  assert.equal((await inside(w, "partner", "series", "")).status, 400);
  // 訪客看得到有哪些課；打不開的有寫原因。
  const items: Tile[] = [];
  for (const t of (await heads(w, "guest")).flatMap((h) => h.tiles).filter((x) => x.kind === "series" || x.kind === "center")) items.push(...(await inside(w, "guest", t.kind, t.id)).body.items);
  assert.ok(items.length > 0);
  assert.ok(items.every((x) => !x.gate || x.gate.open || x.gate.text));
});

test("檔案：每個人看到的清單一樣多；打不開的寫原因", async () => {
  const w = await world();
  for (const who of ["partner", "consumer", "guest"] as const)
    for (const t of (await heads(w, who)).flatMap((h) => h.tiles).filter((x) => x.kind === "tag")) {
      const r = await inside(w, who, "tag", t.id);
      assert.equal(r.body.total, Number(t.note.match(/\d+/)![0]), `${who} ${t.title}`);
      assert.ok(r.body.items.every((x) => !x.gate || x.gate.open || x.gate.text));
    }
});

test("八區每個人都看得到，順序也一樣：沒登入、訪客、消費者、經營者", async () => {
  const w = await world();
  const all = (await heads(w, "partner")).map((h) => h.key);
  assert.ok(all.includes("centers") && all.includes("files"));
  for (const who of ["guest", "outsider", "consumer", "super"] as const) assert.deepEqual((await heads(w, who)).map((h) => h.key), all, who);
});

test("原地打開：太多時一頁一頁給，接得起來、不重複", async () => {
  const w = await world();
  const t = (await heads(w, "partner")).find((h) => h.key === "courses")!.tiles[0]!;
  const id = w.one<{ id: string }>(`SELECT id FROM courses WHERE id = '${t.id}' OR series_id = '${t.id}' LIMIT 1`)!.id;
  const cols = w.all<{ name: string }>("SELECT name FROM pragma_table_info('lessons')").map((r) => r.name);
  const from = w.one<{ id: string }>(`SELECT id FROM lessons WHERE course_id = '${id}' LIMIT 1`)!.id;
  const same = cols.filter((c) => c !== "id" && c !== "no");
  await change(w, Array.from({ length: 70 }, (_, i) => `INSERT INTO lessons (id, ${cols.includes("no") ? "no, " : ""}${same.join(", ")}) SELECT 'zz${i}', ${cols.includes("no") ? `${9000 + i}, ` : ""}${same.join(", ")} FROM lessons WHERE id = '${from}'`).join(";"));
  const a = (await inside(w, "super", "course", id)).body;
  assert.deepEqual([a.items.length, a.next], [60, "60"]);
  const b = (await inside(w, "super", "course", id, `&after=${a.next}`)).body;
  assert.equal(b.next, null);
  assert.equal(new Set([...a.items, ...b.items].map(tileKey)).size, a.total);
});

test("幫我挑一個：不重複、不挑看過的，也說得出在哪一區；全看過就說清楚、再挑看過的", async () => {
  const w = await world();
  const pick = async (who: Who, not: string[] = []) => (await w.as(who).get<FindGift>(`/find/gift?not=${not.join(",")}`)).body;
  const ids: string[] = [];
  for (let g = await pick("partner"); g.tile && !ids.includes(g.tile.id); g = await pick("partner", ids)) {
    ids.push(g.tile.id);
    assert.ok(g.tile.gate!.open && ["courses", "amway", "brands"].includes(g.head!) && g.tile.sub);
  }
  assert.ok(ids.length > 0);
  // 打開一下就關掉的還會再挑到；看完的不會。
  const plays = new Set(w.all<{ play_id: string }>(`SELECT play_id FROM lessons WHERE id IN (${ids.map((x) => `'${x}'`).join(",")})`).map((r) => r.play_id));
  for (const p of plays) seen(w, "partner", p, false);
  assert.ok((await pick("partner")).tile);
  for (const p of plays) seen(w, "partner", p);
  const again = await pick("partner");
  assert.equal(again.why, "seen");
  assert.ok(ids.includes(again.tile!.id), "全部看過了：從看過的裡面再挑一個");
  // 訪客只會挑到他現在真的可以播的。
  const guest = await pick("guest");
  assert.ok(guest.tile ? guest.tile.gate!.open : guest.why === "none");
  await change(w, "UPDATE lessons SET media_id = NULL");
  assert.equal((await pick("partner")).why, "none");
});

test("品牌館：還沒有標誌的品牌、還沒選品牌的課，也放得出來", async () => {
  const w = await world();
  const tiles = async () => (await heads(w, "partner")).find((h) => h.key === "brands")?.tiles ?? [];
  await change(w, "UPDATE brands SET logo_key = NULL");
  const list = await tiles();
  assert.ok(list.length && list.every((t) => t.kind !== "brand"), "數字寫幾個，右邊就看得到");
});

test("搜尋照分區分：每一區的數量和「看全部」一樣；沒帶 zones 的地方照舊", async () => {
  const w = await world();
  const me = w.as("partner");
  const word = (await heads(w, "partner")).find((h) => h.key === "courses")!.tiles[0]!.title.slice(0, 2);
  const q = encodeURIComponent(word);
  const plain = (await me.get<SearchPage>(`/search?q=${q}`)).body;
  const zoned = (await me.get<SearchPage>(`/search?q=${q}&zones=1`)).body;
  assert.equal(plain.zones, undefined);
  assert.ok(plain.groups.every((g) => g.items.length > 0));
  assert.deepEqual(zoned.groups.map((g) => [g.kind, g.total]), plain.groups.map((g) => [g.kind, g.total]));
  assert.ok(zoned.zones!.length > 0);
  const order = (await heads(w, "partner")).map((h) => h.key);
  assert.deepEqual(zoned.zones!.map((z) => z.key), order.filter((k) => zoned.zones!.some((z) => z.key === k)));
  for (const z of zoned.zones!) {
    assert.ok(z.items.length > 0 && z.items.length <= 8 && z.total >= z.items.length);
    const all = (await me.get<SearchMore>(`/search/more?q=${q}&zone=${z.key}`)).body;
    assert.equal(all.total, z.total);
    assert.deepEqual(all.items.slice(0, z.items.length).map(tileKey), z.items.map(tileKey));
    // 那一區裡只看一種：數量和標籤上寫的一樣，加起來就是全部。
    assert.equal(z.kinds.reduce((n, k) => n + k.total, 0), z.total);
    for (const k of z.kinds) {
      const only = (await me.get<SearchMore>(`/search/more?q=${q}&zone=${z.key}&kind=${k.kind}`)).body;
      assert.ok(only.total === k.total && only.items.every((t) => t.kind === k.kind));
    }
  }
  assert.equal((await me.get(`/search/more?q=${q}&zone=courses&kind=xx`)).status, 400);
});

test("寰宇明星演講的縮圖：課程的優先，再來系列的，都沒有才用影片的", () => {
  const art = (cover: string | null) => ({ cover, edm: null, ver: 1, viewY: 0.5, rect: null });
  const of = (course: string | null, series: string | null) => talkPic({ kind: "video", art: art("video"), youtube: null, course: { art: art(course), series: { art: art(series) }, brands: [] } } as never)?.src ?? "";
  assert.match(of("course", "series"), /k=course/);
  assert.match(of(null, "series"), /k=series/);
  assert.doesNotMatch(of(null, null), /k=(course|series)/);
});
