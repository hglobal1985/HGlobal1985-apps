/** 看圖片檔案本身：真正的格式、寬高、縮小、包成 PNG。純計算，測試直接跑。 */

export type RealImage = "jpeg" | "png" | "webp" | "avif" | "gif";

const text = (b: Uint8Array, at: number, n: number): string => String.fromCharCode(...b.subarray(at, at + n));
/** 看檔案開頭判斷真正的格式：有些檔名寫 .avif、內容其實是 WebP，不能相信副檔名。 */
export function realImage(b: Uint8Array): RealImage | null {
  if (b.length < 12) return null;
  if (b[0] === 0xff && b[1] === 0xd8 && b[2] === 0xff) return "jpeg";
  if (b[0] === 0x89 && text(b, 1, 3) === "PNG") return "png";
  if (text(b, 0, 4) === "RIFF" && text(b, 8, 4) === "WEBP") return "webp";
  if (text(b, 0, 3) === "GIF") return "gif";
  return text(b, 4, 4) === "ftyp" && /^avi[fs]$/.test(text(b, 8, 4)) ? "avif" : null;
}
export const extOf = (t: RealImage): string => (t === "jpeg" ? "jpg" : t);

export type Size = { width: number; height: number };
const u16 = (b: Uint8Array, i: number) => (b[i]! << 8) | b[i + 1]!;
const u24le = (b: Uint8Array, i: number) => b[i]! | (b[i + 1]! << 8) | (b[i + 2]! << 16);
const u32 = (b: Uint8Array, i: number) => ((b[i]! << 24) | (b[i + 1]! << 16) | (b[i + 2]! << 8) | b[i + 3]!) >>> 0;
const some = (width: number, height: number): Size | null => (width && height ? { width, height } : null);

/** 只讀檔頭就知道寬高，不用把整張圖解開。讀不出來＝null。 */
export function imageSize(b: Uint8Array): Size | null {
  switch (realImage(b)) {
    case "png":
      return b.length >= 24 ? some(u32(b, 16), u32(b, 20)) : null;
    case "gif":
      return some(b[6]! | (b[7]! << 8), b[8]! | (b[9]! << 8));
    case "jpeg":
      return jpegSize(b);
    case "webp":
      return webpSize(b);
    case "avif":
      return avifSize(b);
    default:
      return null;
  }
}
function jpegSize(b: Uint8Array): Size | null {
  for (let i = 2; i + 9 < b.length; ) {
    const m = b[i + 1]!;
    if (b[i] !== 0xff || m === 0xff) {
      i++;
      continue;
    }
    if (m === 0xd8 || m === 0x01 || (m >= 0xd0 && m <= 0xd7)) {
      i += 2;
      continue;
    }
    // SOF0～SOF15 那一段寫著寬高（扣掉三種不是的）
    if (m >= 0xc0 && m <= 0xcf && m !== 0xc4 && m !== 0xc8 && m !== 0xcc) return some(u16(b, i + 7), u16(b, i + 5));
    const len = u16(b, i + 2);
    if (len < 2) return null;
    i += 2 + len;
  }
  return null;
}
function webpSize(b: Uint8Array): Size | null {
  if (b.length < 30) return null;
  const kind = text(b, 12, 4);
  if (kind === "VP8X") return { width: 1 + u24le(b, 24), height: 1 + u24le(b, 27) };
  if (kind === "VP8 ") return some((b[26]! | (b[27]! << 8)) & 0x3fff, (b[28]! | (b[29]! << 8)) & 0x3fff);
  if (kind !== "VP8L") return null;
  const bits = b[21]! | (b[22]! << 8) | (b[23]! << 16) | (b[24]! << 24);
  return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >>> 14) & 0x3fff) };
}
/** AVIF 的寬高寫在開頭一個叫 ispe 的小格子裡；有好幾個時（縮圖、透明層）取最大的。 */
function avifSize(b: Uint8Array): Size | null {
  let best: Size | null = null;
  const end = Math.min(b.length - 16, 4096);
  for (let i = 0; i < end; i++) {
    if (b[i] !== 0x69 || text(b, i, 4) !== "ispe") continue;
    const s = some(u32(b, i + 8), u32(b, i + 12));
    if (s && (!best || s.width * s.height > best.width * best.height)) best = s;
  }
  return best;
}

type Pixels = { data: Uint8ClampedArray; width: number; height: number };
/** 縮小：每一格取原圖那一塊的平均，和看圖軟體的縮圖差不多。 */
export function shrinkPixels(src: Pixels, dw: number, dh: number): Pixels {
  const dst = new Uint8ClampedArray(dw * dh * 4);
  const { data, width: sw, height: sh } = src;
  const [fx, fy] = [sw / dw, sh / dh];
  for (let y = 0; y < dh; y++) {
    const y0 = Math.floor(y * fy);
    const y1 = Math.max(y0 + 1, Math.min(sh, Math.floor((y + 1) * fy)));
    for (let x = 0; x < dw; x++) {
      const x0 = Math.floor(x * fx);
      const x1 = Math.max(x0 + 1, Math.min(sw, Math.floor((x + 1) * fx)));
      let [r, g, b, a] = [0, 0, 0, 0];
      for (let yy = y0; yy < y1; yy++) {
        for (let i = (yy * sw + x0) * 4, end = (yy * sw + x1) * 4; i < end; i += 4) {
          r += data[i]!;
          g += data[i + 1]!;
          b += data[i + 2]!;
          a += data[i + 3]!;
        }
      }
      const n = (y1 - y0) * (x1 - x0);
      dst.set([r / n, g / n, b / n, a / n], (y * dw + x) * 4);
    }
  }
  return { data: dst, width: dw, height: dh };
}

const CRC = Uint32Array.from({ length: 256 }, (_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
function crc32(b: Uint8Array, from: number, to: number): number {
  let c = 0xffffffff;
  for (let i = from; i < to; i++) c = CRC[(c ^ b[i]!) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
/** 畫素包成最簡單的 PNG（不壓縮）：只給縮圖服務讀，不存檔。 */
export function encodePng({ data, width, height }: Pixels): Uint8Array {
  const raw = (width * 4 + 1) * height;
  const zlen = 2 + raw + Math.max(1, Math.ceil(raw / 65535)) * 5 + 4;
  const out = new Uint8Array(8 + 25 + 12 + zlen + 12);
  const dv = new DataView(out.buffer);
  out.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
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
    out.set([8, 6], at + 8); // 每色 8 位元、有透明
  });
  chunk("IDAT", zlen, (at) => {
    out.set([0x78, 0x01], at);
    let q = at + 2;
    let [a, b, left, y, x] = [1, 0, raw, 0, -1]; // x＝-1：每一列開頭要放一個 0
    while (left > 0) {
      const n = Math.min(65535, left);
      left -= n;
      out.set([left === 0 ? 1 : 0, n & 0xff, n >>> 8, ~n & 0xff, (~n >>> 8) & 0xff], q);
      q += 5;
      for (let i = 0; i < n; i++) {
        const v = x < 0 ? 0 : data[y * width * 4 + x]!;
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
