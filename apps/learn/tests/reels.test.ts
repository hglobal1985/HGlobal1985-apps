/** 短影音的伺服器：第一批、下一批、三個分頁、開場短影音、分享網址、行為紀錄、成效。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { type Reel, type ReelFeed, type ReelInsert, type StageEvent, twDay } from "../src/shared.ts";
import { atOf, dayClip } from "../src/domains/reels/pass.ts";
import { hedge, lens, patience } from "../src/domains/reels/frames.ts";
import { slotsOf } from "../src/domains/reels/weave.ts";
import { readLine, writeLine } from "../src/domains/reels/cursor.ts";
import { type World, world } from "./world.ts";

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

test("看過的排到後面；喜歡的系列多一點；訂閱、中心分頁只放那些", async () => {
  const w = await world();
  const first = reels(await feed(w, "partner"));
  await send(w, "partner", first.map((r) => ({ reel: r.id, kind: "show", sec: 5 })));
  await w.drain();
  const next = reels(await feed(w, "partner"));
  const seen = new Set(first.map((r) => r.lessonId));
  assert.ok(next.filter((r) => seen.has(r.lessonId)).length <= 2, "剛看過的先不要（只有一支影片的那一色例外）");
  assert.deepEqual((await feed(w, "partner", "tab=subs")).items, []);
  await w.as("partner").post("/follow", { kind: "series", id: "s-short", on: true });
  assert.ok((await slide(w, "partner", 12, "tab=subs")).filter(isReel).every((r) => r.owner.id === "s-short" && r.owner.subscribed));
  const mine = (await slide(w, "partner", 6, "tab=center")).filter(isReel);
  assert.ok(mine.length && mine.every((r) => ["l-class1", "l-inv1"].includes(r.lessonId!)), mine.map((r) => r.lessonId).join());
  assert.deepEqual((await feed(w, "guest", "tab=center")).cursor, null);
});

test("開場短影音：排在最前面、每張大卡最多一支、不和上次一樣、收起來的不放；還沒有短片時先用串流的影片", async () => {
  const w = await world({ env: { MUX_SIGNING_KEY_ID: "", MUX_SIGNING_PRIVATE_KEY: "" } as never });
  assert.equal(reels(await feed(w, "guest"))[0]!.kind, "lesson");
  for (const n of [1, 2, 3]) clip(w, `s${n}`, "series", "s-short");
  clip(w, "g1", "series", "s-good");
  clip(w, "g2", "series", "s-good", "1");
  clip(w, "n1", "series", "s-night");
  w.env.DB.raw.exec("UPDATE versions SET n = n + 1");
  w.env.MEMORY!.versionsAt = 0;
  await feed(w, "guest");
  await w.drain();
  for (let i = 0; i < 12; i++) {
    const list = reels(await feed(w, "guest", "tab=for", { cookie: "hg_clip=s1.s2" }));
    const clips = list.filter((r) => r.kind === "clip");
    assert.deepEqual([list[0]!.kind, list[1]!.kind, list[2]!.kind], ["clip", "clip", "lesson"], "只有兩張大卡看得到，每張一支");
    assert.deepEqual(clips.map((r) => r.target.id).sort(), ["g1", "s3"], "沒看過的先");
    assert.ok(clips.every((r) => r.source.type === "mp4" && r.poster && r.end === 50));
  }
  assert.equal(reels(await feed(w, "guest", "tab=for&keep=1")).filter((r) => r.kind === "clip").length, 2, "留著正在看的那一支時少放一支");
});

test("打開別人分享的：密碼對就播那一段；不對、下架、舊代碼都說清楚；每一種舊網址都認得", async () => {
  const w = await world();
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

test("猜密碼：同一個網路錯二十次停十分鐘（對的也擋），今天那一段照常，別的網路不受影響", async () => {
  const w = await world();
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
  const all = await slide(w, "guest", 34);
  const at = all.flatMap((x, i) => ("insert" in x ? [{ x: x as ReelInsert, n: all.slice(0, i).filter(isReel).length }] : []));
  assert.deepEqual(at.slice(0, 5).map(({ x, n }) => [x.kind, n]), [["grid", 8], ["promo", 10], ["grid", 16], ["grid", 17], ["promo", 20]]);
  const month = at[0]!.x as Extract<ReelInsert, { kind: "grid" }>;
  assert.ok(month.cards[0]!.title.includes("示範") && month.cards[0]!.image2 && month.cards[0]!.zoom, "第一格是兩個中心的課表");
  const picks = at[3]!.x as Extract<ReelInsert, { kind: "grid" }>;
  assert.ok(picks.cards.length >= 2 && picks.cards.every((c) => c.href.startsWith("/") && !c.zoom));
});

test("下一批的位置記號：寫了再讀一樣；亂寫的當成沒有", () => {
  const line = { tab: "for" as const, round: 2, given: 128, drawn: 125, seed: 1234567, mark: "abc", rest: [0, 63, 64, 4095, 4096, 70000] };
  assert.deepEqual(readLine(writeLine(line)), line);
  for (const bad of [null, "", "x.1.1.1.1.a.", "for.1.1.1.1.a.AB", "for.1.1.1.1.a.<script>"]) assert.equal(readLine(bad), null);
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
