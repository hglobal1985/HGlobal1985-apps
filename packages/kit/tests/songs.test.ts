import assert from "node:assert/strict";
import { test } from "node:test";
import { SONGS, type SongId } from "../../shared/src/music.ts";
import { chordOf } from "../src/feel/score.ts";
import { notesOf } from "../src/feel/songs.ts";
import { takeVoice, voiceNow } from "../src/feel/voice.ts";

test("和弦名字換成音", () => {
  assert.deepEqual(chordOf("C"), [0, 4, 7]);
  assert.deepEqual(chordOf("F#m"), [6, 9, 13]);
  assert.deepEqual(chordOf("Bb7"), [10, 14, 17, 20]);
});
for (const id of Object.keys(SONGS) as SongId[])
  test(`「${SONGS[id]}」的譜排得好：一分鐘左右、每個音都聽得到、不會同時太多聲音`, () => {
    const { notes, seconds } = notesOf(id);
    assert.ok(seconds > 45 && seconds < 90, `${seconds} 秒`);
    assert.ok(notes.length > 200);
    for (const n of notes) {
      assert.ok(n.t >= 0 && n.t < seconds && n.len > 0 && n.g > 0 && n.g <= 1, JSON.stringify(n));
      if (!["shaker", "wood", "jingle"].includes(n.by)) assert.ok(n.f > 50 && n.f < 5000, JSON.stringify(n));
    }
    for (let t = 0; t < seconds; t += 0.25) assert.ok(notes.filter((n) => n.t <= t && t < n.t + n.len).length <= 14, `第 ${t} 秒太多聲音`);
  });
test("全站只有一個在出聲：後來的請前一個停；同一個換下一支不用停自己", () => {
  let said = "";
  const a = takeVoice("course", () => void (said += "課程停"));
  assert.equal(voiceNow(), "course");
  const a2 = takeVoice("course", () => void (said += "課程停"));
  assert.equal(said, "");
  const b = takeVoice("reel", () => void (said += "短影音停"));
  assert.equal(said, "課程停");
  a();
  a2();
  assert.equal(voiceNow(), "reel", "已經被接手的，結束時不會把別人的也清掉");
  b();
  assert.equal(voiceNow(), null);
});
