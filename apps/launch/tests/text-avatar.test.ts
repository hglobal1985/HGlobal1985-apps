import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateSync } from "node:zlib";
import { isTextAvatar, looksLikeTextAvatar } from "../src/core/text-avatar.ts";

/** 做一張 32×32 的 RGB PNG（每列濾波 0），像素由 paint(x, y) 決定。 */
function png(paint: (x: number, y: number) => [number, number, number]): Uint8Array {
  const w = 32;
  const h = 32;
  const raw = Buffer.alloc((w * 3 + 1) * h);
  for (let y = 0; y < h; y++) {
    raw[y * (w * 3 + 1)] = 0;
    for (let x = 0; x < w; x++) raw.set(paint(x, y), y * (w * 3 + 1) + 1 + x * 3);
  }
  const crc = (b: Buffer) => {
    let c = ~0;
    for (const v of b) {
      c ^= v;
      for (let k = 0; k < 8; k++) c = c & 1 ? (c >>> 1) ^ 0xedb88320 : c >>> 1;
    }
    return ~c >>> 0;
  };
  const chunk = (t: string, d: Buffer) => {
    const len = Buffer.alloc(4);
    len.writeUInt32BE(d.length);
    const body = Buffer.concat([Buffer.from(t, "latin1"), d]);
    const c = Buffer.alloc(4);
    c.writeUInt32BE(crc(body));
    return Buffer.concat([len, body, c]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return new Uint8Array(Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", ihdr), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]));
}

const teal: [number, number, number] = [0, 137, 123];
const mix = (t: number): [number, number, number] => teal.map((v) => Math.round(v + t * (255 - v))) as [number, number, number];

test("文字大頭照：彩色底＋白字（含反鋸齒過渡色）判斷為文字頭像", async () => {
  const letter = png((x, y) => (x >= 12 && x <= 19 && y >= 8 && y <= 23 ? mix(1) : x === 11 || x === 20 ? mix(0.5) : teal));
  assert.equal(await looksLikeTextAvatar(letter), true);
});

test("文字大頭照：只有底色沒有字、白底插畫、彩色圖都不算", async () => {
  assert.equal(await looksLikeTextAvatar(png(() => teal)), false);
  assert.equal(await looksLikeTextAvatar(png((x, y) => (x > 10 && x < 20 && y > 10 && y < 20 ? [200, 30, 30] : [250, 250, 250]))), false);
  assert.equal(await looksLikeTextAvatar(png((x, y) => [x * 8, y * 8, (x + y) * 4])), false);
  assert.equal(await looksLikeTextAvatar(png((x, y) => (x >= 12 && x <= 19 && y >= 8 && y <= 23 ? [240, 200, 30] : teal))), false);
});

test("文字大頭照：不是 PNG（照片是 JPEG）或壞檔一律不算；非 Google 網址不檢查", async () => {
  assert.equal(await looksLikeTextAvatar(new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3])), false);
  assert.equal(await looksLikeTextAvatar(new Uint8Array([137, 80, 78, 71, 13, 10, 26, 10, 0, 0])), false);
  assert.equal(await isTextAvatar("https://id.hglobal1985.com/avatar/x?v=1"), false);
  assert.equal(await isTextAvatar(""), false);
  assert.equal(await isTextAvatar(null), false);
});

test("國碼補中文：TW→台灣（TW）、BE→比利時（BE）、空白＝（未知）、特殊代碼", async () => {
  const { countryLabel } = await import("../src/country-name.ts");
  assert.equal(countryLabel("TW"), "台灣（TW）");
  assert.equal(countryLabel("be"), "比利時（BE）");
  assert.equal(countryLabel(""), "（未知）");
  assert.equal(countryLabel("T1"), "Tor 匿名網路（T1）");
  assert.equal(countryLabel("Taiwan"), "Taiwan");
});
