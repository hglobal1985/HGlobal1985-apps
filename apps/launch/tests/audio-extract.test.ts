import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { audioPlan, extractAudioPart, readAudioTrack } from "../src/core/audio-extract.ts";

const hasFfmpeg = (() => {
  try {
    execFileSync("ffmpeg", ["-version"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();

test("從影片取出聲音：和 ffmpeg 直接抽出來的 AAC 一模一樣（索引在檔頭、檔尾都可以）", { skip: !hasFfmpeg }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "aac-"));
  for (const flags of [[], ["-movflags", "+faststart"]]) {
    const mp4 = join(dir, `t${flags.length}.mp4`);
    const ref = join(dir, `r${flags.length}.aac`);
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=7", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=7", "-c:a", "aac", "-b:a", "64k", "-ar", "44100", "-ac", "2", "-c:v", "mpeg4", ...flags, mp4]);
    execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", mp4, "-vn", "-c:a", "copy", "-f", "adts", ref]);
    const file = readFileSync(mp4);
    const read = async (o: number, l: number) => new Uint8Array(file.subarray(o, o + l));
    const track = await readAudioTrack(read, file.length);
    assert.equal(track.rate, 44100);
    assert.equal(track.channels, 2);
    const plan = audioPlan(track, 3);
    assert.equal(plan.parts, 3);
    assert.ok(Math.abs(plan.seconds - 7) < 0.2);
    const parts = [];
    for (let i = 0; i < plan.parts; i++) parts.push(await extractAudioPart(read, track, i, 3));
    assert.deepEqual(Buffer.concat(parts), readFileSync(ref));
  }
});

test("從影片取出聲音：不是影片檔會回看得懂的錯誤", async () => {
  const junk = new Uint8Array(500).fill(3);
  await assert.rejects(() => readAudioTrack(async (o, l) => junk.subarray(o, o + l), junk.length), /讀不懂這個檔案/);
});

test("MP3：照格線切段，接起來和原檔的聲音部分一樣，伺服器數出來的秒數正確", { skip: !hasFfmpeg }, async () => {
  const { openAudio } = await import("../src/core/audio-extract.ts");
  const { mp3Seconds, id3Size } = await import("../src/contract/transcribe.ts");
  const dir = mkdtempSync(join(tmpdir(), "mp3-"));
  const mp3 = join(dir, "t.mp3");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=7", "-c:a", "libmp3lame", "-b:a", "128k", "-metadata", "title=測試", mp3]);
  const file = readFileSync(mp3);
  const read = async (o: number, l: number) => new Uint8Array(file.subarray(o, o + l));
  const a = await openAudio(read, file.length, 3);
  assert.equal(a.parts, 3);
  const parts = [];
  for (let i = 0; i < a.parts; i++) parts.push(await a.part(i));
  const all = Buffer.concat(parts);
  assert.ok(Math.abs(mp3Seconds(new Uint8Array(all)) - 7) < 0.2);
  assert.ok(Math.abs(mp3Seconds(parts[0]!) - 3) < 0.1);
  assert.deepEqual(all, file.subarray(id3Size(new Uint8Array(file)), id3Size(new Uint8Array(file)) + all.length));
  assert.ok(file.length - id3Size(new Uint8Array(file)) - all.length < 600, "只差檔尾零頭");
});

test("分段式影片（錄影軟體、直播錄影、YouTube 聲音檔）：取出的聲音一樣正確，讀檔次數少很多（杜杜龍 2026-12-20）", { skip: !hasFfmpeg }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "frag-"));
  const mp4 = join(dir, "f.mp4");
  const ref = join(dir, "f.aac");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=60", "-f", "lavfi", "-i", "testsrc=size=160x120:rate=10:duration=60", "-c:a", "aac", "-b:a", "64k", "-c:v", "mpeg4", "-movflags", "frag_keyframe+empty_moov", "-frag_duration", "500000", mp4]);
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-i", mp4, "-vn", "-c:a", "copy", "-f", "adts", ref]);
  const file = readFileSync(mp4);
  let reads = 0;
  const read = async (o: number, l: number) => (reads++, new Uint8Array(file.subarray(o, o + l)));
  const track = await readAudioTrack(read, file.length);
  const scan = reads;
  const plan = audioPlan(track, 20);
  const parts = [];
  for (let i = 0; i < plan.parts; i++) parts.push(await extractAudioPart(read, track, i, 20));
  assert.deepEqual(Buffer.concat(parts), readFileSync(ref));
  const moofs = file.toString("latin1").split("moof").length - 1;
  assert.ok(moofs > 50, `真的是分段式（${moofs} 段）`);
  assert.ok(scan * 4 < moofs, `讀目錄 ${scan} 次，比段數 ${moofs} 少很多`);
});
