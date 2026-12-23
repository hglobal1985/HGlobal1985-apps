import assert from "node:assert/strict";
import test from "node:test";
import { handleApi } from "../src/api.ts";
import { signText } from "../src/core/locker.ts";
import type { Env } from "../src/d1.ts";
import { createTestDb } from "./sqlite-d1.ts";
import { findOutsideRef, outsideRef, parseGanjing, parseVtt, pickCaptions, readOutsideVideo } from "../src/core/outside-video.ts";

const GJ = "1j37ukefsce1wC8BtDPJYWSWO1uh1c";
const CLAIM = "a".repeat(40);

test("只認得乾淨世界、Odysee、YouTube 的單一影片網址", () => {
  for (const u of [`https://www.ganjingworld.com/video/${GJ}`, `https://www.ganjingworld.com/zh-TW/video/${GJ}?from=x`, `ganjingworld.com/shorts/${GJ}`, `https://www.ganjingworld.com/embed/${GJ}`]) assert.deepEqual(outsideRef(u), { source: "ganjing", id: GJ }, u);
  assert.deepEqual(outsideRef("https://odysee.com/@ch:8/%E5%BD%B1%E7%89%87:0?src=x"), { source: "odysee", lbry: "lbry://@ch#8/影片#0" });
  assert.deepEqual(outsideRef(`https://odysee.com/$/embed/abc/${CLAIM}`), { source: "odysee", lbry: `lbry://abc#${CLAIM}` });
  for (const u of ["https://www.youtube.com/watch?v=mG9_6GIWchY&t=3", "https://youtu.be/mG9_6GIWchY?si=x", "m.youtube.com/shorts/mG9_6GIWchY", "https://www.youtube.com/embed/mG9_6GIWchY"]) assert.deepEqual(outsideRef(u), { source: "youtube", id: "mG9_6GIWchY" }, u);
  for (const u of ["https://www.youtube.com/playlist?list=PLabcdefghijk", "https://www.youtube.com/@abc", "https://youtube.com.evil.com/watch?v=mG9_6GIWchY"]) assert.equal(outsideRef(u), null, u);
  assert.deepEqual(outsideRef("https://odysee.com/$/embed/@ch:8/abc:0"), { source: "odysee", lbry: "lbry://@ch#8/abc#0" });
  for (const u of ["", "https://www.ganjingworld.com/", "https://www.ganjingworld.com/channel/1imqsgpe3tt2nE7Tk7cmrV1Iq1fs0c", "https://odysee.com/@ch:8", "https://odysee.com/$/latest", "https://evil.com/video/" + GJ, `https://odysee.com.evil.com/@a:1/b:2`, "https://odysee.com/%E0%A4%A"]) assert.equal(outsideRef(u), null, u);
});

test("乾淨世界「複製連結」的短網址：查出是哪一支影片，不會跳去別的網站", async () => {
  const asked: string[] = [];
  const go = (location: string | null) => async (u: string) => (asked.push(u), new Response(null, { status: location ? 301 : 404, headers: location ? { location } : {} }));
  for (const u of ["https://www.ganjingworld.com/s/NbbrRVZWRq", "ganjingworld.com/s/NbbrRVZWRq?t=3", " https://www.ganjingworld.com/zh-TW/s/NbbrRVZWRq/ "]) assert.deepEqual(await findOutsideRef(u, go(`https://www.ganjingworld.com/video/${GJ}`)), { source: "ganjing", id: GJ }, u);
  assert.deepEqual([...new Set(asked)], ["https://www.ganjingworld.com/s/NbbrRVZWRq"]);
  assert.deepEqual(await findOutsideRef("https://www.ganjingworld.com/s/NbbrRVZWRq", go(`/zh-TW/shorts/${GJ}`)), { source: "ganjing", id: GJ });
  for (const to of [null, "https://evil.com/video/" + GJ, "https://www.ganjingworld.com/channel/abc"]) assert.equal(await findOutsideRef("https://www.ganjingworld.com/s/NbbrRVZWRq", go(to)), null);
  asked.length = 0;
  for (const u of ["https://evil.com/s/NbbrRVZWRq", "https://ganjingworld.com.evil.com/s/NbbrRVZWRq", "https://www.ganjingworld.com/s/"]) assert.equal(await findOutsideRef(u, go(`https://www.ganjingworld.com/video/${GJ}`)), null, u);
  assert.equal(asked.length, 0);
});

const page = (extra: Record<string, unknown> = {}) => {
  const data = { encrypt_method: "", extra: { height: 1920, width: 1080 }, id: GJ, meta: { duration: 311, video_url: "https://media1-us-west.cloudokyo.cloud/video/v14/a/master.m3u8" }, no_access_right: false, poster_url: "https://image1-us-west.cloudokyo.cloud/a.webp", title: '他說 "你好" \\ 測試', ...extra };
  const text = `5:{"video":${JSON.stringify(data)}}`;
  return `<script>self.__next_f.push([1,${JSON.stringify(text.slice(0, 90))}])</script><script>self.__next_f.push([1,${JSON.stringify(text.slice(90))}])</script>`;
};

test("乾淨世界：從嵌入頁讀出標題、長度、直橫、串流；有觀看限制就只給官方播放器", () => {
  const v = parseGanjing(page(), GJ)!;
  assert.deepEqual([v.title, v.seconds, v.width, v.height, v.hls, v.note], ['他說 "你好" \\ 測試', 311, 1080, 1920, "https://media1-us-west.cloudokyo.cloud/video/v14/a/master.m3u8", null]);
  const lock = parseGanjing(page({ no_access_right: true }), GJ)!;
  assert.equal(lock.hls, null);
  assert.match(lock.note!, /觀看限制/);
  assert.equal(parseGanjing(page({ meta: { duration: 1, video_url: "https://evil.com/a.m3u8" } }), GJ)!.hls, null, "不接受其他網域的串流");
  assert.equal(parseGanjing("<html></html>", GJ), null);
});

test("YouTube（比對用）：標題、長度、官方嵌入網址；不能在別的網站播的回找不到", async () => {
  const run = (status: number) => readOutsideVideo({ source: "youtube", id: "mG9_6GIWchY" }, async (u) => (u.includes("/oembed") ? Response.json({ title: "片名" }, { status }) : Response.json({ items: [{ id: "mG9_6GIWchY", snippet: { title: "片名" }, contentDetails: { duration: "PT5M17S" } }] })), { youtube: "k" });
  const v = (await run(200))!;
  assert.deepEqual([v.title, v.seconds, v.hls, v.embed, v.note], ["片名", 317, null, "https://www.youtube.com/embed/mG9_6GIWchY", null]);
  assert.equal(await run(401), null);
});

test("Google 雲端硬碟（比對用）：認得分享連結、不收資料夾；Google 不給讀時退回官方播放器", async () => {
  const id = "1QZr02aKxEH2pHIOS_qub0CKXLKtLevfF";
  for (const u of [`https://drive.google.com/file/d/${id}/view?usp=sharing`, `drive.google.com/open?id=${id}`, `https://drive.google.com/file/u/0/d/${id}/preview`]) assert.deepEqual(outsideRef(u), { source: "drive", id }, u);
  for (const u of [`https://drive.google.com/drive/folders/${id}`, `https://drive.google.com.evil.com/file/d/${id}/view`]) assert.equal(outsideRef(u), null, u);
  const read = (over: { mime?: string; meta?: number; media?: number }, key: string | null = "k") => {
    const sent: string[] = [];
    const run = readOutsideVideo({ source: "drive", id }, async (u, o) => (sent.push(u + JSON.stringify(o?.headers)), u.includes("alt=media") ? new Response("ab", { status: over.media ?? 206 }) : Response.json({ name: "植保員.mp4", mimeType: over.mime ?? "video/mp4", videoMediaMetadata: { width: 1024, height: 576, durationMillis: "79933" } }, { status: over.meta ?? 200 })), key ? { drive: key } : {});
    return run.then((v) => ({ v, sent }));
  };
  const { v, sent } = await read({});
  assert.deepEqual([v!.title, v!.seconds, v!.width, v!.file, v!.note, v!.embed], ["植保員", 80, 1024, `/api/v2/source-lab/drive/${id}`, null, `https://drive.google.com/file/d/${id}/preview`]);
  assert.ok(sent.every((x) => !x.split("{")[0]!.includes("key=")), "金鑰只放標頭，不寫進網址");
  const blocked = (await read({ media: 403 })).v!;
  assert.equal(blocked.file, null);
  assert.match(blocked.note!, /只能用官方播放器/);
  assert.equal((await read({ mime: "application/pdf" })).v, null);
  assert.equal((await read({ meta: 404 })).v, null);
  assert.equal((await read({}, null)).v!.file, null);
});

test("Odysee：已轉檔才能用行動大學播放器，沒轉檔或有限制改用官方播放器", async () => {
  const run = (status: number, claim: unknown = { claim_id: CLAIM, canonical_url: "lbry://@頻道#8/影片#a", value: { title: "片", video: { duration: 60, width: 576, height: 1024 }, source: { sd_hash: "b".repeat(96), media_type: "video/mp4" } } }) =>
    readOutsideVideo({ source: "odysee", lbry: "lbry://x" }, async (u) => (u.includes("/proxy") ? Response.json({ result: { a: claim } }) : new Response(status === 200 ? "#EXTM3U" : "", { status })));
  const ok = (await run(200))!;
  assert.equal(ok.hls, `https://player.odycdn.com/v6/streams/${CLAIM}/bbbbbb/master.m3u8`);
  assert.equal(ok.embed, `https://odysee.com/$/embed/@${encodeURIComponent("頻道")}:8/${encodeURIComponent("影片")}:a`);
  assert.match((await run(404))!.note!, /還沒把這支影片轉成通用格式/);
  assert.match((await run(401))!.note!, /不開放/);
  assert.equal((await run(404))!.hls, null);
  assert.equal(await run(200, { error: { name: "NOT_FOUND" } }), null);
});

test("雲端硬碟轉送網址：沒有簽名、過期、換成別的檔案都不給；有簽名才分段轉送", async () => {
  const id = "1QZr02aKxEH2pHIOS_qub0CKXLKtLevfF";
  const env = { DB: createTestDb(), GOOGLE_DRIVE_API_KEY: "k", MEDIA_URL_SECRET: "s" } as Env;
  const asked: (string | null)[] = [];
  const real = globalThis.fetch;
  globalThis.fetch = (async (_u: string, o?: RequestInit) => (asked.push(new Headers(o?.headers).get("range")), new Response("ab", { status: 206, headers: { "content-type": "video/mp4", "content-range": "bytes 0-1/99", "content-length": "2", "set-cookie": "x=1" } }))) as typeof fetch;
  try {
    const get = async (file: string, e: number, signed: number | null) => handleApi(new Request(`https://x.test/api/v2/source-lab/drive/${file}?e=${e}&s=${signed ? await signText(env, `source-lab|${id}|${signed}`) : ""}`, { headers: { range: "bytes=0-1" } }), env);
    const now = Math.floor(Date.now() / 1000);
    assert.equal((await get(id, now + 60, null)).status, 404);
    assert.equal((await get(id, now - 60, now - 60)).status, 404);
    assert.equal((await get(id, now + 90, now + 60)).status, 404);
    assert.equal((await get("2QZr02aKxEH2pHIOS_qub0CKXLKtLevfF", now + 60, now + 60)).status, 404);
    assert.equal(asked.length, 0, "沒通過簽名就不去問 Google");
    const ok = await get(id, now + 60, now + 60);
    assert.deepEqual([ok.status, ok.headers.get("content-range"), ok.headers.get("content-type"), ok.headers.get("set-cookie"), await ok.text(), asked], [206, "bytes 0-1/99", "video/mp4", null, "ab", ["bytes=0-1"]]);
  } finally {
    globalThis.fetch = real;
  }
});

test("乾淨世界字幕：正體優先、其次簡體，都沒有就用影片原本的語言；別的網站的檔案不收", () => {
  const v = (n: string) => `https://media1-us-west.cloudokyo.cloud/video/v14/5f/${n}.vtt`;
  const entry = (k: string, name: string, url: string) => `"${k}":{"id":0,"name":"${name}","title":"","description":"","caption_url":"${url}","caption_meta":{"file_id":""}}`;
  const all = [entry("en-US_auto", "English (auto-generated)", v("caption_en-US")), entry("zh-CN_auto", "中文简体 (自动生成)", v("caption_zh-CN")), entry("zh-TW_auto", "中文正體 (自動產生)", v("caption_zh-TW"))];
  assert.deepEqual(pickCaptions(all.join(), v("caption_en-US")), { label: "中文正體 (自動產生)", url: v("caption_zh-TW") });
  assert.equal(pickCaptions([...all, entry("zh-TW", "中文正體", v("final"))].join(), undefined)?.url, v("final"), "人工上傳的優先");
  assert.equal(pickCaptions(all.slice(0, 2).join(), undefined)?.url, v("caption_zh-CN"));
  assert.deepEqual(pickCaptions(all[0]!, v("caption_en-US")), { label: "影片原本的語言", url: v("caption_en-US") });
  assert.equal(pickCaptions(entry("zh-TW", "x", "https://evil.com/a.vtt"), ""), null);
});

test("字幕檔轉成一句一句：時間、去掉標記、兩句重疊時提早收掉上一句", () => {
  const cues = parseVtt("WEBVTT\r\n\r\n1\r\n00:00:01.000 --> 00:00:03.500 align:start\r\n<c>紐崔萊</c> &amp;\r\n農場\r\n\r\n00:03.000 --> 01:05.250\n第二句\n\nNOTE 備註\n\n01:00:00.000 --> 01:00:02.000\n第三句");
  assert.deepEqual(cues, [{ s: 1, e: 3, t: "紐崔萊 & 農場" }, { s: 3, e: 65.25, t: "第二句" }, { s: 3600, e: 3602, t: "第三句" }]);
  assert.deepEqual(parseVtt("<html>"), []);
});
