/** 第九批（杜杜龍 2027-01-01）：很多張海報一起輪播、有完整版自動收進「分段」、影片只放附件、扭蛋連點送次數。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type AskBoard, type CenterPage, type CoursePage, type SeriesPage, type StudioCourse, type StudioDoc, type TapBoard, type TapGift, type TapMe, diff } from "../../../packages/shared/src/index.ts";
import { usedKeys } from "../src/domains/media/store.ts";
import { givePrizes } from "../src/domains/ask/tap-board.ts";
import { Job } from "../src/kernel/jobs.ts";
import { talk } from "./ask-world.ts";
import { speechWorld } from "./speech-world.ts";
import { courseRows } from "../dev/seed.ts";
import { type Client, world } from "./world.ts";

async function publish(as: Client, id: string, change: (d: StudioDoc) => void) {
  const { doc } = (await as.get<StudioCourse>(`/studio/courses/${id}`)).body;
  const next = structuredClone(doc);
  change(next);
  const r = await as.post(`/studio/courses/${id}/publish`, { edits: diff(doc, next) });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  return r.body.course as StudioCourse;
}
/** 換版本以後重新讀（測試裡直接改資料庫的時候）。 */
const fresh = <W extends { env: { MEMORY?: { notes: Map<string, unknown> } } }>(w: W) => Object.assign(w, { renew: async () => void w.env.MEMORY!.notes.clear() });
const key = (n: number) => `edm/c-night/poster${n}.jpg`;

test("海報很多張：課程頁先放橫式封面再接每一張；沒指定直式封面就用第一張；中心的封面、EDM 也都放；還在用的不會被當成沒人要", async () => {
  const w = fresh(await world());
  const s = w.as("super");
  w.one("INSERT OR REPLACE INTO art_shapes (image, shape) VALUES (?, 1.6)", key(3));
  const one = await publish(s, "c-class", (d) => void (d.course.posters = [key(1)]));
  assert.deepEqual([one.doc.course.edm, one.doc.course.posters], [key(1), []], "只有一張：它就是直式封面");
  assert.equal((await w.as("partner").get<CoursePage>("/courses/c-class")).body.reel, undefined, "一張不用輪播");
  await publish(s, "c-class", (d) => void Object.assign(d.course, { cover: "cover/c-class/wide.jpg", posters: [key(2), key(1), key(3), key(2)] }));
  await w.renew();
  const page = (await w.as("partner").get<CoursePage>("/courses/c-class")).body;
  assert.deepEqual(page.reel!.shots.map((x) => x.id), ["c-c-class-cover", "c-c-class-edm", "c-c-class-pposter2", "c-c-class-pposter3"]);
  assert.deepEqual(page.reel!.shots.map((x) => [x.pic.ratio, x.poster]), [[undefined, undefined], [0.71, true], [0.71, true], [1.6, true]]);
  assert.equal(page.reel!.shots[2]!.path, "/album/course/c-class/c-c-class-pposter2");
  assert.equal(page.reel!.show.fill, true);
  // 相簿裡打得開每一張（分享、下載用的是同一張）
  assert.equal((await w.as("partner").get(`/albums/shot/c-c-class-pposter3`)).status === 500, false);
  const center = (await w.as("partner").get<CenterPage>("/centers/u1")).body;
  assert.equal(center.posters.filter((x) => x.course?.id === "c-class").length, 3);
  assert.ok(center.reel.filter((x) => x.id.startsWith("c-c-class-")).every((x) => x.poster) && center.reel.some((x) => x.id === "c-c-class-pposter2"));
  const b = new Job({ ...w.env }, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5);
  assert.deepEqual([...(await usedKeys(b, [key(2), key(3), key(9)]))].sort(), [key(2), key(3)]);
});

test("系列也可以放很多張海報，系列頁一起輪播", async () => {
  const w = fresh(await world());
  const s = w.as("super");
  const was = (await s.get<{ ver: string }>("/studio/series/s-night")).body;
  const r = await s.put("/studio/series/s-night", { ver: was.ver, change: { posters: ["series/s-night/a.jpg", "series/s-night/b.jpg"] } });
  assert.equal(r.status, 200, JSON.stringify(r.body));
  await w.renew();
  const page = (await w.as("partner").get<SeriesPage>("/series/s-night")).body;
  assert.deepEqual(page.reel!.shots.filter((x) => x.poster).map((x) => x.id), ["s-s-night-edm", "s-s-night-pb"]);
});

test("標了完整版：還沒分區塊的自動收進「分段」，再發布一次不會多建一個；沒有完整版的不動", async () => {
  const w = fresh(await world());
  const s = w.as("super");
  const loose = (d: StudioDoc) => void (d.order = ["l-n1", "l-n2", "#bk-n1", "#bk-n2", "l-n3", "l-n4"]);
  assert.deepEqual((await publish(s, "c-night", loose)).doc.order.slice(0, 2), ["l-n1", "l-n2"], "沒有完整版：照他排的");
  const done = (await publish(s, "c-night", (d) => void (d.lessons["l-n4"]!.fullMark = true))).doc;
  const id = done.order[0]!.slice(1);
  assert.equal(done.blocks[id]!.title, "分段");
  assert.deepEqual(done.order, [`#${id}`, "l-n1", "l-n2", "#bk-n1", "#bk-n2", "l-n3", "l-n4"]);
  const again = (await publish(s, "c-night", (d) => void (d.order = ["l-n3", ...d.order.filter((x) => x !== "l-n3")]))).doc;
  assert.deepEqual(again.order, [`#${id}`, "l-n3", "l-n1", "l-n2", "#bk-n1", "#bk-n2", "l-n4"]);
  assert.equal(Object.values(again.blocks).filter((b) => b.title === "分段").length, 1);
});

test("影片只放附件：不算堂數和時數、不會當成接著看的那一支；課程頁有標記；放回來就照舊", async () => {
  const w = fresh(await world());
  const s = w.as("super");
  const had = (await w.as("partner").get<CoursePage>("/courses/c-night")).body;
  await publish(s, "c-night", (d) => void (d.lessons[had.now ?? "l-n1"]!.asFile = true));
  await w.renew();
  const now = (await w.as("partner").get<CoursePage>("/courses/c-night")).body;
  assert.equal(now.card.lessons, had.card.lessons - 1);
  assert.ok(now.card.minutes < had.card.minutes);
  assert.notEqual(now.now, had.now);
  assert.deepEqual(now.lessons.filter((l) => l.asFile).map((l) => l.id), [had.now ?? "l-n1"]);
  await publish(s, "c-night", (d) => void (d.lessons[had.now ?? "l-n1"]!.asFile = false));
  await w.renew();
  assert.equal((await w.as("partner").get<CoursePage>("/courses/c-night")).body.card.lessons, had.card.lessons);
});

test("扭蛋連點：滿 20 下送一次；同一次不能領兩回、太快的不算、每天有上限；後台關掉就不送", async () => {
  const w = await speechWorld({ claude: () => "看不懂" });
  await talk(w, "l-n1", 31);
  await w.renew();
  const p = w.as("partner2");
  const board = async () => (await p.get<AskBoard>("/ask/person/p1")).body;
  const first = await board();
  assert.deepEqual([first.eggs, first.taps], [25, { per: 20, gap: 1, boom: 5, give: 1, rest: 3 }]);
  const back = (ms: number) => w.one("UPDATE ask_taps SET at_ms = at_ms - ?", ms);
  const start = async () => (await p.post<TapGift>("/ask/taps", { start: true })).body.run;
  const claim = (run: string, step: number) => p.post<TapGift>("/ask/taps", { run, step });
  let run = await start();
  assert.equal((await claim(run, 1)).body.got, 0, "一瞬間點完二十下：不是手點的");
  run = await start();
  back(5000);
  assert.deepEqual((await claim(run, 1)).body, { run, got: 1, rest: 2 });
  assert.equal((await claim(run, 1)).status, 409, "同一次再領");
  assert.equal((await claim(run, 3)).status, 409, "跳過一次");
  assert.equal((await board()).left.left, first.left.left! + 1);
  back(5000);
  assert.equal((await claim(run, 2)).body.got, 1);
  back(600_000);
  assert.equal((await claim(run, 3)).body.got, 0, "隔太久就不是連續點");
  run = await start();
  back(5000);
  assert.deepEqual((await claim(run, 1)).body, { run, got: 1, rest: 0 });
  back(5000);
  assert.equal((await claim(run, 2)).body.got, 0, "今天送滿了");
  assert.equal((await board()).taps!.rest, 0);
  assert.equal((await w.as("guest").post("/ask/taps", { start: true })).status, 401);
  assert.equal((await w.as("super").put("/admin/settings/ask", { change: { tapGift: false } })).status, 200);
  await w.renew();
  assert.equal((await p.post("/ask/taps", { start: true })).status, 409);
});

test("扭蛋連點排行榜：每週一重新開始；比手指快的不算；點過的都上榜；前三名送問 AI 次數，只送一次；後台可以關、可以改列幾名", async () => {
  const w = fresh(await world());
  const [a, b] = [w.as("partner"), w.as("partner2")];
  const add = (p: typeof a, n: unknown, best: unknown = n) => p.post<TapMe>("/tap-board", { n, best });
  const look = async (p: typeof a) => (await p.get<TapBoard>("/tap-board")).body;
  const later = (ms: number) => w.env.DB.prepare("UPDATE ask_tap_weeks SET at = strftime('%Y-%m-%dT%H:%M:%fZ', at, ?)").bind(`-${ms / 1000} seconds`).run();
  assert.deepEqual(await look(a), { on: true, rows: [], last: [], me: { n: 0, best: 0, place: 0, gap: 0 }, top: 10, prizes: [10, 5, 3], won: null });
  assert.deepEqual((await add(a, 50, 30)).body, { n: 50, best: 30, place: 1, gap: 0 });
  assert.equal((await add(a, 500)).body.n <= 70, true, "一瞬間又五百下：不是手點的");
  for (const bad of [-5, 1.5, "abc", null]) assert.equal((await add(b, bad)).body.n, 0);
  assert.equal((await add(b, 9999, 9999)).body.n, 600, "一次最多算這麼多");
  await later(60_000);
  const me = (await add(a, 100, 100)).body;
  assert.deepEqual([me.place, me.gap], [2, 600 - me.n]);
  let d = await look(a);
  assert.deepEqual(d.rows.map((x) => [x.place, x.n, x.me]), [[1, 600, false], [2, me.n, true]]);
  // 換了一週：從零開始，上週的前三名另外列。
  await w.env.DB.prepare("UPDATE ask_tap_weeks SET week = date(week, '-7 days')").run();
  d = await look(a);
  assert.deepEqual([d.rows.length, d.last.map((x) => x.place), d.me.n], [0, [1, 2], 0]);
  // 星期一自動送：第一名 10 次、第二名 5 次；再跑一次不會多送。
  const gifts = () => w.env.DB.raw.prepare("SELECT member_id AS id, n FROM ai_gifts ORDER BY n DESC").all().map((x) => ({ ...x }));
  assert.deepEqual(gifts(), []);
  for (let i = 0; i < 2; i++) await givePrizes(new Job({ ...w.env }, w.exec, { roster: w.roster, id: w.id }, "test", 1, 5));
  assert.deepEqual(gifts(), [{ id: "partner2", n: 10 }, { id: "partner", n: 5 }]);
  d = await look(a);
  assert.deepEqual([d.last.map((x) => x.prize), d.won], [[10, 5], { place: 2, n: 5 }]);
  assert.equal((await look(b)).won!.n, 10);
  assert.equal((await w.as("guest").get("/tap-board")).status, 401);
  await w.as("super").put("/admin/settings/ask", { change: { tapRank: false } });
  await w.renew();
  assert.equal((await look(a)).on, false);
  assert.equal((await add(a, 5)).status, 409);
});

test("放在附件的影片、聲音：可以設誰能下載、誰能打開外部連結；不能的說原因，網址也不給；網頁直接擋也擋得住", async () => {
  const w = fresh(await world());
  const s = w.as("super");
  await w.env.DB.batch(courseRows(w.env.DB, { id: "c-own", no: 90, title: "附件", kind: "list", series: "s-new", url: "own", lessons: [{ id: "l-snd", title: "有聲書", media: "r2:audio/demo.mp3", seconds: 900 }, { id: "l-yt", title: "影片", media: "yt:DEMOown0001", seconds: 900 }] }));
  await w.env.MEDIA.put("audio/demo.mp3", "demo", { httpMetadata: { contentType: "audio/mpeg" } });
  await w.renew();
  const rule = (save: "guest" | "none") => publish(s, "c-own", (d) => void Object.values(d.lessons).forEach((l) => Object.assign(l, { asFile: true, save })));
  const own = async (who: string) => Object.fromEntries((await w.as(who).get<CoursePage>("/courses/c-own")).body.lessons.map((l) => [l.id, l.own!]));
  await rule("guest");
  await w.renew();
  let x = await own("partner");
  assert.deepEqual([x["l-snd"]!.kind, x["l-snd"]!.gate], ["save", undefined]);
  assert.equal(x["l-yt"]!.kind, "open");
  assert.match(x["l-yt"]!.url!, /DEMOown0001/);
  const got = await w.as("partner").post<{ url: string }>("/lessons/l-snd/save", {});
  assert.equal(got.status, 200, JSON.stringify(got.body));
  assert.equal((await w.as("partner").post("/lessons/l-yt/save", {})).status, 404, "外面的影片沒有檔案");
  await rule("none");
  await w.renew();
  x = await own("partner");
  assert.ok(x["l-snd"]!.gate && x["l-yt"]!.gate);
  assert.equal(x["l-yt"]!.url, undefined, "不能打開的，網址不可以給");
  assert.equal((await w.as("partner").post("/lessons/l-snd/save", {})).status, 403);
  // 放回列表：就是一般的教材，不給下載。
  await publish(s, "c-own", (d) => void Object.values(d.lessons).forEach((l) => Object.assign(l, { asFile: false, save: "guest" })));
  await w.renew();
  assert.equal((await own("partner"))["l-snd"], undefined);
  assert.equal((await w.as("partner").post("/lessons/l-snd/save", {})).status, 404);
});
