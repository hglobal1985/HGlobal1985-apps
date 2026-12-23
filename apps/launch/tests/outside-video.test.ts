import assert from "node:assert/strict";
import test from "node:test";
import { outsideRef, parseGanjing, readOutsideVideo } from "../src/core/outside-video.ts";

const GJ = "1j37ukefsce1wC8BtDPJYWSWO1uh1c";
const CLAIM = "a".repeat(40);

test("只認得乾淨世界、Odysee 的單一影片網址", () => {
  for (const u of [`https://www.ganjingworld.com/video/${GJ}`, `https://www.ganjingworld.com/zh-TW/video/${GJ}?from=x`, `ganjingworld.com/shorts/${GJ}`, `https://www.ganjingworld.com/embed/${GJ}`]) assert.deepEqual(outsideRef(u), { source: "ganjing", id: GJ }, u);
  assert.deepEqual(outsideRef("https://odysee.com/@ch:8/%E5%BD%B1%E7%89%87:0?src=x"), { source: "odysee", lbry: "lbry://@ch#8/影片#0" });
  assert.deepEqual(outsideRef(`https://odysee.com/$/embed/abc/${CLAIM}`), { source: "odysee", lbry: `lbry://abc#${CLAIM}` });
  assert.deepEqual(outsideRef("https://odysee.com/$/embed/@ch:8/abc:0"), { source: "odysee", lbry: "lbry://@ch#8/abc#0" });
  for (const u of ["", "https://www.ganjingworld.com/", "https://www.ganjingworld.com/channel/1imqsgpe3tt2nE7Tk7cmrV1Iq1fs0c", "https://odysee.com/@ch:8", "https://odysee.com/$/latest", "https://evil.com/video/" + GJ, `https://odysee.com.evil.com/@a:1/b:2`, "https://odysee.com/%E0%A4%A"]) assert.equal(outsideRef(u), null, u);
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
