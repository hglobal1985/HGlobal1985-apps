import assert from "node:assert/strict";
import { test } from "node:test";
import { pickSong } from "../src/feel/music-order.ts";

const three = ["jingle", "deck", "silent"];
test("每次進來都換一首：三首都放過才重複，新的一輪不會馬上又是剛剛那首", () => {
  let heard: string[] = [];
  const said: string[] = [];
  for (let i = 0; i < 300; i++) {
    const got = pickSong(three, heard)!;
    heard = got.heard;
    said.push(got.id);
  }
  for (let i = 0; i < 300; i += 3) assert.equal(new Set(said.slice(i, i + 3)).size, 3, `第 ${i} 首開始的三首有重複`);
  said.forEach((x, i) => assert.notEqual(x, said[i - 1], `第 ${i} 首和前一首一樣`));
  assert.equal(new Set(said.filter((_, i) => i % 3 === 0)).size, 3, "每一輪的第一首也是隨機的");
});
test("換佈景、關掉幾首、只剩一首都不會卡住", () => {
  assert.equal(pickSong([], ["a"]), null);
  assert.equal(pickSong(["a"], ["a"])!.id, "a");
  assert.deepEqual(pickSong(["x", "y"], ["jingle", "x"], () => 0), { id: "y", heard: ["x", "y"] });
  assert.equal(pickSong(["a", "b"], [], () => 0.9999999)!.id, "b");
});
