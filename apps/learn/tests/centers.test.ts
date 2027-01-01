/** 中心頁：課表、海報、封面、地址停車、訂閱點閱、誰可以改。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type CenterFacts, type CenterPage, addressKey, cleanCenterTabs, parkingFrom, twDay } from "../src/shared.ts";
import { cardOf, worldWithPages } from "./cards.ts";
import { type World, world } from "./world.ts";
import { encodePng } from "../src/domains/media/image.ts";

/** 一張小圖；n 不一樣，內容就不一樣。 */
const png = (n: number) => encodePng({ data: new Uint8ClampedArray(40 * 30 * 4).fill(n * 20), width: 40, height: 30 }) as unknown as BodyInit;
const send = async (w: World, who: string, method: string, path: string, body: BodyInit | null = null) => {
  const res = await w.as(who).raw(`/api/v3${path}`, { method, body });
  return { status: res.status, body: (await res.json()) as any };
};
const month = (n: number): string => {
  const [y, m] = twDay().split("-").map(Number) as [number, number];
  const k = y * 12 + m - 1 + n;
  return `${Math.floor(k / 12)}-${String((k % 12) + 1).padStart(2, "0")}`;
};
const page = async (w: World, who: string, id = "u1") => (await w.as(who).get<CenterPage>(`/centers/${id}`)).body;
/** 一般會員可以先看到舊的、背後再更新：等更新好再看。 */
const later = async (w: World, who: string, id = "u1") => {
  w.env.MEMORY!.versionsAt = 0;
  await page(w, who, id);
  await w.drain();
  return page(w, who, id);
};

test("中心頁：分頁照設定、總部只有交通方式和照片；地址停車登入才看得到", async () => {
  const w = await worldWithPages();
  w.env.DB.raw.exec("INSERT INTO center_info (unit_id, address, parking_json, updated_at) VALUES ('u1', '示範市一路 1 號', '[{\"name\":\"示範停車場\",\"url\":\"https://maps.example/1\",\"min\":3}]', '')");
  const a = await page(w, "partner");
  assert.deepEqual([a.name, a.path, a.tabs.map((t) => t.label)], ["示範一中心", "/901", ["課表", "EDM", "重播", "相簿"]], "沒有附件就不放附件那一頁");
  assert.deepEqual(a.place, { address: "示範市一路 1 號", mapUrl: "", parking: [{ name: "示範停車場", url: "https://maps.example/1", min: 3 }], listId: null });
  assert.equal((await page(w, "guest")).place, null);
  assert.deepEqual((await page(w, "partner", "hq")).tabs.map((t) => t.key), ["way", "edm", "album"]);
  assert.equal((await w.as("partner").get("/centers/u9")).status, 404);
  assert.deepEqual((await w.as("guest").get("/centers")).body.centers.map((x: any) => x.id), ["hq", "u1", "u2", "u3"]);
  const tabs = cleanCenterTabs({ list: [{ key: "edm", label: "海報" }, { key: "schedule", hidden: true }, { key: "x" }] }).list;
  assert.deepEqual(tabs.map((t) => `${t.key}:${t.label}:${t.hidden}`), ["edm:海報:false", "schedule:課表:true", "replay:重播:false", "files:附件:false", "album:相簿:false"]);
  const card = await cardOf(w, "/901");
  assert.deepEqual([card.title, card.about], ["示範一中心 | 寰宇行動大學 🎓", "📍 示範市一路 1 號"]);
});

test("最上面的封面：每一本相簿的照片和海報、主辦的課的都混在一起；短片、別的中心、設了不顯示的不放；寫得出活動名稱", async () => {
  const w = await worldWithPages();
  const db = w.env.DB.raw;
  const block = db.prepare("SELECT b.id FROM blocks b JOIN course_hosts h ON h.course_id = b.course_id WHERE h.unit_id = 'u1' LIMIT 1").get() as { id: string } | undefined;
  const put = (id: string, kind: string, target: string, use: string, video: string | null = null) =>
    db.prepare("INSERT INTO photos (id, kind, target_id, use, pos, file_key, video_key, width, height, created_at) VALUES (?, ?, ?, ?, 1, ?, ?, 1600, 900, '2026-05-01')").run(id, kind, target, use, `center/${id}.jpg`, video);
  put("r1", "center", "u1", "cover"), put("r2", "center", "u1", "cover", "clip/r2.mp4"), put("r3", "center", "u1", "edm"), put("r4", "center", "u2", "cover"), put("r6", "center", "u1", "cover");
  if (block) put("r5", "block", block.id, "photo");
  db.exec("INSERT INTO center_albums (id, unit_id, title, scope, pos, by_id, created_at) VALUES ('ca9', 'u1', '耶誕變裝', 'all', 0, '', ''); UPDATE photos SET album_id = 'ca9' WHERE id = 'r6'");
  const boss = w.as("super");
  const ids = async () => (await page(w, "super")).reel.map((x) => x.id).sort();
  const mine = block ? ["r5"] : [];
  const first = await page(w, "super");
  assert.deepEqual(first.reel.map((x) => x.id).sort(), ["r1", "r3", ...mine, "r6"]);
  assert.ok(first.reel.every((x) => x.path.startsWith("/album/")), "放大以後才能分享");
  assert.equal(first.reel.find((x) => x.id === "r6")!.tag, "耶誕變裝");
  assert.deepEqual([first.show.from, first.reelSet!.own], ["both", {}]);
  assert.equal((await page(w, "partner")).reelSet, undefined, "不能改的人不用知道");
  // 這個中心自己改：只放照片、不放課程的；別的中心不受影響；可以復原。
  const set = await boss.put<{ undo: { id: string } }>("/centers/u1/reel", { from: "photo", course: false, sec: 99, move: "亂寫" });
  assert.deepEqual(await ids(), ["r1", "r6"]);
  assert.deepEqual((await page(w, "super")).reelSet!.own, { from: "photo", course: false, sec: 15 });
  assert.equal((await page(w, "super", "u2")).show.from, "both");
  // 地址改了不可以把封面的設定洗掉。
  await boss.put("/centers/u1/info", { address: "某市二路 2 號" });
  assert.equal((await page(w, "super")).show.sec, 15);
  await boss.post(`/undo/${set.body.undo.id}`);
  assert.deepEqual(await ids(), ["r1", "r3", ...mine, "r6"]);
  // 中心封面不顯示：相簿裡還在；整本設的，之後傳進去的也一樣。
  await boss.put("/centers/u1/photos/many", { ids: ["r1"], off: true });
  const off = await boss.put<{ undo: { id: string } }>("/centers/u1/albums/ca9", { off: true });
  const now = await page(w, "super");
  assert.deepEqual(now.reel.map((x) => x.id).sort(), ["r3", ...mine]);
  assert.deepEqual(now.photos.filter((p) => p.off).map((p) => p.id).sort(), ["r1", "r6"]);
  assert.equal(now.albums!.find((a) => a.id === "ca9")!.off, true);
  assert.equal(now.covers.length, 1, "找課的小圖也不放（剩下那支短片的封面）");
  const up = await send(w, "super", "POST", "/centers/u1/photos/cover?album=ca9", png(4));
  assert.equal(up.body.photo.off, true);
  await boss.post(`/undo/${off.body.undo.id}`);
  assert.ok((await ids()).includes("r6"));
});

test("指定必播：一定在中心封面裡；和不放封面互相取消；短片、相簿、超過上限不行；可以復原", async () => {
  const w = await worldWithPages();
  w.env.DB.raw.exec(`INSERT INTO center_albums (id, unit_id, title, scope, pos, by_id, created_at) VALUES ('ca9', 'u1', '耶誕變裝', 'all', 0, '', '');
    INSERT INTO photos (id, kind, target_id, use, pos, file_key, video_key, width, height, created_at) VALUES ('m1', 'center', 'u1', 'cover', 1, 'center/m1.jpg', NULL, 9, 9, '2026-05-01'), ('m2', 'center', 'u1', 'edm', 2, 'center/m2.jpg', NULL, 9, 9, '2026-05-02'), ('m3', 'center', 'u1', 'cover', 3, 'center/m3.jpg', 'clip/m3.mp4', 9, 9, '2026-05-03')`);
  const boss = w.as("super");
  const many = (body: object) => boss.put<{ undo: { id: string } }>("/centers/u1/photos/many", body);
  const pins = async () => (await page(w, "super")).reel.filter((x) => x.must).map((x) => x.id).sort();
  await boss.put("/centers/u1/reel", { from: "photo", course: false });
  assert.equal((await many({ ids: ["m1", "m2"], must: true })).status, 200);
  assert.deepEqual(await pins(), ["m1", "m2"], "只放照片的時候，指定的海報也要播");
  assert.equal((await many({ ids: ["m3"], must: true })).status, 400, "短片");
  assert.equal((await many({ ids: [], albums: ["ca9"], must: true })).status, 400, "整本相簿");
  const off = await many({ ids: ["m1"], off: true });
  assert.deepEqual(await pins(), ["m2"]);
  await boss.post(`/undo/${off.body.undo.id}`);
  assert.deepEqual(await pins(), ["m1", "m2"]);
  await many({ ids: ["m1"], off: true });
  await many({ ids: ["m1"], must: true });
  const now = (await page(w, "super")).photos.find((p) => p.id === "m1")!;
  assert.deepEqual([now.must, now.off], [true, undefined]);
  const set = await boss.put("/admin/settings/albums", { change: { mustMax: 1 } });
  assert.equal(set.status, 200, JSON.stringify(set.body));
  w.env.MEMORY?.notes.clear();
  assert.equal((await many({ ids: ["m1"], must: true })).status, 400, "超過上限");
  assert.equal((await w.as("partner").put("/centers/u1/photos/many", { ids: ["m1"], must: true })).status, 403);
});

test("相簿自己挑封面、改活動日期（很多張、整本一起）；都可以復原，照片檔案本身不動", async () => {
  const w = await worldWithPages();
  const boss = w.as("president");
  w.env.DB.raw.exec(`INSERT INTO center_albums (id, unit_id, title, scope, pos, by_id, created_at) VALUES ('ca9', 'u1', '耶誕變裝', 'all', 0, '', '');
    INSERT INTO photos (id, kind, target_id, use, pos, file_key, width, height, created_at, album_id, info_json) VALUES ('a1', 'center', 'u1', 'cover', 1, 'center/a1.jpg', 9, 9, '2026-05-01', 'ca9', '{"taken":"2026/04/03 10:00"}'), ('a2', 'center', 'u1', 'cover', 2, 'center/a2.jpg', 9, 9, '2026-05-02', 'ca9', '{}'), ('a3', 'center', 'u1', 'cover', 3, 'center/a3.jpg', 9, 9, '2026-05-03', NULL, '{}')`);
  const see = async () => {
    const d = await page(w, "president");
    return { cover: d.albums!.find((a) => a.id === "ca9")!.cover, on: Object.fromEntries(d.photos.map((p) => [p.id, p.on])) };
  };
  assert.equal((await boss.put("/centers/u1/albums/ca9", { cover: "a3" })).status, 404, "不在這一本的不可以");
  const pick = await boss.put<{ undo: { id: string } }>("/centers/u1/albums/ca9", { cover: "a1" });
  assert.equal((await see()).cover, "a1");
  await boss.post(`/undo/${pick.body.undo.id}`);
  assert.equal((await see()).cover, undefined);
  await boss.put("/centers/u1/albums/ca9", { cover: "a2" });
  await boss.put("/centers/u1/albums/ca9", { title: "耶誕" });
  assert.equal((await see()).cover, "a2", "改名不會把封面洗掉");
  await boss.put("/centers/u1/albums/ca9", { cover: "" });
  assert.equal((await see()).cover, undefined);
  const was = (await see()).on;
  assert.equal(was.a1, "2026-04-03");
  const day = await boss.put<{ undo: { id: string } }>("/centers/u1/photos/many", { ids: ["a3"], albums: ["ca9"], on: "2026-12-24" });
  assert.deepEqual((await see()).on, { a1: "2026-12-24", a2: "2026-12-24", a3: "2026-12-24" });
  assert.equal((await boss.put("/centers/u1/photos/many", { ids: ["a3"], on: "2026-02-31" })).status, 400);
  await boss.post(`/undo/${day.body.undo.id}`);
  assert.deepEqual((await see()).on, was);
  await boss.put("/centers/u1/photos/many", { ids: ["a1"], on: "2026-12-25" });
  await boss.put("/centers/u1/photos/many", { ids: ["a1"], on: "" });
  assert.equal((await see()).on.a1, "2026-04-03", "清空就回到拍攝時間");
});

test("重播、附件可以搜尋：課名、教材、分享者、日期、檔名，每個詞都要對到", async () => {
  const w = await world();
  const as = w.as("super");
  const all = (await as.get("/centers/u1/lessons")).body.items as { id: string; title: string; on: string; course: { title: string } }[];
  const find = async (q: string, more = "") => ((await as.get(`/centers/u1/lessons?q=${encodeURIComponent(q)}${more}`)).body.items as { id: string }[]).map((x) => x.id);
  const x = all[0]!;
  assert.ok((await find(x.course.title)).includes(x.id));
  assert.ok((await find(`${x.course.title} ${x.title}`)).includes(x.id));
  assert.deepEqual(await find("不會有這個詞"), []);
  w.env.DB.raw.exec("INSERT INTO attachments (id, lesson_id, name, kind, type, url, by_id, created_at) VALUES ('f9', 'l-class1', '特別講義', 'link', 'url', 'https://example.com/a', 'super', ''); UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await as.get("/centers/u1/lessons");
  assert.deepEqual(await find("特別講義", "&kind=files"), ["l-class1"]);
  assert.deepEqual(await find("特別講義"), [], "重播不找檔名");
});

test("重播、附件：這個中心主辦的教材，新的在前；看不到的不列", async () => {
  const w = await world();
  const list = (await w.as("partner").get("/centers/u1/lessons")).body;
  assert.deepEqual(list.items.map((x: any) => x.id), ["l-inv1", "l-class1"]);
  assert.equal(list.next, null);
  assert.deepEqual((await w.as("partner").get("/centers/u1/lessons?kind=files")).body.items, []);
  w.env.DB.raw.exec("INSERT INTO attachments (id, lesson_id, name, kind, type, url, by_id, created_at) VALUES ('f9', 'l-class1', '講義', 'link', 'url', 'https://example.com/a', 'super', ''); UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  assert.ok((await page(w, "super")).tabs.some((t) => t.key === "files"));
  assert.deepEqual((await w.as("super").get("/centers/u1/lessons?kind=files")).body.items.map((x: any) => x.id), ["l-class1"]);
});

test("課表：會長、音控、總部可以上傳；新月份等一分鐘通知訂閱的人，換圖不通知；可以復原", async () => {
  const w = await world();
  const now = month(0);
  await w.as("newbie").post("/follow", { kind: "center", id: "u1" });
  await w.as("sound").post("/follow", { kind: "center", id: "u1" });
  await w.drain(true);
  w.env.DB.raw.exec("DELETE FROM notices; DELETE FROM jobs");
  assert.equal((await send(w, "partner", "PUT", `/centers/u1/schedules/${now}`, png(1))).status, 403);
  assert.equal((await send(w, "sound", "PUT", `/centers/u2/schedules/${now}`, png(1))).status, 403, "別的中心不行");
  assert.equal((await send(w, "sound", "PUT", "/centers/u1/schedules/2026-13", png(1))).status, 400);
  const up = await send(w, "sound", "PUT", `/centers/u1/schedules/${now}`, png(1));
  assert.equal(up.status, 200);
  assert.deepEqual((await page(w, "sound")).schedules.map((x) => x.ym), [now]);
  const job = w.one("SELECT key, kind, run_at FROM jobs WHERE kind = 'centers.announce'");
  assert.ok(Date.parse(job.run_at) - Date.now() > 50_000, "等一分鐘");
  const runNow = async () => {
    w.env.DB.raw.exec("UPDATE jobs SET run_at = '2026-01-01T00:00:00.000Z'");
    w.push.sent.push({ job: job.key });
    await w.drain(true);
  };
  await runNow();
  const got = w.all("SELECT member_id AS m, title, link FROM notices WHERE type = 'broadcast'");
  assert.deepEqual(got.map((x) => [x.m, x.link]), [["newbie", "/901"]], "上傳的人自己不收");
  assert.match(got[0]!.title, /^示範一中心 \d+ 年 \d+ 月課表上架$/);
  // 換圖：不再通知；復原＝回到第一張
  const again = await send(w, "president", "PUT", `/centers/u1/schedules/${now}`, png(2));
  assert.equal(w.one("SELECT COUNT(*) AS n FROM jobs WHERE kind = 'centers.announce' AND status = 'wait'").n, 0);
  const key1 = w.one("SELECT pic_key FROM center_schedules").pic_key;
  await w.drain();
  assert.equal(w.one("SELECT COUNT(*) AS n FROM file_trash").n, 1, "舊的那一張進回收桶");
  assert.equal((await w.as("president").post(`/undo/${again.body.undo.id}`)).status, 200);
  await w.drain();
  assert.notEqual(w.one("SELECT pic_key FROM center_schedules").pic_key, key1);
  assert.deepEqual(w.all("SELECT key FROM file_trash").map((r) => r.key), [key1], "拿掉的換成第二張");
  // 刪除：通知一起收回；復原又回來
  const gone = (await w.as("sound").del(`/centers/u1/schedules/${now}`)).body;
  assert.deepEqual([(await page(w, "sound")).schedules.length, w.one("SELECT COUNT(*) AS n FROM notices WHERE type = 'broadcast'").n], [0, 0]);
  await w.as("sound").post(`/undo/${gone.undo.id}`);
  assert.equal((await page(w, "sound")).schedules.length, 1);
  // 補以前的課表不通知
  await send(w, "sound", "PUT", "/centers/u1/schedules/2020-05", png(3));
  assert.equal(w.one("SELECT COUNT(*) AS n FROM jobs WHERE kind = 'centers.announce' AND status = 'wait'").n, 0);
  const board = (await w.as("secretary").get(`/admin/schedules?month=${now}`)).body;
  assert.deepEqual(board.centers.map((x: any) => [x.id, Object.keys(x.months)]), [["u1", [now]], ["u2", []], ["u3", []]]);
  assert.equal(board.centers[0].months[now].by, "音控範例");
  assert.equal((await w.as("president").get("/admin/schedules")).status, 403);
});

test("海報：最新的在前，找不到日期的照上傳那天，課程海報日期照課程；可以改日期、刪除、復原", async () => {
  const w = await world();
  w.env.DB.raw.exec("UPDATE courses SET edm_key = 'edm/c/x.jpg' WHERE id = 'c-class'; UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  const today = twDay(Date.now());
  const a = await send(w, "president", "POST", "/centers/u1/photos/edm?on=2027-03-01", png(1));
  const b = await send(w, "president", "POST", "/centers/u1/photos/edm", png(2));
  assert.deepEqual([a.status, a.body.photo.on, b.body.photo.on], [200, "2027-03-01", today]);
  assert.deepEqual((await page(w, "president")).posters.map((p) => [p.id, p.on]), [[a.body.photo.id, "2027-03-01"], ["c-c-class-edm", "2027-01-10"], [b.body.photo.id, today]]);
  assert.equal((await w.as("president").put(`/centers/u1/photos/${b.body.photo.id}`, { on: "2027-04-31", text: "春季說明會" })).body.photo.on, today, "沒有這一天就不收");
  assert.equal((await w.as("president").put(`/centers/u1/photos/${b.body.photo.id}`, { on: "2027-04-30" })).body.photo.on, "2027-04-30");
  assert.equal((await page(w, "president")).posters[0]!.text, "春季說明會");
  assert.equal((await w.as("sound").put(`/centers/u2/photos/${b.body.photo.id}`, { on: null })).status, 403);
  const gone = (await w.as("president").del(`/centers/u1/photos/${b.body.photo.id}`)).body;
  assert.equal((await page(w, "president")).posters.length, 2);
  await w.as("president").post(`/undo/${gone.undo.id}`);
  assert.equal((await page(w, "president")).posters.length, 3);
  // 封面照片：可以排順序，第一張是預覽圖
  const c1 = (await send(w, "president", "POST", "/centers/u1/photos/cover", png(3))).body.photo;
  const c2 = (await send(w, "president", "POST", "/centers/u1/photos/cover", png(4))).body.photo;
  await w.as("president").put("/centers/u1/photos/order", { ids: [c2.id, c1.id] });
  assert.deepEqual((await later(w, "guest")).covers.map((x) => x.src), [c2.pic.src, c1.pic.src]);
  // 封面放了短片：刪掉時短片檔也一起進回收桶，復原就一起拿回來
  const clip = await w.as("president").raw(`/api/v3/photos/${c2.id}/video?seconds=5`, { method: "PUT", headers: { "content-type": "video/mp4" }, body: png(5) as BodyInit });
  assert.equal(clip.status, 200);
  const bin = () => (w.env.DB.raw.prepare("SELECT key FROM file_trash WHERE reason = 'deleted'").all() as { key: string }[]).filter((x) => x.key.endsWith(".mp4")).length;
  const drop = (await w.as("president").del(`/centers/u1/photos/${c2.id}`)).body;
  await w.drain();
  assert.equal(bin(), 1);
  await w.as("president").post(`/undo/${drop.undo.id}`);
  assert.deepEqual([bin(), (await later(w, "guest")).covers[0]!.src], [0, c2.pic.src]);
  assert.equal((await w.as("president").put("/centers/u1/info", { shownName: "一中心" })).status, 403, "名字只有總部能改");
  await w.as("secretary").put("/centers/u1/info", { shownName: "一中心" });
  const p = await later(w, "guest");
  assert.deepEqual([p.name, p.unitName], ["一中心", "示範一中心"]);
});

test("停車：同一個地址的中心一起改；用清單的跟著清單變，步行分鐘自己填", async () => {
  const w = await world();
  assert.equal(addressKey("臺北市 一路１號（3樓）"), addressKey("台北市一路1號"));
  assert.deepEqual(parkingFrom([{ name: "甲", url: "https://a", min: null }, { name: "新乙", url: "https://b", min: null }], [{ name: "甲", url: "", min: 2 }, { name: "乙", url: "https://b", min: 5 }]).map((x) => x.min), [2, 5]);
  const as = w.as("secretary");
  await as.put("/centers/u1/info", { address: "台北市一路1號3樓" });
  await as.put("/centers/u2/info", { address: "臺北市一路 1 號 3 樓" });
  const r = (await as.put("/centers/u1/info", { parking: [{ name: "甲停車場", url: "https://maps.example/a", min: 4 }, { name: "壞網址", url: "javascript:1", min: 99 }] })).body;
  assert.deepEqual([r.also, r.info.parking[1]], [["示範二中心"], { name: "壞網址", url: "", min: null }]);
  assert.equal((await later(w, "partner", "u2")).place!.parking.length, 2);
  await as.put("/centers/u3/info", { address: "台北市一路1號 3樓" });
  assert.equal((await later(w, "partner", "u3")).place!.parking.length, 2, "同地址的直接沿用");
  const list = (await as.post("/admin/parking-lists", { name: "一路附近", spots: [{ name: "甲停車場", url: "https://maps.example/a" }] })).body;
  await as.put("/centers/u1/info", { listId: list.id });
  assert.deepEqual((await later(w, "partner")).place!.parking, [{ name: "甲停車場", url: "https://maps.example/a", min: 4 }]);
  const edit = (await as.put(`/admin/parking-lists/${list.id}`, { spots: [{ name: "甲停車場（新）", url: "https://maps.example/a" }, { name: "乙停車場", url: "" }] })).body;
  assert.deepEqual((await later(w, "partner")).place!.parking.map((x) => [x.name, x.min]), [["甲停車場（新）", 4], ["乙停車場", null]]);
  await as.post(`/undo/${edit.undo.id}`);
  assert.deepEqual((await later(w, "partner")).place!.parking.map((x) => x.name), ["甲停車場"]);
  assert.deepEqual((await w.as("president").get("/parking-lists")).body.lists.map((l: any) => [l.name, l.used.length]), [["一路附近", 3]]);
  await as.del(`/admin/parking-lists/${list.id}`);
  assert.deepEqual([(await later(w, "partner")).place!.listId, (await later(w, "partner")).place!.parking.length], [null, 1], "清單刪掉，中心留著自己的");
  assert.equal((await w.as("president").post("/admin/parking-lists", { name: "x" })).status, 403);
});

test("訂閱和點閱都是真的數字；按過再取消也不會重複通知", async () => {
  const w = await world();
  assert.deepEqual((await w.as("partner").post("/follow", { kind: "center", id: "u1" })).body, { on: true, n: 1 });
  assert.deepEqual((await w.as("newbie").post("/follow", { kind: "center", id: "u1" })).body, { on: true, n: 2 });
  assert.deepEqual((await w.as("partner").post("/follow", { kind: "center", id: "u1", on: false })).body, { on: false, n: 1 });
  assert.equal((await w.as("guest").post("/follow", { kind: "center", id: "u1" })).status, 401);
  assert.equal((await w.as("partner").post("/follow", { kind: "center", id: "u9" })).status, 404);
  assert.equal((await w.as("partner").post("/follow", { kind: "x", id: "u1" })).status, 400);
  for (let i = 0; i < 3; i++) await w.as("guest").post("/view", { kind: "center", id: "u1" });
  await w.drain();
  const p = await page(w, "newbie");
  assert.deepEqual([p.follow, p.views], [{ on: true, n: 1 }, 3]);
});

test("後台「中心頁的資料」：名字、地址、照片、短網址，缺什麼看得出來；只有總部打得開", async () => {
  const w = await worldWithPages();
  const facts = async () => (await w.as("secretary").get("/admin/centers")).body.items as CenterFacts[];
  const one = (await facts()).find((x) => x.id === "u1")!;
  assert.deepEqual([one.unitName !== "", one.path.startsWith("/"), one.parking], [true, true, 0]);
  await w.as("secretary").put("/centers/u1/info", { address: "某市新路 9 號" });
  await send(w, "secretary", "POST", "/centers/u1/photos/cover", png(3));
  const now = (await facts()).find((x) => x.id === "u1")!;
  assert.deepEqual([now.address, now.photos, !!now.pic], ["某市新路 9 號", one.photos + 1, true]);
  assert.equal((await w.as("partner").get("/admin/centers")).status, 403);
  // 可以改的人才拿得到短片的上限。
  assert.deepEqual([(await page(w, "secretary")).clip, (await later(w, "partner")).clip], [{ sec: 60, mb: 25 }, undefined]);
});

test("中心自己的附件：中心的人放、按範圍打開、可以改和復原；打不開的只看得到名字", async () => {
  const w = await worldWithPages();
  assert.ok(!(await page(w, "partner")).tabs.some((t) => t.key === "files"), "沒有附件，一般會員看不到這一頁");
  assert.ok((await page(w, "president")).tabs.some((t) => t.key === "files"), "可以放的人一直看得到");
  const add = await w.as("president").post("/centers/u1/files", { links: [{ url: "https://example.com/a", name: "報名表" }, { url: "https://docs.google.com/presentation/d/x" }] });
  assert.equal(add.status, 200);
  assert.equal((await w.as("partner").post("/centers/u1/files", { links: [{ url: "https://example.com/b" }] })).status, 403);
  assert.equal((await w.as("president").post("/centers/u1/files", { files: [{ hash: "0".repeat(64), name: "x.pdf" }] })).status, 400, "不是自己剛傳的檔案放不進來");
  const mine = (await page(w, "president")).files;
  assert.deepEqual([mine.length, mine.every((f) => f.mine && f.open && f.scope === "hglobal")], [2, true]);
  const form = mine.find((f) => f.name === "報名表")!;
  assert.equal(form.url, "https://example.com/a");
  const seen = (await later(w, "partner")).files;
  assert.ok(seen.every((f) => f.open && !f.mine && f.url));
  const guest = (await later(w, "guest")).files;
  assert.deepEqual(guest.map((f) => [f.open, f.url]), [[false, undefined], [false, undefined]], "還沒登入的人只看得到名字");
  assert.ok(guest.every((f) => f.why));
  assert.equal((await w.as("president").put(`/centers/u1/files/${form.id}`, { scope: "members", name: "報名表二" })).status, 200);
  assert.equal((await page(w, "president")).files.find((f) => f.id === form.id)!.name, "報名表二");
  const del = await w.as("president").del(`/centers/u1/files/${form.id}`);
  assert.equal((await page(w, "president")).files.length, 1);
  await w.as("president").post(`/undo/${(del.body as any).undo.id}`);
  assert.equal((await page(w, "president")).files.length, 2);
});

test("海報：有重播的標出來；中心自己的海報要同一天、而且海報上寫了課名或分享人才算", async () => {
  const w = await worldWithPages();
  const day = "2026-01-05";
  w.env.DB.raw.exec(`UPDATE lessons SET happened_on = '${day}' WHERE id = 'l-class1'`);
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  const put = async (text: string) => {
    const id = (await send(w, "president", "POST", `/centers/u1/photos/edm?on=${day}`, png(text.length))).body.photo.id as string;
    await send(w, "president", "PUT", `/centers/u1/photos/${id}`, JSON.stringify({ text, on: day }));
    return id;
  };
  const hit = await put("示範一中心 領導力課程 歡迎參加");
  const miss = await put("同一天的匹克球友誼賽");
  const posters = (await later(w, "partner")).posters;
  assert.equal(posters.find((p) => p.id === hit)!.replay?.title, "示範一中心 領導力課程");
  assert.equal(posters.find((p) => p.id === miss)!.replay, undefined);
});

test("相簿：開一本、傳進去、搬移、改名、誰看得到、一次刪很多張，都可以復原；設了範圍的照片不會出現在輪播和找課", async () => {
  const w = await world();
  const boss = w.as("president");
  const add = async (n: number, album = "") => (await send(w, "president", "POST", `/centers/u1/photos/cover${album && `?album=${album}`}`, png(n))).body.photo as { id: string; album?: string; pic: { src: string } };
  const undo = (r: { body: any }) => boss.post(`/undo/${r.body.undo.id}`);
  const see = async (who: Parameters<typeof later>[1]) => (await later(w, who)).photos.map((p) => p.id);
  const [a, b] = [await add(1), await add(2)];
  const made = await boss.post("/centers/u1/albums", { title: " 春酒  2026 " });
  assert.deepEqual([made.status, (made.body as any).album.title], [200, "春酒 2026"]);
  const id = (made.body as any).album.id as string;
  assert.equal((await boss.post("/centers/u1/albums", { title: "春酒 2026" })).status, 409, "同名的不收");
  assert.equal((await w.as("partner").post("/centers/u1/albums", { title: "別人" })).status, 403);
  // 空的相簿只有管的人看得到
  assert.deepEqual([(await later(w, "president")).albums?.length, (await later(w, "guest")).albums], [1, undefined]);
  const c = await add(3, id);
  assert.equal(c.album, id, "打開一本再傳，直接放進那一本");
  assert.equal((await boss.put("/centers/u1/photos/many", { ids: [a.id], album: id })).status, 200);
  assert.deepEqual((await later(w, "guest")).albums!.map((x) => x.title), ["春酒 2026"]);
  assert.equal((await boss.put("/centers/u1/photos/many", { ids: [a.id, b.id], title: "合照" })).status, 400, "一次只能改一張的名稱");
  assert.equal((await boss.put("/centers/u1/photos/many", { ids: [a.id], title: "合照" })).status, 200);
  // 誰看得到：整本一起改；沒登入的人看不到，封面和輪播也不放
  const shut = await boss.put(`/centers/u1/albums/${id}`, { scope: "members" });
  assert.deepEqual(await see("guest"), [b.id]);
  assert.deepEqual((await later(w, "guest")).covers.map((x) => x.src), [b.pic.src]);
  assert.deepEqual((await later(w, "guest")).reel.map((x) => x.id), [b.id]);
  assert.equal((await see("newbie")).length, 3);
  assert.equal((await w.as("guest").get(`/photos/${a.id}`)).status, 404);
  assert.equal((await add(4, id)).album, id);
  assert.equal((await see("guest")).length, 1, "之後放進來的也照這一本的範圍");
  await undo(shut);
  assert.equal((await see("guest")).length, 3);
  // 刪掉一本：照片都還在；復原就回到裡面
  const gone = await boss.del(`/centers/u1/albums/${id}`);
  assert.ok((await later(w, "president")).photos.every((p) => !p.album));
  await undo(gone);
  assert.equal((await later(w, "president")).photos.filter((p) => p.album === id).length, 3);
  const drop = await boss.post("/centers/u1/photos/drop", { ids: [a.id, c.id] });
  assert.equal((await see("president")).length, 2);
  await undo(drop);
  assert.equal((await see("president")).length, 4);
  assert.equal((await w.as("sound").put("/centers/u2/photos/many", { ids: [a.id], album: "" })).status, 403);
});

test("EDM 和相簿同一套：一本一本的相簿、限管理員、自己排順序再恢復；限管理員的照片用網址也打不開", async () => {
  const w = await world();
  const boss = w.as("president");
  const add = async (use: string, n: number, more = "") => (await send(w, "president", "POST", `/centers/u1/photos/${use}${more}`, png(n))).body.photo as { id: string; pic: { src: string } };
  const [a, b, c] = [await add("edm", 1, "?on=2026-12-01"), await add("edm", 2, "?on=2026-12-02"), await add("edm", 3, "?on=2026-12-03")];
  const ids = async (who: Parameters<typeof later>[1] = "president") => (await later(w, who)).posters.filter((p) => !p.course).map((p) => p.id);
  assert.deepEqual(await ids(), [c.id, b.id, a.id], "最新的在前");
  // 自己排：之後新傳的放最前面；恢復就照日期；復原又回到自己排的。
  assert.equal((await boss.put("/centers/u1/photos/order", { ids: [a.id, c.id, b.id], use: "edm" })).status, 200);
  assert.deepEqual(await ids("guest"), [a.id, c.id, b.id]);
  const d = await add("edm", 4, "?on=2026-11-01");
  assert.deepEqual(await ids(), [d.id, a.id, c.id, b.id]);
  const back = await boss.put<{ undo: { id: string } }>("/centers/u1/photos/order", { ids: [], use: "edm" });
  assert.deepEqual(await ids(), [c.id, b.id, a.id, d.id]);
  await boss.post(`/undo/${back.body.undo.id}`);
  assert.deepEqual(await ids(), [d.id, a.id, c.id, b.id]);
  // 相簿：選好的直接放進去；和相簿那邊可以同名，也不會搬錯邊。
  const made = (await boss.post<{ album: { id: string; use?: string } }>("/centers/u1/albums", { title: "年會", use: "edm", ids: [a.id, b.id] })).body.album;
  assert.equal(made.use, "edm");
  assert.equal((await boss.post("/centers/u1/albums", { title: "年會" })).status, 200);
  const shot = await add("cover", 5);
  assert.equal((await boss.put("/centers/u1/photos/many", { ids: [shot.id], album: made.id })).status, 404, "相簿的照片不能搬進 EDM");
  assert.deepEqual((await later(w, "guest")).posters.filter((p) => p.album === made.id).map((p) => p.id), [b.id, a.id], "換了地方就照日期");
  // 限管理員：別人看不到，公開的網址打不開；管的人從另一個網址看得到；改回來原來的網址又可以用。
  // 剛改完的第一次可能還是舊的、背後更新：等更新好再看。
  const open = async (who: "guest" | "partner" | "president", url: string) => {
    w.env.MEMORY!.versionsAt = 0;
    await w.as(who).raw(url);
    await w.drain();
    return (await w.as(who).raw(url)).status;
  };
  assert.equal(await open("guest", a.pic.src), 200);
  assert.equal((await boss.put("/centers/u1/albums/" + made.id, { scope: "staff" })).status, 200);
  assert.deepEqual([...(await ids("partner"))].sort(), [c.id, d.id].sort());
  const own = (await later(w, "president")).posters.find((p) => p.id === a.id)!;
  assert.equal(own.scope, "staff");
  assert.deepEqual([await open("guest", a.pic.src), await open("guest", own.pic.src), await open("partner", own.pic.src), await open("president", own.pic.src)], [404, 404, 404, 200]);
  await boss.put("/centers/u1/albums/" + made.id, { scope: "all" });
  assert.equal(await open("guest", a.pic.src), 200);
});

test("相簿和照片一起選：一起改誰看得到、一起刪、相簿排順序，都可以復原；相簿裡不能再放相簿", async () => {
  const w = await world();
  const boss = w.as("president");
  const add = async (n: number) => (await send(w, "president", "POST", "/centers/u1/photos/cover", png(n))).body.photo as { id: string };
  const [a, b, c] = [await add(1), await add(2), await add(3)];
  const album = async (title: string, ids: string[] = []) => (await boss.post<{ album: { id: string } }>("/centers/u1/albums", { title, ids: ids.length ? ids : undefined })).body.album.id;
  const [one, two] = [await album("外賓", [a.id]), await album("聚餐")];
  const now = async () => {
    const d = await later(w, "president");
    return { albums: (d.albums ?? []).map((x) => [x.id, x.title, x.scope]), photos: new Map(d.photos.map((p) => [p.id, p])) };
  };
  const undo = (r: { body: { undo: { id: string } } }) => boss.post(`/undo/${r.body.undo.id}`);
  const many = (body: object) => boss.put<{ undo: { id: string }; n: number }>("/centers/u1/photos/many", body);

  const shut = await many({ ids: [b.id], albums: [one], scope: "members" });
  assert.equal(shut.body.n, 2);
  let d = await now();
  assert.deepEqual([d.photos.get(a.id)!.scope, d.photos.get(b.id)!.scope, d.photos.get(c.id)!.scope], ["members", "members", undefined], "相簿裡的那一張一起改");
  assert.equal(d.albums.find((x) => x[0] === one)![2], "members");
  await undo(shut);
  d = await now();
  assert.deepEqual([d.photos.get(a.id)!.scope, d.photos.get(b.id)!.scope, d.albums.find((x) => x[0] === one)![2]], [undefined, undefined, "all"]);

  assert.equal((await many({ albums: [one], album: two })).status, 400, "相簿裡不能再放相簿");
  assert.equal((await many({ ids: [b.id], albums: [one], title: "兩個" })).status, 400);
  assert.equal((await many({ albums: [one], title: "聚餐" })).status, 409);
  assert.equal((await many({ albums: [one], title: " " })).status, 400);
  assert.equal((await many({ albums: [one], title: "貴賓" })).status, 200);
  assert.equal((await many({ ids: [], albums: ["ca2"], scope: "staff" })).status, 404, "別的中心的動不到");

  const order = await boss.put<{ undo: { id: string } }>("/centers/u1/albums/order", { ids: [one, two] });
  assert.deepEqual((await now()).albums.map((x) => x[0]), [one, two]);
  await undo(order);
  assert.deepEqual((await now()).albums.map((x) => x[0]), [two, one]);

  const drop = await boss.post<{ undo: { id: string }; n: number }>("/centers/u1/photos/drop", { ids: [b.id], albums: [one] });
  assert.equal(drop.body.n, 2);
  d = await now();
  assert.deepEqual([d.albums.length, d.photos.has(b.id), d.photos.get(a.id)!.album], [1, false, undefined], "相簿裡的照片回到最外面");
  await undo(drop);
  d = await now();
  assert.deepEqual([d.albums.length, d.photos.has(b.id), d.photos.get(a.id)!.album], [2, true, one]);
  assert.equal((await w.as("sound").post("/centers/u2/photos/drop", { albums: ["ca2"] })).status, 403);
});
