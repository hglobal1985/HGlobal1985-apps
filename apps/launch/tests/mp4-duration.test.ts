import assert from "node:assert/strict";
import { test } from "node:test";
import { mp4Duration } from "../src/core/mp4-duration.ts";

const box = (type: string, body: Uint8Array) => {
  const b = new Uint8Array(8 + body.length);
  new DataView(b.buffer).setUint32(0, b.length);
  b.set([...type].map((c) => c.charCodeAt(0)), 4);
  b.set(body, 8);
  return b;
};
const cat = (...a: Uint8Array[]) => {
  const out = new Uint8Array(a.reduce((n, x) => n + x.length, 0));
  let p = 0;
  for (const x of a) (out.set(x, p), (p += x.length));
  return out;
};
const mvhd = (scale: number, dur: number) => {
  const b = new Uint8Array(100);
  const v = new DataView(b.buffer);
  v.setUint32(12, scale);
  v.setUint32(16, dur);
  return box("mvhd", b);
};
const reader = (file: Uint8Array) => async (o: number, l: number) => file.subarray(o, o + l);

test("影片長度：moov 在檔頭或檔尾都讀得到；不是影片回 0", async () => {
  const moov = box("moov", cat(box("udta", new Uint8Array(20)), mvhd(1000, 19_400)));
  const front = cat(box("ftyp", new Uint8Array(16)), moov, box("mdat", new Uint8Array(5000)));
  const back = cat(box("ftyp", new Uint8Array(16)), box("mdat", new Uint8Array(5000)), moov);
  assert.equal(await mp4Duration(reader(front), front.length), 19);
  assert.equal(await mp4Duration(reader(back), back.length), 19);
  const junk = new Uint8Array(300).fill(1);
  assert.equal(await mp4Duration(reader(junk), junk.length), 0);
});
