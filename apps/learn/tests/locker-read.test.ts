/** 讀檔頭：拍攝日期、影片長度大小、照片上印的日期、壓縮檔裡有什麼。讀不到、壞掉的都不可以當掉。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { exifDate, exifOf } from "../../../packages/shared/src/index.ts";
import { zipEntries } from "../src/domains/locker/headers.ts";
import { type Read, mp4Info } from "../src/domains/locker/mp4.ts";
import { stampIn } from "../src/domains/locker/stamp.ts";
import { lengthFor } from "../src/domains/locker/codes.ts";
import { bonusRows, bytesText, gbText, LOCKER_LEVELS, type LockerOptions, quotaByRank } from "../src/shared.ts";
import { start } from "./locker-world.ts";

const be32 = (n: number): number[] => [(n >>> 24) & 255, (n >>> 16) & 255, (n >>> 8) & 255, n & 255];
const chars = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
const box = (name: string, ...body: number[][]): number[] => {
  const b = body.flat();
  return [...be32(b.length + 8), ...chars(name), ...b];
};
const readOf = (b: Uint8Array): Read => async (o, n) => b.subarray(o, Math.min(b.length, o + n));
const zeros = (n: number): number[] => Array.from({ length: n }, () => 0);

test("照片的拍攝日期：從 EXIF 讀；沒有、壞掉回 null", () => {
  const text = "2026:11:14 15:02:33\0";
  // II＋一個目錄（只有 0x0132 日期）
  const tiff = [...chars("II"), 42, 0, 8, 0, 0, 0, 1, 0, 0x32, 1, 2, 0, text.length, 0, 0, 0, 26, 0, 0, 0, 0, 0, 0, 0, ...chars(text)];
  const jpg = new Uint8Array([0xff, 0xd8, 0xff, 0xe1, 0, 0, ...chars("Exif"), 0, 0, ...tiff]);
  assert.equal(exifDate(jpg.buffer), "2026-11-14");
  assert.equal(exifOf(jpg.buffer)?.taken, "2026/11/14 15:02");
  assert.equal(exifDate(new Uint8Array(20).buffer), null);
  assert.equal(exifDate(jpg.slice(0, 24).buffer), null);
});

test("影片的長度、大小、拍攝日期：只讀檔頭；直拍的旋轉也算進去", async () => {
  const made = 2082844800 + Date.parse("2026-11-14T15:30:00Z") / 1000;
  const mvhd = box("mvhd", [0, 0, 0, 0], be32(made), be32(made), be32(1000), be32(95_400), zeros(80));
  const matrix = [0, 0x10000, 0, -0x10000 >>> 0, 0, 0, 0, 0, 0x40000000].flatMap(be32); // 轉 90 度
  const tkhd = box("tkhd", [0, 0, 0, 0], zeros(20), zeros(16), matrix, be32(1920 * 65536), be32(1080 * 65536));
  const trak = box("trak", tkhd, box("mdia", box("hdlr", zeros(8), chars("vide"), zeros(12))));
  const file = new Uint8Array([...box("ftyp", chars("isom"), zeros(8)), ...box("mdat", zeros(500)), ...box("moov", mvhd, trak)]);
  let read = 0;
  const got = await mp4Info(async (o, n) => ((read += n), readOf(file)(o, n)), file.length);
  assert.deepEqual([got.sec, got.width, got.height, got.on], [95, 1080, 1920, "2026-11-14"]);
  assert.ok(read < 600, "影片本身不可以讀");
  assert.deepEqual(await mp4Info(readOf(new Uint8Array(30)), 30), { sec: 0, width: 0, height: 0, on: null });
});

test("照片上印的日期：真的有這一天、不能比存進來還晚", () => {
  const saved = Date.parse("2026-12-01T00:00:00Z");
  assert.equal(stampIn('{"date":"2026-11-14"}', saved), "2026-11-14");
  assert.equal(stampIn("畫面上寫「2026年11月14日 15:02」", saved), "2026-11-14");
  assert.equal(stampIn('{"date":"2027-01-01"}', saved), null);
  assert.equal(stampIn('{"date":"2026-02-31"}', saved), null);
  assert.equal(stampIn('{"date":null}', saved), null);
});

test("壓縮檔只讀檔尾的目錄；不是壓縮檔回 null", async () => {
  const name = chars("a.txt");
  const dir = [0x50, 0x4b, 1, 2, ...zeros(6), 0, 0, ...zeros(8), 3, 0, 0, 0, 3, 0, 0, 0, name.length, 0, ...zeros(12), ...zeros(4), ...name];
  const file = new Uint8Array([...zeros(10), ...dir, 0x50, 0x4b, 5, 6, ...zeros(8), dir.length, 0, 0, 0, 10, 0, 0, 0, 0, 0]);
  assert.deepEqual((await zipEntries(readOf(file), file.length))?.map((e) => [e.name, e.size]), [["a.txt", 3]]);
  assert.equal(await zipEntries(readOf(new Uint8Array(40)), 40), null);
});

test("容量：取達到的最高一級、加上年資；用掉一半編號就多一個字", () => {
  const at = (r: string): number | undefined => ({ a: 10, b: 20, c: 30 })[r];
  const tiers = [{ rank: "a", gb: 1 }, { rank: "b", gb: 5 }, { rank: "c", gb: 0 }];
  const q = (level: number, since: string | null) => quotaByRank(tiers, [0.5, 0.5, 1], at, { level, since, today: "2026-12-25" });
  assert.deepEqual([q(0, null).from, q(0, null).gb], ["none", null]);
  assert.equal(q(20, null).gb, 5);
  assert.equal(q(25, "2024-01-01").gb, 6);
  assert.equal(q(30, "2000-01-01").gb, 0, "不限就不用再加");
  assert.deepEqual([lengthFor(0), lengthFor(17 ** 3 / 2)], [3, 4]);
  assert.equal(LOCKER_LEVELS.length, 6);
  assert.match(gbText(0.5), /MB/);
  assert.match(bytesText(1536), /KB/);
});

test("檔案的資訊：文字檔有幾個字幾行；看不到的人拿不到", async () => {
  const w = await start();
  const f = await w.add("partner", "筆記.txt", { level: "team" }, "第一行\n第二行 hello");
  const me = (await w.as("partner").get(`/locker/files/${f.id}/facts`)).body;
  assert.equal(me.lines, 2);
  assert.ok(me.chars > 5);
  assert.equal((await w.as("consumer").get(`/locker/files/${f.id}/facts`)).status, 403);
});

test("設定面板的清單：獎銜由高到低各多少容量、年資每年加多少、可以上架到哪幾個中心；連續一樣的年資併成一列", async () => {
  assert.deepEqual(bonusRows([1, 1, 2, 0, 0]), [{ from: 1, to: 2, gb: 1, sum: 2 }, { from: 3, to: 3, gb: 2, sum: 4 }]);
  assert.deepEqual(bonusRows([0, 0.5]), [{ from: 1, to: 1, gb: 0, sum: 0 }, { from: 2, to: 2, gb: 0.5, sum: 0.5 }]);
  assert.deepEqual(bonusRows([]), []);
  const w = await start();
  const got = async (who: string) => (await w.as(who).get("/locker/options")).body as LockerOptions;
  const all = await got("super");
  const place = (name: string) => all.ranks.findIndex((r) => r.name === name);
  assert.ok(all.tiers.length > 3 && all.tiers.every((t, i) => !i || place(all.tiers[i - 1]!.name) < place(t.name)), "容量表照獎銜由高到低");
  assert.equal(all.desks.length, all.units.length, "超級管理員每個中心都能上架");
  assert.deepEqual((await got("newbie")).desks, []);
  assert.equal((await w.as("guest").get("/locker/options")).status, 401);
});
