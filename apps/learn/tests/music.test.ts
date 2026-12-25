/** 背景音樂：後台上傳、發布、前台拿得到。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { soundType } from "../src/domains/core/music.ts";
import { MUSIC_KEY, MUSIC_MB, musicUrl } from "../src/shared.ts";
import { ORIGIN, world } from "./world.ts";

const sound = (head: string | number[], size = 64): Uint8Array => {
  const b = new Uint8Array(size);
  b.set(typeof head === "string" ? new TextEncoder().encode(head) : head);
  return b;
};
test("看檔案內容認音樂的格式，不看副檔名", () => {
  assert.equal(soundType(sound("ID3")), "mp3");
  assert.equal(soundType(sound([0xff, 0xfb, 0x90, 0])), "mp3");
  assert.equal(soundType(sound([0xff, 0xf1, 0x50, 0x80])), "aac");
  assert.equal(soundType(sound("\0\0\0 ftypM4A ")), "m4a");
  assert.equal(soundType(sound("OggS")), "ogg");
  assert.equal(soundType(sound("RIFF\0\0\0\0WAVE")), "wav");
  assert.equal(soundType(sound("RIFF\0\0\0\0WEBP")), null);
  assert.equal(soundType(sound("<html>")), null);
});
test("超級管理員上傳一首 → 發布 → 會員的畫面拿到清單、檔案抓得到；別的管理員不行", async () => {
  const w = await world();
  const send = (who: Parameters<typeof w.as>[0], body: Uint8Array) => w.as(who).raw("/api/v3/admin/music/files", { method: "POST", body: body as BodyInit, headers: { origin: ORIGIN } });
  assert.equal((await send("secretary", sound("ID3"))).status, 403);
  assert.equal((await send("super", sound("<html>"))).status, 400);
  assert.equal((await send("super", sound("ID3", MUSIC_MB * 1024 * 1024 + 1))).status, 413);
  const up = await send("super", sound("ID3"));
  assert.equal(up.status, 200);
  const { key } = (await up.json()) as { key: string };
  assert.match(key, MUSIC_KEY);

  const page = (await w.as("super").get("/admin/settings/music")).body;
  assert.equal(page.value.list.length, 3, "原本三首");
  const list = [{ id: key, key, title: "校慶主題曲", on: true }, ...page.value.list];
  const saved = await w.as("super").put("/admin/settings/music", { change: { list }, ver: page.ver });
  assert.equal(saved.status, 200, JSON.stringify(saved.body));
  const boot = await w.as("consumer").get("/boot?path=/home");
  assert.deepEqual(boot.body.front.music.list.map((x: { title: string }) => x.title), ["校慶主題曲", "晨光走廊", "操場微風", "放學鐘聲"]);
  const file = await w.as("guest").raw(musicUrl(key));
  assert.equal(file.status, 200);
  assert.equal(file.headers.get("content-type"), "audio/mpeg");
});
