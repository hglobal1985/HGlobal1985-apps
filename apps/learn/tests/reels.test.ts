/** 短影音的伺服器：第一批、下一批、三個分頁、開場短影音、分享網址、行為紀錄、成效。 */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import { type Reel, type ReelFeed, type ReelInsert, reelPath, SEEN_COOKIE, type StageEvent, seeded, seenMark, smoothLines, twDay } from "../src/shared.ts";
import { atOf, dayClip, freshClip, quickClip } from "../src/domains/reels/pass.ts";
import { hedge, lens, patience } from "../src/domains/reels/frames.ts";
import { reelReport } from "../src/domains/reels/report.ts";
import { slotsOf } from "../src/domains/reels/weave.ts";
import { apartVideos, type Clip, pickClips, sameVideo } from "../src/domains/reels/clips.ts";
import { readLine, writeLine } from "../src/domains/reels/cursor.ts";
import { Job } from "../src/kernel/jobs.ts";
import { courseRows } from "../dev/seed.ts";
import { type World, world } from "./world.ts";

/** 洗牌用固定的亂數、時間停在同一刻：不會剛好洗到少見的順序、剛好跨過半夜就失敗。 */
const dice = Math.random;
test.beforeEach(() => {
  mock.timers.enable({ apis: ["Date"], now: Date.parse("2026-12-25T04:00:00Z") });
  Math.random = seeded(20_261_225);
});
test.afterEach(() => {
  mock.timers.reset();
  Math.random = dice;
});

const isReel = (x: unknown): x is Reel => !!x && !(x as { insert?: boolean }).insert;
const reels = (f: ReelFeed) => f.items.filter(isReel);
const feed = async (w: World, who: string, q = "tab=for", headers = {}) => (await w.as(who).get<ReelFeed>(`/reels/feed?${q}`, headers)).body;
/** 一直往下滑，滑到 n 支。 */
async function slide(w: World, who: string, n: number, q = "tab=for") {
  let f = await feed(w, who, q);
  const all = [...f.items];
  while (all.filter(isReel).length < n && f.cursor) {
    f = await feed(w, who, `cursor=${encodeURIComponent(f.cursor)}`);
    all.push(...f.items);
  }
  return all;
}
const clip = (w: World, id: string, kind: string, target: string, more = "") =>
  w.env.DB.raw.exec(`INSERT INTO clips (id, kind, target_id, pos, title, file_key, cover_key, seconds, width, height, hidden, created_at, updated_at) VALUES ('${id}', '${kind}', '${target}', 1, '開場 ${id}', 'clip/${id}.mp4', 'clip/${id}.webp', 50, 720, 1280, ${more || 0}, '', '')`);
/** 多放幾門課進去（一門兩支影片），看得出來有沒有排散。 */
async function more(w: World, n: number, seriesOf = (i: number): string => (i % 2 ? "s-good" : "s-new")) {
  for (let i = 0; i < n; i++) {
    const lessons = [1, 2].map((k) => ({ id: `m${i}-${k}`, title: `多的影片 ${i}-${k}`, media: `yt:more${i}v${k}`, seconds: 600 }));
    await w.env.DB.batch(courseRows(w.env.DB, { id: `m${i}`, no: 100 + i, title: `多的課 ${i}`, kind: "list", series: seriesOf(i), url: `m${i}`, lessons }));
  }
  await changed(w);
}
/**
 * 直接改了資料庫：等新的課程目錄真的換上去。伺服器是先給舊的、在背後重算；不等的話，
 * 電腦忙的時候下一次問到的還是舊的那幾門課（全部測試一起跑時偶爾失敗就是這樣來的）。
 */
async function changed(w: World) {
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await feed(w, "guest");
  await w.drain();
}
const secret = { env: { MEDIA_URL_SECRET: "test-key" } };
const send = (w: World, who: string, events: Partial<StageEvent>[], headers = {}) => w.as(who).post("/reels/events", { events: events.map((e) => ({ target: { kind: "play", id: "x" }, sec: 0, at: 0, ...e })) }, headers);

test("第一批：每一種身分只看得到自己可以看的；數字、頭像、連結都齊全；一直滑不會停", async () => {
  const w = await world();
  const f = await feed(w, "partner");
  assert.equal(f.tab, "for");
  assert.equal(f.loops, 1);
  const all = (await slide(w, "partner", 60)).filter(isReel);
  const ids = new Set(all.map((r) => r.lessonId));
  for (const id of ["l-n1", "l-b1", "l-h1", "l-s1"]) assert.ok(ids.has(id), id);
  for (const id of ["l-k1", "l-o1", "l-a1", "l-n4"]) assert.ok(!ids.has(id), `${id}：私密連結、下架、沒有影片的不出現`);
  assert.equal(new Set(all.map((r) => r.id)).size, all.length, "每一則的編號不重複");
  const n1 = all.find((r) => r.lessonId === "l-n1")!;
  assert.deepEqual([n1.title, n1.courseTitle, n1.owner.kind, n1.owner.id, n1.href.startsWith("/"), n1.source.type, n1.target.kind], ["從一個決定開始", "成功之夜 2026", "series", "s-night", true, "yt", "play"]);
  assert.equal(n1.end - n1.start, 50);
  const guest = new Set((await slide(w, "guest", 40)).filter(isReel).map((r) => r.lessonId));
  for (const id of ["l-n1", "l-new1", "l-h1", "l-b1"]) assert.ok(!guest.has(id), `${id}：訪客看不到的系列、品牌`);
  assert.ok(guest.has("l-s1") && guest.has("l-g1"));
  assert.deepEqual((await slide(w, "consumer", 40)).filter(isReel).filter((r) => r.owner.id === "s-night"), []);
});

test("看過的排到後面；喜歡的系列多一點；訂閱的分頁只放那些", async () => {
  const w = await world();
  await more(w, 40);
  const first = reels(await feed(w, "partner"));
  await send(w, "partner", first.map((r) => ({ reel: r.id, kind: "show", sec: 5 })));
  await w.drain();
  const next = reels(await feed(w, "partner"));
  const seen = new Set(first.map((r) => r.lessonId));
  // 示範資料裡中心和品牌只有三支，看完了只好重播；寰宇課程那麼多支就不可以。
  assert.deepEqual(next.filter((r) => seen.has(r.lessonId) && !["l-class1", "l-inv1", "l-b1"].includes(r.lessonId!)).map((r) => r.lessonId), []);
  assert.deepEqual((await feed(w, "partner", "tab=subs")).items, []);
  await w.as("partner").post("/follow", { kind: "series", id: "s-short", on: true });
  assert.ok((await slide(w, "partner", 12, "tab=subs")).filter(isReel).every((r) => r.owner.id === "s-short" && r.owner.subscribed));
});

test("營養、美容、高科技：照後台寫的詞挑，看不到的照樣不出現；以前的「中心」分頁改給推薦", async () => {
  const w = await world();
  const cat = (await w.as("super").get("/admin/reel-topics?words=")).body;
  assert.deepEqual(cat, { n: 0, eg: [] });
  // 示範品牌的影片名稱沒有這些詞，靠品牌的名字找得到。
  const brand = w.one("SELECT b.name FROM brands b JOIN course_brands x ON x.brand_id = b.id JOIN lessons l ON l.course_id = x.course_id WHERE l.id = 'l-b1'").name as string;
  const was = (await w.as("super").get("/admin/settings/reels-settings")).body;
  const topics = { ...was.value.topics, tech: [brand, "從一個決定"] };
  assert.equal((await w.as("super").put("/admin/settings/reels-settings", { change: { ...was.value, topics }, ver: was.ver })).status, 200);
  w.env.MEMORY!.versionsAt = 0;
  assert.ok((await w.as("super").get(`/admin/reel-topics?words=${encodeURIComponent(topics.tech.join(","))}`)).body.n >= 2);
  const tech = await feed(w, "partner", "tab=tech");
  assert.equal(tech.tab, "tech");
  const got = new Set((await slide(w, "partner", 12, "tab=tech")).filter(isReel).map((r) => r.lessonId));
  assert.ok(got.has("l-b1") && got.has("l-n1"), [...got].join());
  assert.ok(!got.has("l-s1") && !got.has("l-h1"), "不是這一類的不可以混進來");
  // 訪客看不到品牌和那個系列：空的，不可以拿別的湊。
  const no = await feed(w, "guest", "tab=tech");
  assert.deepEqual([no.items.filter(isReel), no.cursor], [[], null]);
  assert.equal((await feed(w, "partner", "tab=center")).tab, "for");
  assert.equal((await w.as("partner").get("/admin/reel-topics?words=a")).status, 403);
});

test("上面那一排：順序和要不要顯示照後台；推薦關不掉；關掉的那一類改給推薦，看到一半的還能往下滑", async () => {
  const w = await world();
  const first = await feed(w, "partner", "tab=subs");
  assert.deepEqual([first.tab, first.tabs], ["subs", ["demo", "biz", "subs", "for", "give", "food", "beauty", "tech", "home", "cook"]]);
  const more = await feed(w, "partner");
  const was = (await w.as("super").get("/admin/settings/reels-settings")).body;
  const tabs = [{ key: "cook", on: true }, { key: "for", on: false }, { key: "subs", on: false }, { key: "不存在", on: true }, { key: "cook", on: false }];
  assert.equal((await w.as("super").put("/admin/settings/reels-settings", { change: { ...was.value, tabs }, ver: was.ver })).status, 200);
  w.env.MEMORY!.versionsAt = 0;
  const now = await feed(w, "partner", "tab=subs");
  assert.deepEqual([now.tab, now.tabs], ["for", ["cook", "for", "demo", "biz", "give", "food", "beauty", "tech", "home"]], "沒寫到的補在後面");
  assert.equal((await feed(w, "partner", `cursor=${more.cursor}`)).tab, "for");
});

test("訪客看過的記在他的手機：下次打開先給沒看過的", async () => {
  const w = await world();
  await more(w, 30);
  const first = reels(await feed(w, "guest"));
  const cookie = { cookie: `${SEEN_COOKIE}=${first.map((r) => seenMark(r.id)).join("")}` };
  for (let i = 0; i < 5; i++) {
    const next = reels(await feed(w, "guest", "tab=for", cookie)).map((r) => r.lessonId);
    // 示範資料裡公益只有一支（l-g1），輪到公益就只好重播它。
    assert.deepEqual(next.filter((id) => id !== "l-g1" && first.some((r) => r.lessonId === id)), []);
  }
  assert.equal(seenMark("abc~2"), seenMark("abc"), "第二輪的也算同一支");
});

test("開場短影音：排在最前面、先不同的大卡、沒看過的先、都看過了從最久以前看的再播；看不到的、收起來的不放", async () => {
  const w = await world({ env: { MUX_SIGNING_KEY_ID: "", MUX_SIGNING_PRIVATE_KEY: "" } as never });
  assert.equal(reels(await feed(w, "guest"))[0]!.kind, "lesson");
  for (const n of [1, 2, 3]) clip(w, `s${n}`, "series", "s-short");
  clip(w, "g1", "series", "s-good");
  clip(w, "g2", "series", "s-good", "1");
  clip(w, "n1", "series", "s-night");
  await changed(w);
  const ids = async (cookie: string, q = "tab=for") => reels(await feed(w, "guest", q, { cookie })).map((r) => (r.kind === "clip" ? r.target.id : "影片"));
  for (let i = 0; i < 12; i++) {
    const f = reels(await feed(w, "guest"));
    const clips = f.slice(0, 4);
    assert.deepEqual(clips.map((r) => r.target.id).sort(), ["g1", "s1", "s2", "s3"], "只有兩張大卡看得到，有幾支放幾支");
    assert.equal(clips.slice(0, 2).some((r) => r.target.id === "g1"), true, "前兩支是不同的大卡");
    assert.ok(clips.every((r) => r.source.type === "mp4" && r.poster && r.end === 50));
    assert.equal(f[4]!.kind, "lesson", "後面照舊接推薦");
    // 手機記得最近看過的（最近的在前面）：沒看過的先，看過的排後面、越久以前看的越前面。
    const next = await ids("hg_clip=s2.s1");
    assert.deepEqual([next.slice(0, 2).sort(), next.slice(2, 5)], [["g1", "s3"], ["s1", "s2", "影片"]]);
    assert.deepEqual((await ids("hg_clip=s3.g1.s2.s1")).slice(0, 5), ["s1", "s2", "g1", "s3", "影片"], "都看過了：從最久以前看的開始");
  }
  assert.deepEqual((await ids("hg_clip=s3.g1.s2.s1", "tab=for&keep=1")).filter((x) => x !== "影片").length, 4);
  const open = reels(await feed(w, "guest", `tab=for&open=${encodeURIComponent("https://learn.test/reel/s2")}`)).filter((r) => r.kind === "clip").map((r) => r.target.id);
  assert.deepEqual([open[0], [...open].sort()], ["s2", ["g1", "s1", "s2", "s3"]], "別人分享的那一支在最前面，後面不會再出現一次");
});

test("開場短影音：預設先播 10 支，後台可以改成 0～10；看過一輪還有新的就先放新的；很少輪到的大卡也找得到", async () => {
  const w = await world();
  // 看得到的影片有四百多支、分在兩百個系列，一輪只排一百多支：公益只有一支影片，常常排不到。
  for (let i = 0; i < 200; i++) w.env.DB.raw.exec(`INSERT INTO series (id, name, created_at, updated_at) VALUES ('sx${i}', '多的系列 ${i}', '', '')`);
  await more(w, 200, (i) => `sx${i}`);
  for (let n = 1; n <= 6; n++) clip(w, `s${n}`, "series", "s-short");
  for (let n = 1; n <= 7; n++) clip(w, `g${n}`, "series", "s-good");
  await changed(w);
  const first = async (cookie = "") => {
    const list = reels(await feed(w, "guest", "tab=for", cookie ? { cookie } : {}));
    const n = list.findIndex((r) => r.kind !== "clip");
    return list.slice(0, n < 0 ? list.length : n).map((r) => r.target.id);
  };
  for (let i = 0; i < 8; i++) {
    const a = await first();
    assert.deepEqual([a.length, new Set(a).size, new Set(a.slice(0, 2).map((x) => x[0])).size], [10, 10, 2], a.join());
    assert.equal(a.filter((x) => x[0] === "s").length >= 4 && a.filter((x) => x[0] === "g").length >= 4, true, "兩張大卡輪流");
    const b = await first(`hg_clip=${[...a].reverse().join(".")}`);
    const left = [..."123456"].map((n) => `s${n}`).concat([..."1234567"].map((n) => `g${n}`)).filter((x) => !a.includes(x));
    assert.deepEqual([b.slice(0, 3).sort(), b.slice(3)], [left.sort(), a.slice(0, 7)], "沒看過的三支先，再從最久以前看的開始");
  }
  for (const n of [0, 3, 10]) {
    assert.equal((await w.as("super").put("/admin/settings/reels-settings", { change: { openers: n } })).status, 200);
    await changed(w);
    assert.equal((await first()).length, n);
  }
  await w.as("super").put("/admin/settings/reels-settings", { change: { openers: 30 } });
  await changed(w);
  assert.equal((await first()).length, 10, "最多 10 支");
});

test("同一支影片的兩段：不連著播；怎麼排都會連著就先只放一段", () => {
  /** a1、a2 是 a 這支影片的兩段；沒有寫從哪支影片來的都不一樣。 */
  const of = (list: string) => list.split(" ").filter(Boolean).map((id): Clip => ({ id, kind: "series", target: "s", title: "", file: "", cover: null, seconds: 50, w: 0, h: 0, from: /\d/.test(id) ? id[0]! : "" }));
  const run = (list: string) => apartVideos(of(list)).map((x) => x.id).join(" ");
  assert.equal(run("a1 b1 a2 b2"), "a1 b1 a2 b2", "本來就沒有連著：不動");
  assert.equal(run("a1 a2 b1 c1"), "a1 b1 a2 c1");
  assert.equal(run("b1 c1 a1 a2"), "a2 b1 c1 a1", "後面沒有別支了：放到前面的空位");
  assert.equal(run("a1 a2"), "a1", "只有這一支影片：另一段下次再出");
  assert.equal(run("x y"), "x y", "不知道從哪支影片來的，當成不同支");
  assert.equal(run(""), "");
  const [a, b] = of("a1 a2") as [Clip, Clip];
  assert.deepEqual([sameVideo(a, b), sameVideo(a, { ...b, target: "t" })], [true, false], "別張大卡剛好同檔名的不算");
});

test("挑開場短影音：只剩一支影片沒看過時，第二支換別支，不會少放", () => {
  const of = (id: string): Clip => ({ id, kind: "series", target: "s", title: "", file: "", cover: null, seconds: 50, w: 0, h: 0, from: id[0]! });
  const order = [{ series: "s", brands: [], l: {} }] as unknown as Parameters<typeof pickClips>[1];
  for (let i = 0; i < 20; i++) {
    const got = pickClips(["a1", "a2", "b1", "b2"].map(of), order, 2, { rand: Math.random, seen: new Set(["clip:b1"]), last: ["b2"] });
    assert.deepEqual([got[0]!.from, got[1]!.from], ["a", "b"]);
  }
});

test("開場短影音：一支影片放了兩段，同一次盡量只出現一段；不夠 10 支才放第二段，而且不連著", async () => {
  const w = await world();
  /** 一支影片放兩段：v1a、v1b。 */
  const video = (n: number, card: string) => ["a", "b"].forEach((p, i) => {
    clip(w, `v${n}${p}`, "series", card);
    w.env.DB.raw.exec(`UPDATE clips SET source = '影片 ${n}.mp4（從 ${i + 1}:12 開始）' WHERE id = 'v${n}${p}'`);
  });
  const first = async (q = "tab=for") => reels(await feed(w, "guest", q)).filter((r) => r.kind === "clip").map((r) => r.target.id);
  const near = (list: string[]) => list.some((x, i) => i > 0 && x.slice(0, -1) === list[i - 1]!.slice(0, -1));
  video(1, "s-short");
  await changed(w);
  assert.equal((await first()).length, 1, "只有一支影片：兩段會連著，先放一段");
  for (const n of [2, 3]) video(n, "s-short");
  for (const n of [4, 5]) video(n, "s-good");
  await changed(w);
  for (let i = 0; i < 20; i++) {
    const list = await first();
    assert.deepEqual([list.length, near(list), new Set(list.slice(0, 5).map((x) => x.slice(0, 2))).size], [10, false, 5], `先五支不同的影片：${list.join()}`);
  }
  for (const n of [6, 7, 8, 9, 10, 11]) video(n, n % 2 ? "s-short" : "s-good");
  await changed(w);
  for (let i = 0; i < 20; i++) {
    const list = await first();
    assert.equal(new Set(list.map((x) => x.slice(0, -1))).size, 10, `十支都是不同的影片：${list.join()}`);
  }
  const open = await first(`tab=for&open=${encodeURIComponent("https://learn.test/reel/v3a")}`);
  assert.deepEqual([open[0], open.includes("v3b"), open.length], ["v3a", false, 11], "別人分享的那一支，另一段留到下次");
});

test("打開別人分享的：密碼對就播那一段；不對、下架、舊代碼都說清楚；每一種舊網址都認得", async () => {
  // 已經分享出去的網址靠這個算法：同一把鑰匙，算出來的一定要和以前一樣。
  assert.deepEqual([await atOf(secret.env as never, "l1", 300), await atOf(secret.env as never, "l1", 2083)], ["300-wnu", "2083-rvy"]);
  assert.deepEqual(dayClip({ id: "l1", start: null, end: null, minutes: 31, media: null }, 50, Date.parse("2026-12-25T04:00:00Z")), { start: 518, end: 568 });
  const w = await world(secret);
  const at = await atOf(w.env as never, "l-n1", 300);
  const open = async (path: string, who = "guest") => feed(w, who, `tab=for&open=${encodeURIComponent(`https://learn.test${path}`)}`);
  const page = "/night/2026";
  const ok = await open(`/reel${page}/1?at=${at}`, "partner");
  assert.equal(ok.lost, undefined);
  assert.deepEqual([reels(ok)[0]!.lessonId, reels(ok)[0]!.start, reels(ok)[0]!.end, reels(ok)[0]!.at], ["l-n1", 300, 350, at]);
  assert.equal(new Set(reels(ok).map((r) => r.id)).size, reels(ok).length, "後面不再放同一支");
  assert.equal(reels(await open(`/reel${page}?lesson=l-n1&at=${at}`))[0]!.start, 300);
  assert.equal(reels(await open(`/?rp=${page.slice(1)}/1&at=${at}`))[0]!.start, 300);
  assert.equal(reels(await open(`/?reel=l-n1&at=${at}`))[0]!.start, 300);
  const day = dayClip({ id: "l-n1", start: null, end: null, minutes: 31, media: { seconds: 1860 } }, 50, Date.now()).start;
  assert.equal(reels(await open(`/reel${page}/1`))[0]!.start, day, "沒寫密碼的舊網址：播今天那一段");
  assert.equal((await open(`/reel${page}/1?at=301-${at.slice(-3)}`)).lost, "這個短影音連結不正確");
  assert.ok(reels(await open(`/reel${page}/1?at=301-abc`)).length > 1, "打不開也有別的可以看");
  assert.equal((await open("/reel/013/999/9?at=1-abc")).lost, "這支影片已經刪除或移除");
  w.env.DB.raw.exec("INSERT INTO reel_codes (code, lesson_id, start, at) VALUES ('abc123', 'l-n1', 120, '')");
  assert.equal(reels(await open("/reel/abc123"))[0]!.start, 120);
  assert.equal(reels(await open("/?c=abc123"))[0]!.start, 120);
  assert.equal((await open("/reel/nothere")).lost, "這個短影音連結已經失效");
});

test("每次打開，同一支 YouTube 播的都是不一樣的一段；剛打開的第一支從開頭播，其他從中間，另外帶一段開頭的備用", async () => {
  const w = await world(secret);
  await more(w, 6);
  const starts = new Map<string, Set<number>>();
  for (let i = 0; i < 12; i++) {
    const all = reels(await feed(w, "guest"));
    assert.ok(all[0]!.start < 40 && !all[0]!.quick, "第一支馬上就能播");
    for (const r of all.slice(1).filter((x) => x.lessonId!.startsWith("m"))) {
      assert.ok(r.start >= 40 && r.end - r.start === 50 && r.end <= 600, "從中間播");
      assert.ok(r.quick!.start >= 5 && r.quick!.start < 34 && r.quick!.end - r.quick!.start === 50 && r.quick!.at.startsWith(`${r.quick!.start}-`));
      starts.set(r.lessonId!, (starts.get(r.lessonId!) ?? new Set()).add(r.start));
    }
  }
  assert.ok([...starts.values()].filter((s) => s.size > 1).length > starts.size / 2, "同一支每次不一樣");
  // 分享出去的就是他正在看的那一段；備用的那一段也分享得出去。
  const r = reels(await feed(w, "guest")).find((x) => x.quick)!;
  for (const x of [r, { ...r, ...r.quick! }]) {
    const f = reels(await feed(w, "guest", `tab=for&open=${encodeURIComponent(`https://learn.test${reelPath(x)}`)}`))[0]!;
    assert.deepEqual([f.lessonId, f.start, f.quick], [r.lessonId, x.start, undefined]);
  }
  const long = { id: "l1", start: null, end: null, minutes: 31, media: { seconds: 1860 } };
  assert.deepEqual([freshClip(long, 50, 0), freshClip(long, 50, 1).end <= 1860], [{ start: 40, end: 90 }, true]);
  assert.deepEqual(freshClip({ ...long, start: 600, end: 640 }, 50, 0.5), { start: 600, end: 640 }, "比一段短的整段播");
  assert.equal(quickClip({ ...long, start: 600 }, 50, 0), null, "從影片中間切出來的教材沒有開頭那一段");
});
test("分享出去的網址：打開就是同一支、同一段；開場短影音也有自己的網址", async () => {
  const w = await world({ env: { ...secret.env, MUX_SIGNING_KEY_ID: "", MUX_SIGNING_PRIVATE_KEY: "" } as never });
  clip(w, "g1", "series", "s-good");
  await changed(w);
  const list = reels(await feed(w, "partner"));
  assert.ok(list.some((r) => r.kind === "clip") && list.some((r) => r.kind === "lesson"));
  for (const r of list) {
    const path = reelPath(r);
    const f = await feed(w, "partner", `tab=for&open=${encodeURIComponent(`https://learn.test${path}`)}`);
    const got = reels(f)[0]!;
    assert.deepEqual([f.lost, got.target, got.start, got.end], [undefined, r.target, r.start, r.end], path);
  }
});

test("猜密碼：同一個網路錯二十次停十分鐘（對的也擋），今天那一段照常，別的網路不受影響", async () => {
  const w = await world(secret);
  const page = "/night/2026";
  const at = await atOf(w.env as never, "l-n1", 300);
  const open = (a: string, ip: string) => feed(w, "guest", `tab=for&open=${encodeURIComponent(`/reel${page}/1?at=${a}`)}`, { "cf-connecting-ip": ip });
  for (let i = 0; i < 20; i++) await open(`${400 + i}-zzz`, "1.1.1.1");
  assert.equal((await open(at, "1.1.1.1")).lost, "連結打錯太多次，請 10 分鐘後再試");
  assert.equal((await open(at, "2.2.2.2")).lost, undefined);
  const day = dayClip({ id: "l-n1", start: null, end: null, minutes: 31, media: { seconds: 1860 } }, 50, Date.now()).start;
  assert.equal((await open(await atOf(w.env as never, "l-n1", day), "1.1.1.1")).lost, undefined);
});

test("穿插：課表與活動、為你推薦、訪客的邀請頁不會兩頁連在一起，一批一批給也接得上", async () => {
  const s = slotsOf({ edmEvery: 8, picksEvery: 16, promoEvery: 10 }, true, 40);
  assert.deepEqual([...s], [[8, "posters"], [10, "promo"], [16, "posters"], [17, "picks"], [20, "promo"], [24, "posters"], [30, "promo"], [32, "posters"], [33, "picks"], [40, "posters"]]);
  assert.deepEqual([...slotsOf({ edmEvery: 8, picksEvery: 0, promoEvery: 10 }, false, 20)], [[8, "posters"], [16, "posters"]], "會員沒有邀請頁");
  const w = await world();
  w.env.DB.raw.exec(`INSERT INTO center_schedules (unit_id, ym, pic_key, ver, at) VALUES ('u1', '${twDay().slice(0, 7)}', 'schedule/a.webp', 1, ''), ('u2', '${twDay().slice(0, 7)}', 'schedule/b.webp', 1, '')`);
  w.env.DB.raw.exec("UPDATE courses SET cover_key = 'cover/' || id || '.webp'"); // 沒有圖的不放進「為你推薦」
  await changed(w);
  const all = await slide(w, "guest", 34);
  const at = all.flatMap((x, i) => ("insert" in x ? [{ x: x as ReelInsert, n: all.slice(0, i).filter(isReel).length }] : []));
  assert.deepEqual(at.slice(0, 5).map(({ x, n }) => [x.kind, n]), [["grid", 8], ["promo", 10], ["grid", 16], ["grid", 17], ["promo", 20]]);
  const month = at[0]!.x as Extract<ReelInsert, { kind: "grid" }>;
  assert.ok(month.cards[0]!.title.includes("示範") && month.cards[0]!.image2 && month.cards[0]!.zoom, "第一格是兩個中心的課表");
  const picks = at[3]!.x as Extract<ReelInsert, { kind: "grid" }>;
  assert.ok(picks.cards.length >= 2 && picks.cards.every((c) => c.href.startsWith("/") && !c.zoom));
});

test("四格只放直的海報、不放影片清單；每一個分類都有四格，只放海報上的字和那一類有關的；訂閱只放訂閱的", async () => {
  const w = await world();
  const db = w.env.DB.raw;
  const was = (await w.as("super").get("/admin/settings/reels-settings")).body;
  assert.equal((await w.as("super").put("/admin/settings/reels-settings", { change: { ...was.value, edmEvery: 2, picksEvery: 3, promoEvery: 0, openers: 0, edmUndated: true, topics: { ...was.value.topics, food: ["營養", "決定"], beauty: ["美容", "決定"], home: ["日用品", "開始"] } }, ver: was.ver })).status, 200);
  db.exec("UPDATE courses SET edm_key = NULL, cover_key = 'cover/' || id || '.webp'; UPDATE series SET edm_key = NULL");
  const ids = w.all<{ id: string }>("SELECT c.id FROM courses c WHERE c.status = 'published' AND c.kind <> 'list' ORDER BY c.series_id IS NULL, c.id").map((r) => r.id);
  db.exec(`UPDATE courses SET edm_key = 'edm/' || id || '.webp' WHERE id IN ('${ids[0]}', '${ids[1]}')`);
  db.exec(`INSERT INTO art_shapes (image, shape) VALUES ('edm/${ids[0]}.webp', 0.7), ('edm/${ids[1]}.webp', 1.78)`);
  db.exec(`INSERT OR REPLACE INTO image_texts (image, kind, state, text, at) VALUES ('edm/${ids[0]}.webp', 'poster', 'done', '營養講座', ''), ('edm/${ids[1]}.webp', 'poster', 'done', '美容保養', '')`);
  await changed(w);
  const grids = async (who: string, tab: string) => (await slide(w, who, 7, `tab=${tab}`)).flatMap((x) => ("insert" in x && x.kind === "grid" ? [x] : []));
  const picks = (await grids("super", "for")).filter((x) => x.title === "為你推薦");
  assert.ok(picks.length);
  for (const g of picks) assert.ok(g.cards.every((k) => k.image && (k.sub === "系列" || k.sub === "課程")), "沒有圖的、影片清單都不放");
  const of = async (who: string, tab: string) => [...new Set((await grids(who, tab)).flatMap((g) => g.cards.map((k) => k.key)))];
  assert.deepEqual([await of("super", "food"), await of("super", "beauty"), await of("super", "home")], [[`course:${ids[0]}`], [`course:${ids[1]}`], []]);
  db.exec(`INSERT INTO follows (member_id, kind, target_id, at) SELECT 'super', 'series', series_id, '' FROM courses WHERE id = '${ids[0]}'`);
  const mine = new Set(w.all<{ id: string }>(`SELECT id FROM courses WHERE series_id = (SELECT series_id FROM courses WHERE id = '${ids[0]}')`).map((r) => `course:${r.id}`));
  const subs = await of("super", "subs");
  assert.ok(subs.length && subs.every((k) => mine.has(k)));
});

test("下一批的位置記號：寫了再讀一樣；亂寫的當成沒有", () => {
  const line = { tab: "for" as const, round: 2, given: 128, seed: 1234567, mark: "abc", rest: [0, 63, 64, 4095, 4096, 70000] };
  assert.deepEqual(readLine(writeLine(line)), line);
  for (const bad of [null, "", "x.1.1.1.a.", "for.1.1.1.a.AB", "for.1.1.1.a.<script>"]) assert.equal(readLine(bad), null);
});

test("行為紀錄：會員記自己的喜好、訪客只加總數；播滿三秒算一次觀看；亂寫的不收；用別人身分看不算", async () => {
  const w = await world();
  const e: Partial<StageEvent>[] = [
    { reel: "l-n1", kind: "show", sec: 40 }, { reel: "l-n1", kind: "start", ms: 1500, first: true }, { reel: "l-n1", kind: "view", sec: 3 }, { reel: "l-n1", kind: "leave", sec: 47 }, { reel: "l-n1", kind: "open" },
    { reel: "l-s1~2", kind: "show", sec: 1.2 }, { reel: "l-s1~2", kind: "fail", sec: 4 }, { reel: "l-n1", kind: "like" },
    { reel: "沒有這支", kind: "show", sec: 9 }, { reel: "l-n1", kind: "亂寫" as never }, { reel: "l-n1", kind: "show", sec: -1 },
  ];
  await send(w, "partner", e, { "user-agent": "iPhone" });
  await send(w, "guest", e.slice(0, 4), { "user-agent": "Android", "x-guest-id": "guest-1234" });
  await w.drain();
  const ev = w.env.EVENTS.raw;
  const all = (sql: string) => ev.prepare(sql).all().map((r: any) => ({ ...r }));
  assert.deepEqual(all("SELECT reel, who, shows, skips, s10, s30, fulls, agains, secs, opens, likes, views FROM reel_days ORDER BY reel, who"), [
    { reel: "l-n1", who: "guest", shows: 1, skips: 0, s10: 0, s30: 0, fulls: 1, agains: 0, secs: 47, opens: 0, likes: 0, views: 1 },
    { reel: "l-n1", who: "partner", shows: 1, skips: 0, s10: 0, s30: 0, fulls: 1, agains: 0, secs: 47, opens: 1, likes: 1, views: 1 },
    { reel: "l-s1", who: "partner", shows: 1, skips: 1, s10: 0, s30: 0, fulls: 0, agains: 0, secs: 0, opens: 0, likes: 0, views: 0 },
  ]);
  assert.deepEqual(all("SELECT reel, plat, first, n, b2, fails FROM reel_starts ORDER BY reel, plat"), [{ reel: "l-n1", plat: "android", first: 1, n: 1, b2: 1, fails: 0 }, { reel: "l-n1", plat: "iphone", first: 1, n: 1, b2: 1, fails: 0 }, { reel: "l-s1", plat: "iphone", first: 0, n: 0, b2: 0, fails: 1 }]);
  assert.deepEqual(all("SELECT member_id AS m, reel, n, views, sec, opened FROM reel_me ORDER BY reel"), [{ m: "partner", reel: "l-n1", n: 1, views: 1, sec: 47, opened: 1 }, { m: "partner", reel: "l-s1", n: 1, views: 0, sec: 0, opened: 0 }]);
  assert.deepEqual(w.all("SELECT kind, views FROM counts WHERE views > 0 ORDER BY kind"), [{ kind: "course", views: 2 }, { kind: "play", views: 2 }]);
  await w.as("super").post("/reels/events", { events: [{ reel: "l-n1", target: { kind: "play", id: "" }, kind: "show", sec: 9, at: 0 }] }, { "x-view-as": "partner" });
  await w.drain();
  assert.equal(all("SELECT SUM(shows) AS n FROM reel_days WHERE reel = 'l-n1'")[0]!.n, 2);
});

test("每一版順不順：只收現在這一版送來的，不記是誰；新的 iPad 認得出來；後台看得到哪一版變慢", async () => {
  const w = await world();
  const post = (body: object, ua = "iPhone") => w.as("partner").post("/reels/events", body, { "user-agent": ua });
  const start = (ms: number, first = false) => ({ reel: "l-n1", target: { kind: "play", id: "x" }, kind: "start", sec: 0, ms, at: 0, ...(first ? { first } : {}) });
  await post({ v: "test", events: [start(300), start(900), start(1500), start(2000, true), { ...start(0), kind: "fail" }] });
  await post({ v: "test", pad: true, events: [start(400)] }, "Macintosh");
  await post({ v: "舊的版本", events: [start(5000)] });
  await post({ events: [start(5000)] });
  await w.drain();
  const results = w.env.EVENTS.raw.prepare("SELECT * FROM reel_smooth ORDER BY plat, first").all().map((r: any) => ({ ...r }));
  assert.deepEqual(results.map((r) => [r.sha, r.plat, r.first, r.n, r.half, r.slow, r.fails]), [["test", "ipad", 0, 1, 1, 0, 0], ["test", "iphone", 0, 3, 1, 1, 1], ["test", "iphone", 1, 1, 0, 1, 0]]);
  assert.ok(!Object.keys(results[0]).some((k) => /member|guest|reel$/.test(k)), "不記是誰、也不記哪一支");
  const page = (await w.as("super").get("/admin/reels-stats")).body;
  assert.equal(page.smooth.rows.length, 3);
});
test("哪一版變慢：滑超過一百次才比；變慢的那一版不拿來當標準", () => {
  const row = (sha: string, since: string, n: number, slow: number) => ({ sha, since, plat: "iphone" as const, first: 0, n, secs: n, half: n - slow, slow, fails: 0 });
  const list = smoothLines([row("a", "1", 200, 4), row("b", "2", 50, 50), row("c", "3", 200, 20), row("d", "4", 200, 18), row("e", "5", 200, 6)], { a: "上線" }, "all");
  assert.deepEqual(list.map((x) => [x.sha, x.slow, x.bad]), [["e", 3, false], ["d", 9, true], ["c", 10, true], ["b", 100, false], ["a", 2, false]]);
  assert.equal(list.at(-1)!.note, "上線");
});

test("成效：人數、滑走、看完、幾秒開始播都對得上；調成不要出現就真的不出現；別人看不到", async () => {
  const w = await world();
  const watch = (who: string, reel: string, shown: number, played: number) => send(w, who, [{ reel, kind: "show", sec: shown }, { reel, kind: "leave", sec: played }, { reel, kind: "start", ms: 3000 }], { "user-agent": "iPhone" });
  for (let i = 0; i < 6; i++) await watch("partner", "l-n1", 60, 50);
  for (let i = 0; i < 6; i++) await watch("guest", "l-s1", 1, 1);
  await watch("super", "l-s1", 60, 50);
  await w.drain();
  const get = async (q = "") => (await w.as("super").get(`/admin/reels-stats${q}`)).body;
  const all = await get();
  assert.deepEqual([all.total.shows, all.total.skips, all.total.fulls, all.since], [12, 6, 6, twDay()]);
  assert.deepEqual([all.ranks.full.length, all.ranks.full[0].video.id, all.ranks.full[0].video.title, all.ranks.skip[0].video.id, all.ranks.skip[0].n.skips], [1, "l-n1", "從一個決定開始", "l-s1", 6]);
  const never = await w.as("super").get<{ items: { id: string }[]; next: string | null }>("/admin/reels-stats/never");
  assert.equal(never.body.items.length, all.never);
  assert.ok(never.body.items.every((x) => !["l-n1", "l-s1"].includes(x.id)));
  assert.deepEqual([all.starts[0].plat, all.starts[0].next.n, all.starts[0].next.b4, all.leave[0].n, all.leave[4].n], ["iphone", 13, 13, 6, 6], "幾秒開始播不分身分");
  assert.equal((await get("?who=partner")).total.shows, 6);
  assert.equal((await get("?self=1&days=30")).total.shows, 13, "管理員自己滑的要勾才算");
  assert.equal((await w.as("partner").get("/admin/reels-stats")).status, 403);

  const r = await w.as("super").post("/admin/reels-stats/weight", { id: "l-s1", w: 0 });
  assert.ok(r.status === 200 && r.body.undo);
  await w.as("super").post("/admin/reels-stats/weight", { id: "l-s2", w: 0.5 });
  const after = await get();
  assert.deepEqual(after.tune, { "l-s1": 0, "l-s2": 0.5 });
  assert.deepEqual([after.ranks.skip[0].video.id, after.ranks.skip[0].video.off, after.total.shows], ["l-s1", true, 12], "不要出現之後，以前的次數還在，看得到、可以改回平常");
  assert.ok(!(await slide(w, "guest", 40)).filter(isReel).some((x) => x.lessonId === "l-s1"));
  assert.equal((await w.as("super").post("/admin/reels-stats/weight", { id: "l-s1", w: 9 })).status, 400);
});

test("建議：某一色比較常被滑走就建議少一點；照建議改就存進比例；先不要的 30 天內不再提；數字變了不照舊的改", async () => {
  const w = await world();
  await more(w, 24);
  const topic = (id: string, name: string, tag: string) => ({ id, name, color: "#0E9F6E", tags: [tag] });
  const doc = { groups: [topic("good", "公益", "series:s-good"), topic("short", "短片", "series:s-short")], set: { partner: {}, consumer: {}, outsider: {} } };
  w.env.DB.raw.prepare("INSERT OR REPLACE INTO settings (key, value_json, ver, updated_at) VALUES ('topics', ?, 1, '')").run(JSON.stringify(doc));
  await changed(w);
  const rows = (reel: string, shows: number, skips: number, fulls: number) => w.env.EVENTS.raw.exec(`INSERT INTO reel_days (day, reel, who, shows, skips, fulls) VALUES ('${twDay()}', '${reel}', 'partner', ${shows}, ${skips}, ${fulls})`);
  rows("m1-1", 40, 30, 1);
  rows("l-n1", 60, 6, 6);
  const get = async () => (await w.as("super").get("/admin/reels-stats?who=partner&days=30")).body;
  const page = await get();
  assert.deepEqual([page.tip.group, page.tip.less, page.tip.to < page.tip.from], ["good", true, true]);
  const { key, to } = page.tip;
  assert.equal((await w.as("super").post("/admin/reels-stats/tip", { key: key.replace("good", "short"), yes: true, days: 30 })).status, 409);
  assert.equal((await w.as("super").post("/admin/reels-stats/tip", { key: "亂寫", yes: true })).status, 400);
  const ok = await w.as("super").post("/admin/reels-stats/tip", { key, yes: true, days: 30 });
  assert.ok(ok.status === 200 && ok.body.undo);
  assert.deepEqual(JSON.parse(w.one("SELECT value_json AS v FROM settings WHERE key = 'topics'").v).set.partner.good, { n: to });
  const again = await get();
  if (again.tip) {
    await w.as("super").post("/admin/reels-stats/tip", { key: again.tip.key, yes: false });
    assert.notEqual((await get()).tip?.key, again.tip.key);
  }
});

test("分享的預覽圖：第一次抓、之後共用；YouTube 卡住再開一個；抓不到就給教材的封面；私密的課不給", async () => {
  const got: number[] = [];
  const slow = (ms: number, v: string) => () => new Promise<string>((ok) => (got.push(ms), setTimeout(() => ok(v), ms)));
  assert.equal(await hedge([slow(80, "慢"), slow(5, "快")], 20), "快");
  assert.equal(await hedge([slow(5, "快"), slow(5, "用不到")], 40), "快");
  assert.equal(got.length, 3, "第一個就好了，不再多開");
  await assert.rejects(hedge([() => Promise.reject(new Error("壞一")), () => Promise.reject(new Error("壞二"))], 5), /壞/);

  const [shoot, line] = [lens.shoot, patience.line];
  patience.line = 300;
  try {
    const w = await world(secret);
    const at = await atOf(w.env as never, "l-n1", 300);
    let n = 0;
    lens.shoot = async (_e, _m, sec) => (n++, new TextEncoder().encode(`jpg@${sec}`));
    await w.as("guest").post("/reels/frame", { id: "l-n1", at, sec: 321 });
    await w.drain();
    const url = `/api/v2/reels/frame?id=l-n1&at=${at}`;
    const [a, b] = [await w.as("guest").raw(url), await w.as("guest").raw(url)];
    assert.deepEqual([a.status, a.headers.get("content-type"), await a.text(), await b.text(), n], [200, "image/jpeg", "jpg@321", "jpg@321", 1]);
    lens.shoot = async () => (n++, null);
    const fail = `/api/v2/reels/frame?id=l-b1&at=${await atOf(w.env as never, "l-b1", 20)}`;
    const miss = await w.as("guest").raw(fail);
    assert.ok(miss.status === 302 || miss.status === 404, `抓不到：轉到封面（${miss.status}）`);
    await w.drain();
    await w.as("guest").raw(fail);
    assert.equal(n, 2, "剛失敗過，兩分鐘內不再試");
    assert.equal((await w.as("guest").raw("/api/v2/reels/frame?id=l-k1")).status, 404);
  } finally {
    [lens.shoot, patience.line] = [shoot, line];
  }
});

test("每月報告：替他挑沒看過的、常看的系列優先、一門課一支；熱門不列他看不到的", async () => {
  const w = await world();
  await more(w, 12);
  await send(w, "partner", [{ reel: "m1-1", kind: "open" }, { reel: "m1-1", kind: "leave", sec: 48 }, { reel: "m3-1", kind: "open" }, { reel: "m3-1", kind: "leave", sec: 48 }, { reel: "l-n1", kind: "leave", sec: 4 }]);
  await send(w, "consumer", [{ reel: "l-n1", kind: "open" }, { reel: "l-s1", kind: "open" }]);
  await w.drain();
  const base = new Job(w.env as never, w.exec, { roster: w.roster, id: w.id }, "測試", 1, 5);
  const [from, to] = [new Date(Date.now() - 86_400_000).toISOString(), new Date(Date.now() + 60_000).toISOString()];
  const r = await reelReport.reels!(base, { members: ["partner", "outsider"], from, to, n: 3 });
  const me = r.get("partner")!;
  assert.deepEqual([me.seen, me.picks.length], [3, 3]);
  assert.ok(me.picks.every((p) => !["m1-1", "m3-1"].includes(p.lesson)), "看過的不挑");
  assert.equal(me.picks[0]!.why, "你最近常看這個系列");
  const cat = await base.catalog();
  assert.equal(new Set(me.picks.map((p) => cat.lessons.get(p.lesson)!.course.id)).size, 3);
  assert.equal(r.get("outsider")!.seen, 0);
  const hot = await reelReport.hot!(base, { from, to: new Date(Date.now() + 86_400_000).toISOString(), n: 60 });
  assert.ok(hot.partner.includes("l-n1") && !hot.outsider.includes("l-n1") && hot.outsider.includes("l-s1"));
});

test("讚：會員一個人一個、可以收回；訪客只加總數；同一支影片放在兩門課是同一個讚；沒有的內容不收", async () => {
  const w = await world();
  const like = async (who: string, on: boolean, id = "l-n1") => (await w.as(who).post("/like", { kind: "play", id, on })).body;
  assert.deepEqual(await like("partner", true), { on: true, n: 1 });
  assert.deepEqual(await like("partner", true), { on: true, n: 1 }, "按兩次還是一個");
  assert.deepEqual(await like("founder", true), { on: true, n: 2 });
  assert.deepEqual(await like("guest", true), { on: true, n: 3 });
  assert.deepEqual(await like("guest", false), { on: false, n: 2 });
  assert.deepEqual(await like("guest", false), { on: false, n: 2 }, "不會變成負的");
  assert.deepEqual(await like("partner", false), { on: false, n: 1 });
  assert.equal((await w.as("partner").post("/like", { kind: "play", id: "沒有" })).status, 404);
  assert.equal((await w.as("partner").post("/like", { kind: "亂寫", id: "l-n1" })).status, 400);
  await like("partner", true);
  const r = (await slide(w, "partner", 60)).filter(isReel).find((x) => x.lessonId === "l-n1")!;
  assert.deepEqual([r.likes, r.liked, r.likers.length], [2, true, 2]);
});
