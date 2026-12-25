import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanMusic, DEFAULT_MUSIC, MUSIC_KEY, MUSIC_MAX } from "../src/music.ts";

test("沒設定過：三首都開、輕輕的", () => {
  assert.deepEqual(cleanMusic(null), DEFAULT_MUSIC);
  assert.deepEqual(DEFAULT_MUSIC.list.map((x) => [x.title, x.on]), [["晨光走廊", true], ["操場微風", true], ["放學鐘聲", true]]);
});
test("順序、開關、名字、自己上傳的都留著；不認識的、重複的、不是我們放的檔案丟掉", () => {
  const mine = { id: "x", title: "  生日快樂歌 ", on: true, key: "clip/music/abc123.mp3" };
  const v = cleanMusic({ on: true, volume: 250, list: [{ song: "bell", title: "", on: false }, mine, mine, { key: "../secret.mp3", title: "壞的" }, { key: "https://x.tw/a.mp3" }, { song: "constructor" }, { song: "corridor", title: "早安", on: true }] });
  assert.equal(v.volume, 100);
  assert.deepEqual(v.list.map((x) => [x.id, x.title, x.on]), [["bell", "放學鐘聲", false], ["clip/music/abc123.mp3", "生日快樂歌", true], ["corridor", "早安", true], ["breeze", "操場微風", false]]);
  assert.deepEqual(cleanMusic(v), v, "整理過的再整理一次不會變");
});
test("最多二十首；檔案鑰匙只認自己放音樂的地方", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ key: `clip/music/a${i}.m4a`, title: `第 ${i} 首` }));
  assert.equal(cleanMusic({ list: many }).list.length, MUSIC_MAX);
  for (const bad of ["clip/music/../a.mp3", "clip/2026/a.mp4", "clip/music/a.svg", "clip/music/a.mp3?x=1"]) assert.equal(MUSIC_KEY.test(bad), false, bad);
});
