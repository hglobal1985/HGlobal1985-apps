/** 整段 EXIF 搬家：縮圖以後接回去，拍攝時間、相機、地點一個字都不少；已經轉正的圖不會再轉一次。 */
import assert from "node:assert/strict";
import { test } from "node:test";
import { exifMore, exifOf, rawExif, withExif } from "../src/exif.ts";

const chars = (s: string): number[] => [...s].map((c) => c.charCodeAt(0));
/** 做一段 EXIF：方向 6、機型、拍攝時間、光圈、鏡頭、25.0330 N 121.5654 E；big＝位元組順序倒過來。 */
function tiff(big: boolean): Uint8Array {
  const b = new Uint8Array(420);
  const v = new DataView(b.buffer);
  const le = !big;
  b.set(chars(big ? "MM" : "II"), 0);
  v.setUint16(2, 42, le), v.setUint32(4, 8, le);
  let free = 200;
  const text = (s: string) => (b.set(chars(s), free), (free += s.length + 1), [free - s.length - 1, s.length + 1] as const);
  const parts = (...n: [number, number][]) => (n.forEach(([p, q], i) => (v.setUint32(free + i * 8, p, le), v.setUint32(free + i * 8 + 4, q, le))), (free += n.length * 8), free - n.length * 8);
  const dir = (at: number, list: [tag: number, type: number, count: number, value: number][]) => {
    v.setUint16(at, list.length, le);
    list.forEach(([tag, type, count, value], i) => {
      const e = at + 2 + i * 12;
      v.setUint16(e, tag, le), v.setUint16(e + 2, type, le), v.setUint32(e + 4, count, le);
      if (type === 3) v.setUint16(e + 8, value, le);
      else if (type === 2 && count <= 4) v.setUint8(e + 8, value);
      else v.setUint32(e + 8, value, le);
    });
  };
  const [model, mn] = text("iPhone 17 Pro");
  const [taken, tn] = text("2026:12/24 19:30:00".replace("/", ":"));
  const [lens, ln] = text("iPhone lens 24mm");
  dir(8, [[0x0110, 2, mn, model], [0x0112, 3, 1, 6], [0x8769, 4, 1, 60], [0x8825, 4, 1, 120]]);
  dir(60, [[0x829d, 5, 1, parts([178, 100])], [0x8827, 3, 1, 320], [0x9003, 2, tn, taken], [0xa434, 2, ln, lens]]);
  dir(120, [[1, 2, 2, 78], [2, 5, 3, parts([25, 1], [1, 1], [5880, 100])], [3, 2, 2, 69], [4, 5, 3, parts([121, 1], [33, 1], [5544, 100])]]);
  return b.slice(0, free);
}
const jpeg = (...segs: number[][]): ArrayBuffer => new Uint8Array([0xff, 0xd8, ...segs.flat(), 0xff, 0xda, 1, 2, 3, 0xff, 0xd9]).buffer;
const app1 = (body: ArrayLike<number>): number[] => [0xff, 0xe1, (body.length + 8) >> 8, (body.length + 8) & 255, ...chars("Exif"), 0, 0, ...Array.from(body)];

for (const big of [false, true])
  test(`原檔的 EXIF 抄出來、接回縮好的圖：內容一樣，地點還在（${big ? "MM" : "II"}）`, () => {
    const own = tiff(big);
    // 前面還有別段（JFIF）也找得到。
    const exif = rawExif(jpeg([0xff, 0xe0, 0, 4, 1, 1], app1(own)))!;
    assert.deepEqual([...exif], [...own]);
    const out = withExif(jpeg(), exif, false);
    assert.deepEqual([...rawExif(out)!], [...own], "一個字都沒有變");
    assert.equal(exifOf(out)?.taken, "2026/12/24 19:30");
    assert.deepEqual(exifMore(rawExif(out)), { f: "f/1.8", iso: 320, lens: "iPhone lens 24mm", lat: 25.033, lng: 121.5654 });
    // 圖本身的資料沒有動。
    assert.deepEqual([...new Uint8Array(out)].slice(-7), [0xff, 0xda, 1, 2, 3, 0xff, 0xd9]);
    // 已經轉正：只有方向那一格變成 1；再接一次不會變兩段。
    const turned = rawExif(withExif(out, exif, true))!;
    assert.equal(turned.length, own.length);
    assert.equal(turned.filter((x, i) => x !== own[i]).length, 1);
    assert.equal(withExif(out, exif, true).byteLength, out.byteLength);
  });
test("HEIC 這種沒有寫多長的：算得出整段在哪裡結束；沒有 EXIF、壞掉的都不會當掉", () => {
  const own = tiff(false);
  const heic = new Uint8Array([...new Array(64).fill(7), ...chars("Exif"), 0, 0, ...own, ...new Array(500).fill(9)]);
  assert.deepEqual([...rawExif(heic)!], [...own].slice(0, rawExif(heic)!.length));
  assert.ok(rawExif(heic)!.length >= own.length - 1);
  assert.equal(rawExif(jpeg()), null);
  assert.equal(rawExif(new ArrayBuffer(0)), null);
  for (let i = 0; i < own.length; i += 7) exifMore(own.slice(0, i)), rawExif(jpeg(app1(own.slice(0, i))));
  assert.equal(withExif(new Uint8Array([1, 2]).buffer, own, true).byteLength, 2, "不是 JPEG 的原樣還回去");
});
