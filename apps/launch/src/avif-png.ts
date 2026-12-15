// 縮小畫素與包成 PNG（avif-decode.ts 用；純計算、不需要 wasm，本機測試也能跑）。

/** 縮小（區域平均，畫質接近一般看圖軟體的縮圖）。 */
export function shrink(src: Uint8ClampedArray, sw: number, sh: number, dw: number, dh: number): { data: Uint8ClampedArray; width: number; height: number } {
  const dst = new Uint8ClampedArray(dw * dh * 4);
  const fx = sw / dw;
  const fy = sh / dh;
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.min(sh, Math.floor((y + 1) * fy)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.min(sw, Math.floor((x + 1) * fx)));
      let r = 0, g = 0, b = 0, a = 0;
      for (let yy = y0; yy < y1; yy++) {
        let i = (yy * sw + x0) * 4;
        for (let xx = x0; xx < x1; xx++, i += 4) {
          r += src[i]!;
          g += src[i + 1]!;
          b += src[i + 2]!;
          a += src[i + 3]!;
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      const o = (y * dw + x) * 4;
      dst[o] = r / n;
      dst[o + 1] = g / n;
      dst[o + 2] = b / n;
      dst[o + 3] = a / n;
    }
  }
  return { data: dst, width: dw, height: dh };
}

// ---------- 最簡單的 PNG（不壓縮，只給轉檔服務讀，不存檔） ----------

const CRC_TABLE = (() => {
  const t = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    t[n] = c >>> 0;
  }
  return t;
})();
function crc32(bytes: Uint8Array, start: number, end: number): number {
  let c = 0xffffffff;
  for (let i = start; i < end; i++) c = CRC_TABLE[(c ^ bytes[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

/** RGBA 畫素 → PNG（zlib 用「不壓縮」區塊，速度最快）。 */
export function encodePng(rgba: Uint8ClampedArray, width: number, height: number): Uint8Array {
  const row = width * 4 + 1;
  const raw = row * height;
  const blocks = Math.max(1, Math.ceil(raw / 65535));
  const zlen = 2 + raw + blocks * 5 + 4;
  const total = 8 + (12 + 13) + (12 + zlen) + 12;
  const out = new Uint8Array(total);
  const dv = new DataView(out.buffer);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
  let p = 8;
  const chunk = (type: string, len: number, fill: (at: number) => void) => {
    dv.setUint32(p, len);
    for (let i = 0; i < 4; i++) out[p + 4 + i] = type.charCodeAt(i);
    fill(p + 8);
    dv.setUint32(p + 8 + len, crc32(out, p + 4, p + 8 + len));
    p += 12 + len;
  };
  chunk("IHDR", 13, (at) => {
    dv.setUint32(at, width);
    dv.setUint32(at + 4, height);
    out[at + 8] = 8; // 每個顏色 8 位元
    out[at + 9] = 6; // RGBA
  });
  chunk("IDAT", zlen, (at) => {
    out[at] = 0x78;
    out[at + 1] = 0x01;
    let q = at + 2;
    let a = 1, b = 0; // adler32
    let left = raw;
    let y = 0, x = -1; // x = -1 表示這一列開頭的過濾位元組（0＝不過濾）
    while (left > 0) {
      const n = Math.min(65535, left);
      left -= n;
      out[q] = left === 0 ? 1 : 0;
      out[q + 1] = n & 0xff;
      out[q + 2] = n >>> 8;
      out[q + 3] = ~n & 0xff;
      out[q + 4] = (~n >>> 8) & 0xff;
      q += 5;
      for (let i = 0; i < n; i++) {
        let v: number;
        if (x < 0) v = 0;
        else v = rgba[y * width * 4 + x]!;
        out[q++] = v;
        a = (a + v) % 65521;
        b = (b + a) % 65521;
        if (++x === width * 4) {
          x = -1;
          y++;
        }
      }
    }
    dv.setUint32(q, ((b << 16) | a) >>> 0);
  });
  chunk("IEND", 0, () => undefined);
  return out;
}
