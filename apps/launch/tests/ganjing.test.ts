import assert from "node:assert/strict";
import { test } from "node:test";
import { handleApi } from "../src/api.ts";
import type { CourseDetail, LockerItemPage, MediaTrOverview, Playback, ReelFeed, VideoDupPage, VideoSource } from "../src/contract.ts";
import { gjIdOf, gjPlaylistOf, gjShortCode, isGjId, isGjUrl, mediaKind } from "../src/contract/ganjing.ts";
import { loadGj, refreshGj, setGjFetch } from "../src/core/ganjing.ts";
import { sameGjTitle } from "../src/core/yt-dedupe.ts";
import type { Env } from "../src/d1.ts";
import { classifyUrl, isVideoLink } from "../src/link-rules.ts";
import { runYoutubeSync } from "../src/imports.ts";
import { createTestDb } from "./sqlite-d1.ts";

// 乾淨世界（杜杜龍 2026-12-23「合併一個按鈕，讓他自動判斷網址來源」）：編號與網址照真的格式。
const A = "1i7hrjlhher7qKTWbL5bz8iJ01ou1c"; // 公開
const B = "1j39116j2c3RmRH13RreEKdNJ1v41c"; // 不公開（整批查詢不回，只有嵌入頁有）
const L = "1j391mbd67dVyizwvgfY4qJF51ee1c"; // 設了觀看限制
const LIST = "1j39121ahmg2cEWYYhvp0MH1if0p"; // 杜杜龍的「營之有道」清單
const LIST_URL = `https://www.ganjingworld.com/channel/1helujvpq8u4tm3TKDCSmlM5u1950c/playlist/${LIST}`;
const host = "https://media1-ap-japan.cloudokyo.cloud/video/v14";
const img = (n: string) => `https://image1-ap-japan.cloudokyo.cloud/image/v14/${n}/672.webp`;

const api = (id: string, title: string, sec: number, extra: object = {}) => ({ id, title, duration: sec, extra: { width: 1920, height: 1080 }, mode: "ready", video_url: `${host}/${id}/master.m3u8`, poster_url: img(id), created_at: Date.parse("2026-12-20T20:00:00Z"), ...extra });
const page = (id: string, title: string, sec: number, cap = "") => {
  const obj = `14:["$","$L1a",null,{"video":{"caption_url":"${cap}","created_at":1798011863271,"duration":${sec},"encrypt_method":"","extra":{"height":1080,"width":1920},"id":"${id}","image_auto_url":"${img(id)}","meta":{"captions":{},"duration":${sec}},"poster_url":"${img(id)}","title":"${title}","video_url":"${host}/${id}/master.m3u8","visibility":"unlisted"}}]`;
  return `<script>self.__next_f.push([1,${JSON.stringify(obj)}])</script>`;
};

function fakeGj(o: { down?: boolean } = {}) {
  const pub = new Map([[A, api(A, "公開影片", 56)], [L, api(L, "付費影片", 100, { no_access_right: true })]]);
  const hidden = new Map([[B, page(B, "01-餐館服務員小王的故事", 332, `${host}/${B}/caption_zh-TW.vtt`)], [A, page(A, "公開影片", 56)]]);
  const hits: string[] = [];
  const state = { ...o, hits, pub, hidden, list: [B, A, "1j3915mcjvm7a5yNmx66NrErs1e81c"] };
  setGjFetch(async (url) => {
    hits.push(url);
    if (state.down) throw new Error("down");
    const u = new URL(url);
    if (u.pathname.endsWith("/content/query")) return Response.json({ data: { list: u.searchParams.get("ids")!.split(",").flatMap((id) => pub.get(id) ?? []) } });
    if (u.pathname.endsWith("/playlist/detail")) return u.searchParams.get("id") === LIST ? Response.json({ data: { name: "營之有道", stats: { contents: state.list.length }, data: { v1: state.list } } }) : new Response("{}", { status: 404 });
    if (u.pathname.startsWith("/embed/")) return hidden.has(u.pathname.slice(7)) ? new Response(hidden.get(u.pathname.slice(7))) : new Response("x", { status: 404 });
    if (u.pathname.startsWith("/s/")) return new Response(null, { status: 301, headers: { location: `https://www.ganjingworld.com/video/${A}` } });
    if (u.pathname.endsWith(".vtt")) return new Response("WEBVTT\n\n00:00:01.000 --> 00:00:03.000\n第一句\n\n00:00:10.000 --> 00:00:12.000\n第二句\n");
    if (/\.(webp|jpg)$/.test(u.pathname)) return new Response(new Uint8Array(500));
    return new Response("x", { status: 404 });
  });
  return state;
}

async function setup() {
  const db = createTestDb();
  const env: Env = { DB: db, DEMO_LOGIN: "on" };
  const raw = (method: string, path: string, token?: string, body?: unknown) =>
    handleApi(new Request(`https://learn.test/api/v2${path}`, { method, headers: { "content-type": "application/json", ...(token ? { authorization: `Bearer ${token}` } : {}) }, body: body === undefined ? undefined : JSON.stringify(body) }), env);
  const call = async <T,>(method: string, path: string, token?: string, body?: unknown) => {
    const res = await raw(method, path, token, body);
    return { status: res.status, data: (await res.json()) as T };
  };
  const login = async (sub: string) => (await call<{ token: string }>("POST", "/auth/demo", undefined, { sub })).data.token;
  const admin = await login("demo-admin");
  const course = async (title: string) => (await call<CourseDetail>("POST", "/admin/courses", admin, { title, teacher: "王", hostUnit: "寰宇總部", status: "published", isPublic: true, priceTwd: 0 })).data.id;
  return { db, env, raw, call, login, admin, course };
}

test("網址判斷：影片、頻道裡的播放清單、短網址分得清楚；別的網站不會誤認", () => {
  assert.equal(gjIdOf(`https://www.ganjingworld.com/zh-TW/video/${A}`), A);
  assert.equal(gjIdOf(`https://www.ganjingworld.com/video/${A}?playlist_id=${LIST}`), A);
  assert.equal(gjIdOf(`www.ganjingworld.com/shorts/${A}`), A);
  assert.equal(gjIdOf(LIST_URL), null, "播放清單不是影片");
  assert.equal(gjPlaylistOf(LIST_URL), LIST, "杜杜龍給的頻道播放清單網址");
  assert.equal(gjPlaylistOf(`https://www.ganjingworld.com/playlist/營之有道/${LIST}`), LIST);
  assert.equal(gjPlaylistOf(`https://www.ganjingworld.com/video/${A}`), null);
  assert.equal(gjShortCode("https://www.ganjingworld.com/s/NbbrRVZWRq"), "NbbrRVZWRq");
  assert.equal(isGjUrl("https://notganjingworld.com/video/" + A), false);
  assert.equal(isGjId("dQw4w9WgXcQ") || isGjId("a".repeat(44)) || isGjId(null), false, "YouTube 11 碼、Mux 44 碼以上都不是");
  assert.deepEqual([mediaKind("mux", A), mediaKind("mux", "x".repeat(46)), mediaKind("youtube", "dQw4w9WgXcQ")], ["ganjing", "mux", "youtube"]);
  assert.equal(classifyUrl(new URL(`https://www.ganjingworld.com/video/${A}`)), "ganjing");
  assert.equal(isVideoLink("ganjing"), true);
});

test("影片資料：公開的整批查，不公開的改讀嵌入頁；查過就記住；連不上沿用舊的；刪掉的不再播", async () => {
  const gj = fakeGj();
  try {
    const db = createTestDb();
    const got = await loadGj(db, [A, B, L, "dQw4w9WgXcQ"]);
    assert.deepEqual([got.get(A)?.title, got.get(A)?.day, !!got.get(A)?.hls], ["公開影片", "2026-12-21", true]);
    assert.deepEqual([got.get(B)?.title, got.get(B)?.seconds, got.get(B)?.day, !!got.get(B)?.hls], ["01-餐館服務員小王的故事", 332, "2026-12-23", true], "不公開的影片一樣有日期、長度、串流");
    assert.deepEqual([got.get(L)?.hls, /觀看限制/.test(got.get(L)?.note ?? "")], [null, true]);
    const n = gj.hits.length;
    await loadGj(db, [A, B]);
    assert.equal(gj.hits.length, n, "查過的不重問");
    gj.down = true;
    assert.equal((await loadGj(db, [A], 0)).get(A)?.hls, got.get(A)?.hls, "連不上沿用舊的");
    gj.down = false;
    gj.pub.delete(A);
    gj.hidden.delete(A);
    await db.prepare("UPDATE gj_videos SET checked_at = '2026-01-01T00:00:00Z' WHERE id = ?").bind(A).run();
    await refreshGj(db);
    const gone = (await loadGj(db, [A], Infinity)).get(A)!;
    assert.deepEqual([gone.title, gone.hls, /找不到/.test(gone.note ?? "")], ["公開影片", null, true]);
  } finally {
    setGjFetch(null);
  }
});

test("新增教材貼乾淨世界網址（含短網址）：自動判斷、在 App 內播放、有封面與字幕；設了限制的存成外部連結", async () => {
  fakeGj();
  try {
    const { call, raw, admin, course, db } = await setup();
    const id = await course("影片課");
    const src = await call<VideoSource>("GET", `/video-source?url=${encodeURIComponent("https://www.ganjingworld.com/s/NbbrRVZWRq")}`, admin);
    assert.deepEqual([src.data.source, src.data.id, src.data.seconds, !!src.data.hls], ["ganjing", A, 56, true]);
    assert.equal((await call("GET", `/video-source?url=${encodeURIComponent(LIST_URL)}`, admin)).data, null, "播放清單不是單一影片");
    assert.equal((await call("GET", `/video-source?url=x`)).status, 401, "要登入");
    const lt = await call<{ type: string; title: string; date: string }>("GET", `/admin/link-title?url=${encodeURIComponent(`https://www.ganjingworld.com/video/${B}`)}`, admin);
    assert.deepEqual([lt.data.type, lt.data.title, lt.data.date], ["ganjing", "01-餐館服務員小王的故事", "2026-12-23"]);

    const add = async (url: string, more = {}) => (await call<CourseDetail>("POST", `/admin/courses/${id}/materials`, admin, { url, title: "", ...more })).data.lessons.find((l) => l.material)!;
    const m = await add(`https://www.ganjingworld.com/video/${B}`);
    assert.deepEqual([m.title, m.media?.type, m.media?.ref, m.linkUrl, m.minutes, m.eventDate], ["01-餐館服務員小王的故事", "ganjing", B, undefined, 6, "2026-12-23"]);
    assert.deepEqual({ ...(await db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(m.id).first()) }, { media_type: "mux", media_ref: B }, "資料庫存法見 migrations/0334");
    await call("PATCH", `/admin/lessons/${m.id}`, admin, { startSeconds: 5, endSeconds: 60 });
    await call("POST", "/orders", admin, { courseIds: [id] });
    const play = await call<Playback & { url: string }>("GET", `/courses/${id}/lessons/${m.id}/playback`, admin);
    assert.equal(play.status, 200, JSON.stringify(play.data));
    assert.deepEqual([play.data.kind, play.data.url, play.data.start, play.data.end], ["hls", `${host}/${B}/master.m3u8`, 5, 60]);
    const thumb = await raw("GET", `/gj/${B}.jpg`);
    assert.deepEqual([thumb.status, thumb.headers.get("content-type")], [200, "image/webp"]);
    assert.equal((await raw("GET", `/gj/${B}.jpg?og=1`)).headers.get("content-type"), "image/jpeg", "LINE 預覽要 JPEG");
    assert.equal((await raw("GET", "/gj/1zzzzzzzzzzzzzzzzzzzzzzzzzzz.jpg")).status, 404, "站內沒有的影片不代抓");
    const cap = await call<{ cues: { s: number; t: string }[] }>("GET", `/courses/${id}/lessons/${m.id}/captions`, admin);
    assert.ok(cap.data.cues.some((x) => x.t.includes("第二句")) && !cap.data.cues.some((x) => x.t.includes("第一句")), "只留這一段的字幕");

    const short = await add("https://www.ganjingworld.com/s/NbbrRVZWRq", { title: "短網址" });
    assert.deepEqual([short.title, short.media?.type, short.media?.ref], ["短網址", "ganjing", A]);
    const off = await add(`https://www.ganjingworld.com/video/${A}`, { appPlayer: false });
    assert.deepEqual([off.media?.type === "ganjing", off.linkType, off.linkUrl], [false, "ganjing", `https://www.ganjingworld.com/video/${A}`], "沒勾行動大學播放器＝開新網頁");
    const lock = await add(`https://www.ganjingworld.com/video/${L}`);
    assert.deepEqual([lock.linkType, lock.linkUrl], ["ganjing", `https://www.ganjingworld.com/video/${L}`], "有觀看限制＝外部連結");
    // 影音來源欄（章節編輯）：同一個欄位貼 YouTube 或乾淨世界
    await call("PATCH", `/admin/lessons/${short.id}`, admin, { mediaType: "youtube", mediaRef: "https://youtu.be/dQw4w9WgXcQ" });
    await call("PATCH", `/admin/lessons/${short.id}`, admin, { mediaType: "youtube", mediaRef: `https://www.ganjingworld.com/embed/${A}` });
    assert.deepEqual({ ...(await db.prepare("SELECT media_type, media_ref FROM lessons WHERE id = ?").bind(short.id).first()) }, { media_type: "mux", media_ref: A });
    assert.equal((await call("PATCH", `/admin/lessons/${short.id}`, admin, { mediaType: "youtube", mediaRef: "https://example.com/x" })).status, 400);
  } finally {
    setGjFetch(null);
  }
});

test("播放清單：貼頻道裡的清單網址就能預覽、匯入、同步；不公開的也匯得進來，站上已有 YouTube 版的照樣上架並列為重複", async () => {
  const gj = fakeGj();
  try {
    const { call, admin, course, db, env } = await setup();
    const [yt, id] = [await course("營之有道 YouTube 版"), await course("營之有道")];
    const pre = await call<{ total: number; names: string[] }>("POST", "/admin/youtube-syncs/preview", admin, { url: LIST_URL, courseId: id, titlePrefix: "", titleFormat: "{標題}" });
    assert.deepEqual([pre.status, pre.data.total, pre.data.names], [200, 2, ["01-餐館服務員小王的故事", "公開影片"]], "沒有 YouTube 金鑰也能用");
    const made = await call<{ id: string; imported: number; note: string }>("POST", "/admin/youtube-syncs", admin, { url: LIST_URL, courseId: id, titleFormat: "{標題}", syncNow: true });
    assert.deepEqual([made.status, made.data.imported], [200, 2]);
    assert.match(made.data.note, /清單共 3 支，有 1 支讀不到/);
    const rows = (await db.prepare("SELECT title, media_type, media_ref, duration_minutes AS m, event_date AS d FROM lessons WHERE course_id = ? AND media_type <> 'demo' ORDER BY position").bind(id).all<Record<string, unknown>>()).results.map((r) => ({ ...r }));
    assert.deepEqual(rows, [
      { title: "01-餐館服務員小王的故事", media_type: "mux", media_ref: B, m: 6, d: "2026-12-23" },
      { title: "公開影片", media_type: "mux", media_ref: A, m: 1, d: "2026-12-21" },
    ]);
    assert.equal((await runYoutubeSync(env, made.data.id)).imported, 0, "再同步不重複");
    // 清單多一支：站上已經有同一支的 YouTube 版（標題前面多了「營之有道」、片長相差 1 秒）→ 照樣上架，列進「重複影片」
    const C = "1j3915mcjvm7a5yNmx66NrErs1e81c";
    gj.hidden.set(C, page(C, "02-實驗室助理小張的故事", 300));
    await db.prepare("INSERT INTO lessons (id, course_id, position, title, duration_minutes, media_type, media_ref, kind) VALUES ('y1', ?, 9, '實驗室助理小張的故事', 6, 'youtube', 'G7ztD4dO76I', 'material')").bind(yt).run();
    await db.prepare("INSERT INTO yt_prints (video_id, seconds, title) VALUES ('G7ztD4dO76I', 301, '營之有道 02 實驗室助理小張的故事')").run();
    await db.prepare("DELETE FROM gj_videos WHERE id = ?").bind(C).run();
    const again = await runYoutubeSync(env, made.data.id);
    assert.deepEqual([again.imported, again.dups], [1, 1]);
    const dup = (await call<VideoDupPage>("GET", "/admin/video-dups", admin)).data.open;
    assert.deepEqual([dup.length, dup[0]!.why, [dup[0]!.a.source, dup[0]!.b.source].sort()], [1, "title", ["ganjing", "youtube"]]);
    assert.equal((await call("POST", "/admin/youtube-syncs", admin, { url: `https://www.ganjingworld.com/video/${A}`, courseId: id })).status, 400, "單一影片不是播放清單");
    const del = await call<{ deleted: number }>("POST", `/admin/youtube-syncs/${made.data.id}/delete-with-materials`, admin);
    assert.deepEqual([del.status, del.data.deleted], [200, 3]);
  } finally {
    setGjFetch(null);
  }
});

test("重複判斷的標題：乾淨世界和 YouTube 一個包含另一個就算，兩支都是乾淨世界要完全一樣", () => {
  assert.equal(sameGjTitle("01-餐館服務員小王的故事", "營之有道 01 餐館服務員小王的故事", true), true);
  assert.equal(sameGjTitle("01-餐館服務員小王的故事", "02-餐館服務員小王的故事", true), false);
  assert.equal(sameGjTitle("第1集", "心靈成長第1集", true), false, "太短的不用包含判斷");
  assert.equal(sameGjTitle("心靈成長第一集", "心靈成長第一集下", false), false);
  assert.equal(sameGjTitle("心靈成長：第一集", "心靈成長 第一集", false), true);
});

test("雲端頻道與食譜：貼乾淨世界連結（含短網址）換成正式網址、站內播放、名稱與長度自動帶入", async () => {
  fakeGj();
  try {
    const { call, login, db } = await setup();
    const me = await login("demo-student");
    await call("GET", "/locker/mine", me);
    const add = await call<{ id: string }>("POST", "/locker/links", me, { owner: "demo-student", url: "https://www.ganjingworld.com/s/NbbrRVZWRq", level: "team" });
    assert.equal(add.status, 200, JSON.stringify(add.data));
    const row = await db.prepare("SELECT name, url, duration_sec, embed_url, width, height FROM locker_items WHERE id = ?").bind(add.data.id).first();
    assert.deepEqual({ ...row }, { name: "公開影片", url: `https://www.ganjingworld.com/video/${A}`, duration_sec: 56, embed_url: `https://www.ganjingworld.com/embed/${A}`, width: 1920, height: 1080 });
    const item = await call<LockerItemPage>("GET", `/locker/item/${add.data.id}`, me);
    assert.equal(item.data.stream, `${host}/${A}/master.m3u8`);
    const { videoCount, expandVideoLines } = await import("../src/recipes.ts");
    const body = await expandVideoLines(db, "材料：蛋\nhttps://www.ganjingworld.com/s/NbbrRVZWRq\n做法");
    assert.equal(body, `材料：蛋\nhttps://www.ganjingworld.com/video/${A}\n做法`);
    assert.equal(videoCount(body), 1);
  } finally {
    setGjFetch(null);
  }
});

test("短影音：乾淨世界的教材也會出現，播整支的串流、封面用乾淨世界的", async () => {
  fakeGj();
  try {
    const { call, admin, course } = await setup();
    const id = await course("短影音課");
    const m = (await call<CourseDetail>("POST", `/admin/courses/${id}/materials`, admin, { url: `https://www.ganjingworld.com/video/${B}`, title: "" })).data.lessons.find((l) => l.material)!;
    const feed = await call<ReelFeed>("GET", "/reels/feed", admin);
    const it = feed.data.items.find((x) => x.id === m.id);
    if (!it) return assert.fail(`短影音沒有這一支：${JSON.stringify(feed.data).slice(0, 300)}`);
    assert.deepEqual([it.media, it.muxUrl, it.whole, it.playable], ["mux", `${host}/${B}/master.m3u8`, true, true]);
  } finally {
    setGjFetch(null);
  }
});
