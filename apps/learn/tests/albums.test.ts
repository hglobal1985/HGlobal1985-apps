/** 相簿：分類、資料夾、照片都有網址；身分看不到的不列；搜尋、照片資訊、課程區塊的照片和短片。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AlbumHome, type AlbumPage, type AlbumSearch, type ShotInfo, albumSlug, cleanAlbumGroups } from "../src/shared.ts";
import { cardOf, worldWithPages } from "./cards.ts";
import { type World, world } from "./world.ts";

const enc = encodeURIComponent;
const home = async (w: World, who = "guest") => (await w.as(who).get<AlbumHome>("/albums")).body;
const at = (w: World, path: string, who = "guest") => w.as(who).get<AlbumPage>(`/albums/at?path=${enc(path)}`);
const refresh = (w: World) => {
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
};
/** 示範中心一的海報、封面、課表各放一點。 */
function fill(w: World) {
  w.env.DB.raw.exec(`
    INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at) VALUES
      ('ph1', 'center', 'u1', 'edm', 1, 'edm/u1/a.jpg', 900, 1200, 204800, '{"name":"春季.jpg","taken":"2026/05/01 10:00","make":"Apple","model":"iPhone 17","lat":25.03,"lng":121.5}', 'president', '2026-05-01T00:00:00.000Z'),
      ('ph2', 'center', 'u1', 'edm', 2, 'edm/u1/b.jpg', 900, 1200, 100, '{}', '', '2026-06-01T00:00:00.000Z'),
      ('ph3', 'center', 'u2', 'cover', 1, 'center/u2/c.jpg', 1600, 900, 100, '{}', '', '2026-04-01T00:00:00.000Z');
    INSERT INTO image_texts (image, kind, state, text, fields_json, happened_on, scene, at) VALUES ('edm/u1/a.jpg', 'poster', 'done', '母親節 烘焙體驗', '[["日期","5/12"]]', '2026-05-12', '', '');
    INSERT INTO center_schedules (unit_id, ym, pic_key, ver, by_id, at) VALUES ('u1', '2026-12', 'schedule/u1/a.jpg', 1, '', '2026-11-25T00:00:00.000Z');
    UPDATE courses SET edm_key = 'edm/c-good/a.jpg' WHERE id = 'c-good';
    UPDATE courses SET edm_key = 'edm/c-draft/a.jpg' WHERE id = 'c-draft';
    UPDATE courses SET edm_key = 'edm/c-link/a.jpg' WHERE id = 'c-link';`);
  refresh(w);
}

test("首頁：每一類幾本、最新上架；沒上架的、只給網址的課不出現", async () => {
  const w = await world();
  fill(w);
  const h = await home(w, "partner");
  assert.deepEqual(h.groups.map((g) => [g.key, g.folders, g.photos]), [["edm", 1, 2], ["schedule", 1, 1], ["cover", 1, 1], ["course", 1, 1]]);
  assert.deepEqual(h.latest.map((x) => x.id), ["c-c-good-edm", "m-u1-2026-12", "ph2", "ph1", "ph3"]);
  for (const who of ["partner", "super"]) assert.equal((await home(w, who)).latest.some((x) => /^c-c-(draft|link)/.test(x.id)), false, who);
  // 後台改名、藏起來
  await w.as("super").put("/admin/settings/albums", { change: { groups: cleanAlbumGroups([{ key: "cover", title: "封面", hidden: false }, { key: "edm", hidden: true }]) } });
  assert.deepEqual((await home(w, "super")).groups.map((g) => g.title), ["封面", "中心課表", "課程封面照片"]);
});

test("每一層都有網址：類別、資料夾、照片；舊名字、只剩照片編號也找得到", async () => {
  const w = await world();
  fill(w);
  const g = (await at(w, "edm")).body;
  assert.deepEqual([g.group.title, g.folder, g.folders.length, g.folders[0]!.count, g.folders[0]!.on], ["中心EDM", null, 1, 2, "2026-06-01"]);
  const path = decodeURIComponent(g.folders[0]!.path).replace("/album/", "");
  const f = (await at(w, `${path}/ph2`)).body;
  assert.deepEqual([f.open, f.items.map((x) => x.id)], ["ph2", ["ph2", "ph1"]], "最新的在前面：原檔有拍攝時間的照拍攝，找不到日期的照上傳");
  assert.equal((await at(w, "edm/u1")).body.folder!.title, f.folder!.title);
  assert.equal((await at(w, "edm/以前的名字/ph1")).body.open, "ph1");
  assert.deepEqual([(await at(w, "edm/沒有這本")).status, (await at(w, "nothing")).status], [404, 404]);
  assert.deepEqual([albumSlug("示範中心 288"), albumSlug(" A/B？ ")], ["示範中心-288", "A-B"]);
});

test("排法：活動日期、上傳時間、排好的順序；照片多的一段一段給；一本只有一兩張的直接排出來", async () => {
  const w = await world();
  fill(w);
  const list = async (path: string, more = "") => (await w.as("guest").get<AlbumPage>(`/albums/at?path=${enc(path)}${more}`)).body;
  const ids = async (path: string, more = "") => (await list(path, more)).items.map((x) => x.id);
  assert.deepEqual([await ids("edm/u1", "&sort=on-old"), await ids("edm/u1", "&sort=at"), await ids("edm/u1", "&sort=at-old"), await ids("edm/u1", "&sort=亂寫")], [["ph1", "ph2"], ["ph2", "ph1"], ["ph1", "ph2"], ["ph2", "ph1"]]);
  const flat = await list("course");
  assert.deepEqual([flat.folders, flat.items.map((x) => x.id), flat.next], [[], ["c-c-good-edm"], null]);
  w.env.DB.raw.exec(`INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, bytes, info_json, by_id, created_at) VALUES ${Array.from({ length: 80 }, (_, i) => `('q${i}', 'center', 'u2', 'cover', ${i + 2}, 'center/u2/q${i}.jpg', 10, 10, 1, '{}', '', '2026-05-${String((i % 28) + 1).padStart(2, "0")}T00:00:00.000Z')`).join(",")}`);
  refresh(w);
  await w.as("super").get("/albums/at?path=cover/u2");
  const a = await w.as("super").get<AlbumPage>("/albums/at?path=cover/u2");
  assert.deepEqual([a.body.items.length, a.body.items[0]!.on, a.body.items[59]!.on, a.body.next], [60, "2026-05-28", "2026-05-07", "60"]);
  const b = (await w.as("super").get<AlbumPage>("/albums/at?path=cover/u2&after=60")).body;
  assert.deepEqual([b.items.length, b.items.at(-1)!.id, b.next], [21, "ph3", null]);
  assert.ok((await w.as("super").get<AlbumPage>("/albums/at?path=cover/u2/q70")).body.items.some((x) => x.id === "q70"), "網址指到的那一張一定在裡面");
});

test("搜尋：圖上的字、活動日期、資料夾名稱", async () => {
  const w = await world();
  fill(w);
  const find = async (q: string) => (await w.as("guest").get<AlbumSearch>(`/albums/search?q=${q.split("&").map((x, i) => (i ? x.replace(/=(.*)/, (_, v: string) => `=${enc(v)}`) : enc(x))).join("&")}`)).body;
  assert.deepEqual((await find("烘焙")).items.map((x) => x.id), ["ph1"]);
  assert.deepEqual((await find("5月12日")).items.map((x) => x.id), ["ph1"]);
  assert.deepEqual((await find("2026年12月")).items.map((x) => x.id), ["m-u1-2026-12"]);
  assert.equal((await find("示範一中心")).folders.length, 2);
  assert.deepEqual([(await find("示範一中心&in=edm")).folders.length, (await find("示範一中心&in=edm/u1")).items.length, (await find("示範一中心&in=schedule")).items.map((x) => x.id)], [1, 2, ["m-u1-2026-12"]]);
  assert.deepEqual([(await find("")).items, (await find("沒有這個字")).items], [[], []]);
});

test("照片資訊：先說用在哪裡；位置和誰傳的只給管理的人；讚和點閱", async () => {
  const w = await world();
  fill(w);
  const info = async (who: string) => (await w.as(who).get<ShotInfo>("/photos/ph1")).body;
  const a = await info("partner");
  assert.deepEqual([a.from?.path, a.fields, a.text], ["/901", [["日期", "5/12"]], "母親節 烘焙體驗"]);
  assert.deepEqual(a.lines.map((x) => x[0]), ["類別", "活動日期", "拍攝時間", "相機", "尺寸", "大小", "檔名", "上傳時間"]);
  assert.deepEqual((await info("super")).lines.slice(-2).map((x) => x[0]), ["誰傳的", "拍攝地點"]);
  await w.as("partner").post("/like", { kind: "photo", id: "ph1" });
  await w.as("guest").post("/view", { kind: "photo", id: "ph1" });
  await w.drain();
  assert.deepEqual([(await info("partner")).liked, (await info("newbie")).likes, (await info("newbie")).views], [true, 1, 1]);
  assert.equal((await w.as("partner").post("/like", { kind: "photo", id: "nope" })).status, 404);
});

const png = (n: number) => {
  const b = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==", "base64");
  return new Uint8Array(Buffer.concat([b, Buffer.from([n])]));
};
test("課程區塊的照片：可以改這門課的人才能放；短片有長度上限；刪掉可以復原", async () => {
  const w = await worldWithPages();
  const block = w.one<{ id: string }>("SELECT id FROM blocks WHERE course_id = 'c-good' LIMIT 1").id;
  const send = async (who: string, path: string, body: Uint8Array, type = "image/png", method = "POST") => {
    const r = await w.as(who).raw(`/api/v3${path}`, { method, body: body as never, headers: { "content-type": type } });
    return { status: r.status, body: (await r.json()) as any };
  };
  assert.equal((await send("partner", `/blocks/${block}/photos`, png(1))).status, 403);
  assert.equal((await send("super", `/blocks/${block}/photos`, png(1))).body.error?.code ?? "", "photos_off", "沒有打開「區塊可以放照片」的卡不能放");
  w.env.DB.raw.exec("UPDATE courses SET block_photos = 1 WHERE id = 'c-good'; UPDATE versions SET n = n + 1 WHERE k = 'catalog'");
  const { photo } = (await send("super", `/blocks/${block}/photos`, png(1))).body;
  assert.equal((await send("super", `/photos/${photo.id}/video?seconds=90`, png(2), "video/mp4", "PUT")).body.error.code, "too_long");
  const v = await send("super", `/photos/${photo.id}/video?seconds=12`, png(2), "video/mp4", "PUT");
  assert.deepEqual([v.body.photo.seconds, v.body.photo.video.startsWith("/api/v2/media/album?k=album")], [12, true]);
  const mine = (await w.as("super").get(`/blocks/${block}/photos`)).body;
  assert.deepEqual([mine.items.length, mine.clip], [1, { sec: 60, mb: 25 }]);
  const onPage = (await w.as("super").get("/courses/c-good")).body.photos;
  assert.deepEqual([onPage.length, onPage[0].count, onPage[0].pics.length, onPage[0].path], [1, 1, 1, `/album/block/${block}`], "課程頁看得到這一塊的照片");
  assert.equal((await w.as("super").get(`/albums/at?path=block/${block}`)).body.folder?.count, 1, "網址寫區塊編號也打得開");
  const gone = (await w.as("super").del(`/blocks/${block}/photos/${photo.id}`)).body;
  assert.equal((await home(w, "super")).groups.some((g) => g.key === "block"), false);
  await w.as("super").post(`/undo/${gone.undo.id}`);
  const back = (await home(w, "super")).groups.find((g) => g.key === "block");
  assert.equal(back?.photos, 1);
});

test("分享的預覽卡：資料夾名稱、照片", async () => {
  const w = await worldWithPages();
  fill(w);
  const path = (await at(w, "edm")).body.folders[0]!.path;
  const card = await cardOf(w, path);
  assert.ok(card.title.startsWith("示範一中心"), card.title);
  assert.equal(card.about, "2 張照片");
});
