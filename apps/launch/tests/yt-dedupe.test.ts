import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { runYoutubeSync } from "../src/imports.ts";
import { decideVideoDup, listVideoDups } from "../src/core/video-dups.ts";
import { previewDups, sameStills, sameTitle, scanVideoDups } from "../src/core/yt-dedupe.ts";
import { createTestDb } from "./sqlite-d1.ts";

type V = { id: string; title: string; day: string; sec: number; /** 三張畫面的內容（相同＝同一個檔案）；null＝還沒產生 */ pic: string | null };
const vid = (n: string) => n.repeat(11).slice(0, 11);
const env = (db: ReturnType<typeof createTestDb>): Env => ({ DB: db, YOUTUBE_API_KEY: "k" });

/** 假的 YouTube：播放清單、影片資料、自動截圖。 */
async function withYoutube<T>(lists: Record<string, V[]>, extra: V[], fn: (hits: { api: number; pic: number }) => Promise<T>): Promise<T> {
  const all = new Map([...Object.values(lists).flat(), ...extra].map((v) => [v.id, v]));
  const hits = { api: 0, pic: 0 };
  const real = globalThis.fetch;
  globalThis.fetch = (async (u: string | URL | Request) => {
    const url = new URL(String(u));
    if (url.pathname.endsWith("/playlistItems")) return Response.json({ items: (lists[url.searchParams.get("playlistId")!] ?? []).map((v) => ({ snippet: { title: v.title }, contentDetails: { videoId: v.id, videoPublishedAt: `${v.day}T01:00:00Z` } })) });
    if (url.pathname.endsWith("/videos")) return hits.api++, Response.json({ items: url.searchParams.get("id")!.split(",").flatMap((id) => (all.has(id) ? [{ id, snippet: { title: all.get(id)!.title }, contentDetails: { duration: `PT${all.get(id)!.sec}S` } }] : [])) });
    const m = /\/vi\/([^/]+)\/hq(\d)\.jpg/.exec(url.pathname);
    if (m) {
      hits.pic++;
      const pic = all.get(m[1]!)?.pic;
      return pic ? new Response(`${pic}-${m[2]}`) : new Response("", { status: 404 });
    }
    return new Response("x", { status: 404 });
  }) as typeof fetch;
  try {
    return await fn(hits);
  } finally {
    globalThis.fetch = real;
  }
}
const setup = async () => {
  const db = createTestDb();
  const run = (sql: string, ...v: unknown[]) => db.prepare(sql).bind(...v).run();
  await run("INSERT INTO courses (id, title, status) VALUES ('c1', '紐崔萊', 'published'), ('c2', '微信安利君', 'published')");
  await run("INSERT INTO youtube_syncs (id, url, playlist_id, course_id, title_prefix, title_format) VALUES ('s1', 'u', 'PL1', 'c1', '', '{標題}'), ('s2', 'u', 'PL2', 'c2', '', '{標題}')");
  const refs = async (c: string) => (await db.prepare("SELECT media_ref AS r, title AS t FROM lessons WHERE course_id = ? AND kind = 'material' ORDER BY position").bind(c).all<{ r: string; t: string }>()).results;
  return { db, run, refs };
};

test("同一份清單裡同一支影片上傳兩次：兩支都照樣上架，記進「重複影片」等決定；再同步不重複、不再重查", async () => {
  const { db, refs } = await setup();
  const list: V[] = [
    { id: vid("B"), title: "安利農場首次公開", day: "2026-12-23", sec: 210, pic: "farm" },
    { id: vid("C"), title: "你聽說過植保員嗎", day: "2026-12-23", sec: 210, pic: "plant" },
    { id: vid("A"), title: "安利農場首次公開", day: "2026-12-22", sec: 210, pic: "farm" },
  ];
  await withYoutube({ PL1: list }, [], async (hits) => {
    const a = await runYoutubeSync(env(db), "s1");
    assert.deepEqual([a.imported, a.dups], [3, 2]);
    assert.match(a.note, /其中 2 支和別的影片重複，已照樣上架；請到「設定 › 重複影片」/);
    assert.equal((await refs("c1")).length, 3);
    const page = await listVideoDups(db);
    assert.deepEqual([page.open.length, page.open[0]!.why, [page.open[0]!.a.video, page.open[0]!.b.video].sort()], [1, "stills", [vid("A"), vid("B")]]);
    const { api, pic } = hits;
    const b = await runYoutubeSync(env(db), "s1");
    assert.equal(b.imported, 0);
    assert.equal((await refs("c1")).length, 3);
    assert.deepEqual([hits.api, hits.pic], [api, pic], "查過的秒數與畫面記住了，不再重查");
  });
});

test("別的課程已經有的影片（編號相同，或重新上傳的同一支）一樣上架，三對都列出來；清單預覽先告訴他", async () => {
  const { db, run, refs } = await setup();
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES ('x1', 'c1', 1, '健康說', 2, 'youtube', ?, 'material')", vid("A"));
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, kind) VALUES ('x2', 'c1', 2, '外部連結', 0, 'demo', 'material')");
  await run("INSERT INTO lesson_attachments (id, lesson_id, course_id, name, kind, link_url, att_type, created_by) VALUES ('a1', 'x2', 'c1', 'n', 'link', ?, 'youtube', 'system')", `https://www.youtube.com/watch?v=${vid("L")}`);
  const list: V[] = [
    { id: vid("A"), title: "健康說", day: "2026-12-20", sec: 95, pic: "health" },
    { id: vid("L"), title: "存成連結的", day: "2026-12-20", sec: 300, pic: "link" },
    { id: vid("B"), title: "標題改過的同一支", day: "2026-12-21", sec: 95, pic: "health" },
    { id: vid("N"), title: "新影片", day: "2026-12-21", sec: 95, pic: "new" },
  ];
  await withYoutube({ PL2: list }, [], async () => {
    const pre = await previewDups(db, "k", list);
    assert.deepEqual(pre.map((d) => [d.id, d.where]), [[vid("A"), "「紐崔萊」"], [vid("L"), "「紐崔萊」"], [vid("B"), "「紐崔萊」"]]);
    const r = await runYoutubeSync(env(db), "s2");
    assert.deepEqual([r.imported, r.dups], [4, 3]);
    assert.equal((await refs("c2")).length, 4);
    assert.deepEqual((await listVideoDups(db)).open.map((d) => d.why).sort(), ["same", "same", "stills"]);
  });
});

test("標題一樣、片長一樣但畫面不同＝不同影片；畫面還沒產生就下次再比，都不影響上架", async () => {
  const { db } = await setup();
  const list: V[] = [
    { id: vid("A"), title: "月度表揚大會", day: "2026-11-01", sec: 1860, pic: "north-area-ceremony" },
    { id: vid("B"), title: "月度表揚大會", day: "2026-11-02", sec: 1860, pic: "south" },
    { id: vid("C"), title: "月度表揚大會", day: "2026-11-03", sec: 1861, pic: null },
  ];
  await withYoutube({ PL1: list }, [], async () => {
    const r = await runYoutubeSync(env(db), "s1");
    assert.deepEqual([r.imported, r.dups ?? 0], [3, 0]);
    list[2]!.pic = "south"; // 畫面出來了，是同一支
    assert.deepEqual([(await scanVideoDups(db, "k")).added, (await scanVideoDups(db, "k")).added], [1, 0], "只記一次");
  });
});

test("一支影片在同一門課切成好幾章：不算重複", async () => {
  const { db, run } = await setup();
  for (const n of [1, 2]) await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES (?, 'c1', ?, '章', 2, 'youtube', ?, 'material')", `p${n}`, n, vid("A"));
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES ('p3', 'c2', 1, '整支', 2, 'youtube', ?, 'material')", vid("A"));
  await withYoutube({}, [{ id: vid("A"), title: "整支", day: "2026-12-20", sec: 95, pic: "x" }], async () => assert.equal((await scanVideoDups(db, "k")).added, 0));
});

/** 兩門課各放一支同樣內容的影片（A 有留言、讚、進度；B 沒有上台者）。 */
async function pair() {
  const { db, run, refs } = await setup();
  await run("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind, sharer, event_date) VALUES ('la', 'c1', 1, '健康說', 2, 'youtube', ?, 'material', '王講師', '2026-12-01'), ('lb', 'c2', 1, '健康說（新）', 2, 'youtube', ?, 'material', '', NULL)", vid("A"), vid("B"));
  await run("INSERT INTO course_comments (id, course_id, lesson_id, member_sub, member_name, body) VALUES ('m1', 'c1', 'la', 'u1', '甲', '很棒')");
  await run("INSERT INTO lesson_likes (lesson_id, member_sub) VALUES ('la', 'u1'), ('la', 'u2'), ('lb', 'u2')");
  await run("INSERT INTO lesson_progress (member_sub, lesson_id, course_id) VALUES ('u1', 'la', 'c1')");
  await run("INSERT INTO lesson_watch (member_sub, lesson_id, course_id, ratio, position_sec) VALUES ('u1', 'la', 'c1', 0.9, 80), ('u2', 'la', 'c1', 0.2, 10), ('u2', 'lb', 'c2', 0.5, 40)");
  const video: V[] = [{ id: vid("A"), title: "健康說", day: "2026-12-20", sec: 95, pic: "h" }, { id: vid("B"), title: "健康說", day: "2026-12-21", sec: 95, pic: "h" }];
  const one = async <T>(sql: string) => ({ ...(await db.prepare(sql).first<T>()) });
  return { db, run, refs, video, one };
}

test("合併：保留的那一支拿到留言、讚、進度、上台者與日期；移除的教材刪掉，之後同步也不會再匯入", async () => {
  const { db, refs, video, one } = await pair();
  await withYoutube({ PL1: [video[0]!], PL2: [video[1]!] }, video, async () => {
    assert.equal((await scanVideoDups(db, "k")).added, 1);
    const d = (await listVideoDups(db)).open[0]!;
    assert.deepEqual([d.a.id, d.a.comments, d.a.likes, d.b.id, d.b.likes, d.a.seconds], ["la", 1, 2, "lb", 1, 95]);
    await assert.rejects(decideVideoDup(env(db), db, "boss", d.id, "x"), /請選擇/);
    const r = await decideVideoDup(env(db), db, "boss", d.id, "b");
    assert.match(r.note, /保留「微信安利君」健康說（新）（YouTube），移除「紐崔萊」健康說（YouTube）/);
    assert.deepEqual((await refs("c1")), [], "紐崔萊那一支移除");
    assert.deepEqual(await one("SELECT lesson_id AS l, course_id AS c FROM course_comments WHERE id = 'm1'"), { l: "lb", c: "c2" });
    assert.deepEqual(await one("SELECT COUNT(*) AS n, COUNT(DISTINCT member_sub) AS m FROM lesson_likes WHERE lesson_id = 'lb'"), { n: 2, m: 2 }, "同一個人按過兩邊只算一個");
    assert.deepEqual(await one("SELECT COUNT(*) AS n FROM lesson_progress WHERE lesson_id = 'lb' AND member_sub = 'u1'"), { n: 1 });
    assert.deepEqual(await one("SELECT group_concat(member_sub || ':' || ratio) AS w FROM (SELECT * FROM lesson_watch WHERE lesson_id = 'lb' ORDER BY member_sub)"), { w: "u1:0.9,u2:0.5" }, "看得比較多的那一筆留下");
    assert.deepEqual(await one("SELECT sharer, event_date AS d, title AS t FROM lessons WHERE id = 'lb'"), { sharer: "王講師", d: "2026-12-01", t: "健康說（新）" });
    const page = await listVideoDups(db);
    assert.deepEqual([page.open.length, page.done[0]!.status], [0, "merged"]);
    await assert.rejects(decideVideoDup(env(db), db, "boss", d.id, "undo"), /不能復原/);
    await assert.rejects(decideVideoDup(env(db), db, "boss", d.id, "a"), /已經決定過/);
    assert.equal((await runYoutubeSync(env(db), "s1")).imported, 0, "決定不要的那一支不會再匯回紐崔萊");
    assert.equal((await scanVideoDups(db, "k")).added, 0);
  });
});

test("兩支都保留：以後不再提醒這一對；可以改回來重新決定", async () => {
  const { db, refs, video } = await pair();
  await withYoutube({}, video, async () => {
    await scanVideoDups(db, "k");
    const id = (await listVideoDups(db)).open[0]!.id;
    await decideVideoDup(env(db), db, "boss", id, "both");
    assert.equal((await scanVideoDups(db, "k")).added, 0);
    let page = await listVideoDups(db);
    assert.deepEqual([page.open.length, page.done[0]!.status, (await refs("c1")).length, (await refs("c2")).length], [0, "both", 1, 1]);
    await decideVideoDup(env(db), db, "boss", id, "undo");
    page = await listVideoDups(db);
    assert.deepEqual([page.open.length, page.done.length], [1, 0]);
    // 其中一支後來被刪掉：不再列出，也不能決定
    await db.prepare("DELETE FROM lessons WHERE id = 'la'").run();
    assert.equal((await listVideoDups(db)).open.length, 0);
    await assert.rejects(decideVideoDup(env(db), db, "boss", id, "b"), /已經被刪除/);
  });
});

test("判斷規則：標題比對忽略標點空白；畫面大小接近只在標題相同時算同一支", () => {
  assert.ok(sameTitle("紐崔萊智慧本草系列 | 免疫產品這麼多，該怎麼選？", "紐崔萊智慧本草系列｜免疫產品這麼多，該怎麼選？"));
  assert.ok(sameTitle("傳統草本怎麼被科學證明有效？", "傳統草本怎麼被科學證明有效？答案"));
  assert.ok(!sameTitle("總結", "總結與回顧"));
  assert.ok(!sameTitle("", ""));
  const [a, b, c] = ["18628:aa,19368:bb,9509:cc", "18621:dd,19340:ee,9507:ff", "18628:aa,19368:bb,9000:gg"];
  assert.ok(sameStills(a, b, true));
  assert.ok(!sameStills(a, b, false));
  assert.ok(!sameStills(a, c, true));
  assert.ok(!sameStills("", "", true));
});
