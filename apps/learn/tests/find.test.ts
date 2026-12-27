/** 找課：每一區都有封面、在原地打開每一種、幫我挑一個、搜尋照十區分。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type FindGift, type FindInside, type FindPage, type MenuTile, type SearchMore, type SearchPage, type Tile, iso, opens, tileKey } from "../src/shared.ts";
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
const seen = (w: World, who: string, play: string, done = true) => w.env.WATCH.raw.exec(`INSERT OR REPLACE INTO watch (member_id, play_id, lesson_id, course_id, pct, done_at, first_at, last_at) VALUES ('${who}', '${play}', '', '', ${done ? 100 : 0}, ${done ? `'${iso()}'` : "NULL"}, '${iso()}', '${iso()}')`);

test("每一區的格子都有名稱和去處，同一區不重複；只有數字的捷徑（首頁）不帶格子", async () => {
  const w = await world();
  for (const who of ["super", "partner", "consumer", "guest"] as const)
    for (const h of await heads(w, who)) {
      assert.ok(h.tiles.every((t) => t.title && t.path), `${who} ${h.key}`);
      assert.equal(new Set(h.tiles.map(tileKey)).size, h.tiles.length, `${who} ${h.key}`);
    }
  const by = new Map((await heads(w, "partner")).map((h) => [h.key, h]));
  assert.ok(by.get("albums")!.tiles.every((t) => t.kind === "album" && t.note.endsWith("張")));
  assert.ok(by.get("files")!.tiles.length > 0 && by.get("files")!.tiles.every((t) => t.kind === "tag"));
  assert.deepEqual([by.get("homework")!.tiles.map((t) => t.kind), by.get("homework")!.href], [["link"], null]);
  assert.equal(by.get("mine")!.tiles.length, Math.min(60, by.get("mine")!.count!));
  const home = (await w.as("partner").get<{ heads: { key: string; href: string }[] }>("/home")).body.heads;
  assert.ok(home.find((h) => h.key === "homework")!.href.startsWith("https://"));
});

test("原地打開：每一種可以打開的格子都打得開，內容和格子上寫的一樣多", async () => {
  const w = await world();
  await change(w, "UPDATE brands SET logo_key = 'pub/brand/a.png'; UPDATE courses SET cover_key = 'pub/course/a.jpg'");
  const all: MenuTile[] = (await heads(w, "partner")).flatMap((h) => h.tiles).filter((t) => opens(t.kind));
  assert.deepEqual([...new Set(all.map((t) => t.kind))].sort(), ["album", "brand", "center", "series", "tag"]);
  for (const t of all) {
    const r = await inside(w, "partner", t.kind, t.id);
    assert.equal(r.status, 200, `${t.kind} ${t.id}`);
    assert.equal(r.body.title, t.title);
    assert.equal(r.body.path, t.path);
    assert.equal(new Set(r.body.items.map(tileKey)).size, r.body.items.length, t.title);
    assert.ok(r.body.items.every((x) => x.title && x.path));
    if (t.kind === "series") assert.equal(r.body.total, t.courses);
    if (t.kind === "tag") assert.match(t.note, /^\d+ 個檔案$/);
    if (t.kind === "brand") assert.ok(t.note.endsWith("門課") || r.body.say.includes(t.note), `${t.title}：外面寫 ${t.note}，裡面寫 ${r.body.say.join("・")}`);
    if (r.body.total <= 60) assert.deepEqual([r.body.items.length, r.body.next], [r.body.total, null]);
  }
  // 課程：按住先看一眼用的，一樣拿得到裡面的教材。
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

test("檔案：這個人看不到的要說出來，不可以寫「0 個檔案」", async () => {
  const w = await world();
  for (const who of ["partner", "consumer", "guest"] as const)
    for (const t of (await heads(w, who)).flatMap((h) => h.tiles).filter((x) => x.kind === "tag")) {
      const r = await inside(w, who, "tag", t.id);
      if (r.status === 404) {
        const { code, message } = (r.body as unknown as { error: { code: string; message: string } }).error;
        assert.deepEqual([code, message], ["closed", who === "guest" ? "登入以後才看得到這些檔案" : "這些檔案你現在的身分看不到"]);
        continue;
      }
      const out = Number(t.note.match(/\d+/)![0]);
      assert.ok(r.body.total > 0);
      assert.equal(r.body.say.some((x) => x.includes("看不到")), r.body.total < out, `${who} ${t.title}`);
    }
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

test("搜尋照十區分：每一區的數量和「看全部」一樣；沒帶 zones 的地方照舊", async () => {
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
  }
});
