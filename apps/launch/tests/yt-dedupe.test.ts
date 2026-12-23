import assert from "node:assert/strict";
import { test } from "node:test";
import type { Env } from "../src/d1.ts";
import { runYoutubeSync } from "../src/imports.ts";
import { sameStills, sameTitle } from "../src/core/yt-dedupe.ts";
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

test("同一份清單裡同一支影片上傳兩次：只匯入最早的那一支，名稱不加日期，並寫明略過哪一支", async () => {
  const { db, refs } = await setup();
  const list: V[] = [
    { id: vid("B"), title: "安利農場首次公開", day: "2026-12-23", sec: 210, pic: "farm" },
    { id: vid("C"), title: "你聽說過植保員嗎", day: "2026-12-23", sec: 210, pic: "plant" },
    { id: vid("A"), title: "安利農場首次公開", day: "2026-12-22", sec: 210, pic: "farm" },
  ];
  await withYoutube({ PL1: list }, [], async (hits) => {
    const a = await runYoutubeSync(env(db), "s1");
    assert.deepEqual([a.imported, a.skipped], [2, 1]);
    assert.match(a.note, /略過 1 支重複的影片：\n・安利農場首次公開（和同一份清單裡的另一支相同）/);
    assert.deepEqual((await refs("c1")).map((r) => [r.r, r.t]), [[vid("C"), "你聽說過植保員嗎"], [vid("A"), "安利農場首次公開"]]);
    const { api, pic } = hits;
    const b = await runYoutubeSync(env(db), "s1");
    assert.deepEqual([b.imported, b.skipped], [0, 1]);
    assert.equal((await refs("c1")).length, 2, "再同步一次也不會補回來");
    assert.deepEqual([hits.api, hits.pic], [api, pic], "查過的秒數與畫面記住了，不再重查");
  });
});

test("別的課程已經有的影片（編號相同，或重新上傳的同一支）不再匯入", async () => {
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
    const r = await runYoutubeSync(env(db), "s2");
    assert.deepEqual([r.imported, r.skipped], [1, 3]);
    assert.match(r.note, /和「紐崔萊」相同/);
    assert.deepEqual((await refs("c2")).map((x) => x.r), [vid("N")]);
  });
});

test("標題一樣、片長一樣但畫面不同＝不同影片，照常匯入；畫面還沒產生就等下次", async () => {
  const { db, refs } = await setup();
  const list: V[] = [
    { id: vid("A"), title: "月度表揚大會", day: "2026-11-01", sec: 1860, pic: "north-area-ceremony" },
    { id: vid("B"), title: "月度表揚大會", day: "2026-11-02", sec: 1860, pic: "south" },
    { id: vid("C"), title: "月度表揚大會", day: "2026-11-03", sec: 1861, pic: null },
    { id: vid("D"), title: "沒有截圖的別支影片", day: "2026-11-03", sec: 1861, pic: null },
  ];
  await withYoutube({ PL1: list }, [], async () => {
    const r = await runYoutubeSync(env(db), "s1");
    assert.deepEqual([r.imported, r.skipped], [3, 0]);
    assert.match(r.note, /1 支可能重複，YouTube 還在處理畫面/);
    assert.ok(!(await refs("c1")).some((x) => x.r === vid("C")));
    list[2]!.pic = "middle-of-taiwan-ceremony-2026";
    assert.equal((await runYoutubeSync(env(db), "s1")).imported, 1, "畫面出來、確認不同，就補匯入");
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
