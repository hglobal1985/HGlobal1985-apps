import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { audioPlan, extractAudioPart, id3Size, mp3Seconds, openAudio, readAudioTrack } from "../src/audio-parts.ts";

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

test("分段式影片（錄影軟體、直播錄影、YouTube 聲音檔）：取出的聲音一樣正確，讀檔次數少很多", { skip: !hasFfmpeg }, async () => {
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

test("好幾個小時的分段式聲音檔也打得開", async () => {
  // 自己組一個最小的分段式 M4A：50 段、每段 1.8 萬格，共 90 萬格（約 5.8 小時）；每格大小用預設值，檔案很小
  const w32 = (...n: number[]) => Buffer.concat(n.map((x) => (b => (b.writeUInt32BE(x >>> 0), b))(Buffer.alloc(4))));
  const box = (name: string, ...body: Buffer[]) => ((b) => Buffer.concat([w32(b.length + 8), Buffer.from(name), b]))(Buffer.concat(body));
  const SIZE = 1;
  const PER = 18_000;
  const N = 50;
  const esds = box("esds", w32(0), Buffer.from([0x05, 2, 0x12, 0x10])); // AAC-LC、44100、雙聲道
  const stbl = box("stbl", box("stsd", w32(0, 1), box("mp4a", Buffer.alloc(28), esds)), box("stsz", w32(0, 0, 0)), box("stsc", w32(0, 0)), box("stco", w32(0, 0)));
  const trak = box("trak", box("tkhd", w32(0, 0, 0, 1)), box("mdia", box("hdlr", w32(0, 0), Buffer.from("soun"), Buffer.alloc(12)), box("minf", stbl)));
  const moov = box("moov", trak, box("mvex", box("trex", w32(0, 1, 1, 1024, SIZE, 0))));
  const frag = Buffer.concat([box("moof", box("traf", box("tfhd", w32(0, 1)), box("trun", w32(0, PER)))), box("mdat", Buffer.alloc(PER * SIZE))]);
  const file = Buffer.concat([box("ftyp", Buffer.from("iso6")), moov, ...Array.from({ length: N }, () => frag)]);
  const read = async (o: number, l: number) => new Uint8Array(file.subarray(o, o + l));
  const a = await openAudio(read, file.length, 60);
  assert.equal(a.parts, Math.ceil((PER * N) / Math.round((60 * 44100) / 1024)));
  assert.ok((await a.part(a.parts - 1)).length > 0);
});

test("自己搬出來的聲音（一格一格有標頭的 AAC）：再切一次還是一樣", { skip: !hasFfmpeg }, async () => {
  const dir = mkdtempSync(join(tmpdir(), "adts-"));
  const aac = join(dir, "t.aac");
  execFileSync("ffmpeg", ["-loglevel", "error", "-y", "-f", "lavfi", "-i", "sine=frequency=440:duration=7", "-c:a", "aac", "-b:a", "64k", "-f", "adts", aac]);
  const file = readFileSync(aac);
  const a = await openAudio(async (o, l) => new Uint8Array(file.subarray(o, o + l)), file.length, 3);
  assert.equal(a.parts, 3);
  assert.ok(Math.abs(a.seconds - 7) < 0.2);
  const parts = [];
  for (let i = 0; i < a.parts; i++) parts.push(await a.part(i));
  assert.deepEqual(Buffer.concat(parts), file);
});
