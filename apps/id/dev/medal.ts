/** 本機示範用的假獎章圖（真的圖是正式站上傳的，不放在程式庫裡）：一個圓牌＋下面一條名牌，看得出大小和位置就好。 */
import { crc32, deflateSync } from "node:zlib";

const chunk = (type: string, data: Buffer): Buffer => {
  const body = Buffer.concat([Buffer.from(type, "latin1"), data]);
  const out = Buffer.alloc(8 + body.length);
  out.writeUInt32BE(data.length, 0);
  body.copy(out, 4);
  out.writeUInt32BE(crc32(body), 4 + body.length);
  return out;
};
type Ink = readonly [number, number, number];
export function medalPng(width: number, height: number, ink: Ink): Uint8Array {
  const raw = Buffer.alloc((width * 4 + 1) * height);
  const [cx, cy, r] = [width / 2, height * 0.38, width * 0.42];
  for (let y = 0; y < height; y++)
    for (let x = 0; x < width; x++) {
      const d = Math.hypot(x - cx, y - cy) / r;
      const plate = y > height * 0.76 && y < height * 0.92 && Math.abs(x - cx) < width * 0.36;
      if (d > 1 && !plate) continue;
      const light = plate ? 0.82 : d > 0.86 ? 0.7 : 1.05 - 0.25 * ((x + y) / (width + height));
      raw.set([...ink.map((v) => Math.min(255, Math.round(v * light))), 255], y * (width * 4 + 1) + 1 + x * 4);
    }
  const head = Buffer.alloc(13);
  head.writeUInt32BE(width, 0);
  head.writeUInt32BE(height, 4);
  head.set([8, 6, 0, 0, 0], 8);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk("IHDR", head), chunk("IDAT", deflateSync(raw)), chunk("IEND", Buffer.alloc(0))]);
}
