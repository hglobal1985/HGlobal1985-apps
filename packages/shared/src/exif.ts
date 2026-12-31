/**
 * 從照片原本的檔案讀什麼時候拍的、用什麼拍的（EXIF）；讀不到回 null。壓縮以後就沒有了，所以要在壓縮前讀。
 * 只找前 512 KB 裡的「Exif」那一段（JPEG、HEIC、AVIF 都是同一種寫法）；寫的是拍照當地的時間，直接拿年月日，不換時區。
 */
export type Shot = { /** 哪一天，YYYY-MM-DD。 */ on: string; /** 給人看的：2026/12/20 10:33。 */ taken: string; make: string; model: string; /** 檔案裡只有最後修改的時間（做圖軟體存檔），不是拍下來的那一刻。 */ saved?: true };
/** 存進照片資訊的那幾格：真的是拍攝時間的記 taken；只有存檔時間的記 saved，不可以當成那一天（海報是做圖那天，不是活動那天）。 */
export const shotFields = (x: Shot | null): Record<string, string> => (x ? { [x.saved ? "saved" : "taken"]: x.taken, make: x.make, model: x.model } : {});
/** 只要日期。 */
export const exifDate = (buf: ArrayBuffer): string | null => exifOf(buf)?.on ?? null;
export function exifOf(buf: ArrayBuffer): Shot | null {
  try {
    const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 512 * 1024));
    const at = findExif(b);
    if (at < 0) return null;
    const t = at + 6;
    const le = b[t] === 0x49 && b[t + 1] === 0x49;
    if (!le && !(b[t] === 0x4d && b[t + 1] === 0x4d)) return null;
    const u16 = (o: number) => (o + 1 < b.length ? (le ? b[o]! | (b[o + 1]! << 8) : (b[o]! << 8) | b[o + 1]!) : -1);
    const u32 = (o: number) => (o + 3 < b.length ? (le ? (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16)) + b[o + 3]! * 0x1000000 : b[o]! * 0x1000000 + ((b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!)) : -1);
    /** 讀一個目錄：標籤 → 內容在哪裡。 */
    const ifd = (off: number) => {
      const out = new Map<number, number>();
      const n = u16(t + off);
      if (n < 0 || n > 500) return out;
      for (let i = 0; i < n; i++) {
        const e = t + off + 2 + i * 12;
        const tag = u16(e);
        const type = u16(e + 2);
        const count = u32(e + 4);
        if (tag < 0) break;
        if (type === 2) out.set(tag, count > 4 ? t + u32(e + 8) : e + 8); // 文字：超過 4 個字時存的是位置
        else if (type === 4) out.set(tag, u32(e + 8)); // 子目錄在哪裡
      }
      return out;
    };
    const ascii = (pos: number | undefined) => (pos === undefined || pos < 0 ? "" : String.fromCharCode(...b.subarray(pos, Math.min(b.length, pos + 19))));
    const word = (pos: number | undefined) => ascii(pos).split("\0")[0]!.replace(/[^\x20-\x7e]/g, "").trim();
    const ifd0 = ifd(u32(t + 4));
    const sub = ifd0.get(0x8769);
    const exif = sub !== undefined && sub > 0 ? ifd(sub) : new Map<number, number>();
    for (const [i, s] of [ascii(exif.get(0x9003)), ascii(exif.get(0x9004)), ascii(ifd0.get(0x0132))].entries()) {
      const m = /^(\d{4})[:-](\d{2})[:-](\d{2})(?: (\d{2}:\d{2}))?/.exec(s);
      if (!m) continue;
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (y >= 1990 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return { on: `${m[1]}-${m[2]}-${m[3]}`, taken: `${m[1]}/${m[2]}/${m[3]}${m[4] ? ` ${m[4]}` : ""}`, make: word(ifd0.get(0x010f)), model: word(ifd0.get(0x0110)), ...(i === 2 ? { saved: true as const } : {}) };
    }
    return null;
  } catch {
    return null;
  }
}

function findExif(b: Uint8Array): number {
  for (let i = 0; i + 10 < b.length; i++) {
    if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && b[i + 4] === 0 && b[i + 5] === 0) return i;
  }
  return -1;
}
