import assert from "node:assert/strict";
import { test } from "node:test";
import { cleanMusic, DEFAULT_MUSIC, lostMusic, musicFor, MUSIC_KEY, MUSIC_MAX } from "../src/music.ts";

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
test("每一款佈景自己一份歌單：耶誕的歌不會混進平常的，沒設定過就用自己合成的三首", () => {
  assert.deepEqual(musicFor(DEFAULT_MUSIC, "xmas").map((x) => x.title), ["耶誕鈴聲", "佈置大廳", "平安夜"]);
  assert.deepEqual(musicFor(DEFAULT_MUSIC, "classic").map((x) => x.title), ["晨光走廊", "操場微風", "放學鐘聲"]);
  const v = cleanMusic({ list: [{ song: "jingle" }, { song: "bell" }], more: { xmas: [{ song: "silent" }, { song: "bell" }, { key: "clip/music/a.mp3", title: "合唱" }], nope: [] } });
  assert.deepEqual(v.list.map((x) => [x.id, x.on]), [["bell", true], ["corridor", false], ["breeze", false]]);
  assert.deepEqual(Object.keys(v.more).slice(0, 2), ["xmas", "nye"]);
  assert.deepEqual(musicFor(v, "xmas").map((x) => x.id), ["silent", "clip/music/a.mp3"]);
  assert.deepEqual(cleanMusic(v), v);
});
test("最多二十首；檔案鑰匙只認自己放音樂的地方", () => {
  const many = Array.from({ length: 40 }, (_, i) => ({ key: `clip/music/a${i}.m4a`, title: `第 ${i} 首` }));
  assert.equal(cleanMusic({ list: many }).list.length, MUSIC_MAX);
  for (const bad of ["clip/music/../a.mp3", "clip/2026/a.mp4", "clip/music/a.svg", "clip/music/a.mp3?x=1"]) assert.equal(MUSIC_KEY.test(bad), false, bad);
});
test("佈景自己帶的錄音：以前存過設定也會全部開著，可以關、可以改名", () => {
  const names = ["清晨", "夜曲", "詠嘆調", "義大利"];
  const titles = (v: unknown) => musicFor(cleanMusic(v), "nye").map((x) => x.title);
  assert.deepEqual(musicFor(DEFAULT_MUSIC, "nye").map((x) => x.title), names);
  assert.deepEqual(titles({ list: [{ song: "bell" }], more: { xmas: [] } }), names);
  const first = DEFAULT_MUSIC.more.nye![0]!;
  const v = cleanMusic({ list: [], more: { nye: [{ key: first.key, title: "早安", on: false }, { key: "clip/music/a.mp3", title: "自己的" }] } });
  assert.deepEqual(v.more.nye!.map((x) => [x.title, x.on]), [["早安", false], ["自己的", true], ["夜曲", false], ["詠嘆調", false], ["義大利", false]]);
  for (const x of DEFAULT_MUSIC.more.nye!) assert.match(x.key!, MUSIC_KEY);
});
test("佈景原本帶的歌可以刪：不會自己跑回來、別款不受影響，加回來就忘掉", () => {
  const [a, b, ...rest] = DEFAULT_MUSIC.more.nye!;
  const v = cleanMusic({ ...DEFAULT_MUSIC, list: DEFAULT_MUSIC.list.slice(1), more: { ...DEFAULT_MUSIC.more, nye: [b, ...rest] }, gone: [a!.id, "corridor", "corridor", "沒這首", 3] });
  assert.deepEqual(v.more.nye!.map((x) => x.id), [b, ...rest].map((x) => x!.id));
  assert.deepEqual(v.list.map((x) => x.id), ["breeze", "bell"]);
  assert.deepEqual(v.more.xmas, DEFAULT_MUSIC.more.xmas);
  assert.deepEqual(v.gone, ["corridor", a!.id]);
  assert.deepEqual(cleanMusic(v), v);
  assert.deepEqual(lostMusic("nye", v.more.nye!).map((x) => x.id), [a!.id]);
  const again = cleanMusic({ ...v, more: { ...v.more, nye: [...v.more.nye!, a] } });
  assert.deepEqual(again.gone, ["corridor"]);
  assert.equal(again.more.nye!.length, DEFAULT_MUSIC.more.nye!.length);
});
test("整款都刪光就是安靜，不會改放平常的歌", () => {
  const v = cleanMusic({ ...DEFAULT_MUSIC, more: { ...DEFAULT_MUSIC.more, sakura: [] }, gone: DEFAULT_MUSIC.more.sakura!.map((x) => x.id) });
  assert.deepEqual(musicFor(v, "sakura"), []);
  assert.deepEqual(cleanMusic(v), v);
});
