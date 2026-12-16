/**
 * 從照片原始檔讀出「拍攝日期」（EXIF DateTimeOriginal；沒有就用 CreateDate／DateTime），回傳 YYYY-MM-DD，讀不到回 null（杜杜龍 2026-12-16）。
 * 縮圖日期的順位：AI 辨識的活動日期 ＞ 這個拍攝日期 ＞ 上傳日期。壓縮後的照片不含 EXIF，所以要在壓縮前讀原檔。
 * 只找檔案前 512KB 裡的「Exif\0\0」＋TIFF 標頭（JPEG 的 APP1、HEIC／AVIF 的 Exif 區塊都是這個格式），不用額外套件。
 * EXIF 的時間是拍攝當地時間（台灣），所以直接取年月日、不換時區。
 */
export function exifTakenDate(buf: ArrayBuffer): string | null {
  try {
    const b = new Uint8Array(buf, 0, Math.min(buf.byteLength, 512 * 1024));
    const at = findExif(b);
    if (at < 0) return null;
    const t = at + 6; // TIFF 標頭起點
    const le = b[t] === 0x49 && b[t + 1] === 0x49;
    if (!le && !(b[t] === 0x4d && b[t + 1] === 0x4d)) return null;
    const u16 = (o: number) => (o + 1 < b.length ? (le ? b[o]! | (b[o + 1]! << 8) : (b[o]! << 8) | b[o + 1]!) : -1);
    const u32 = (o: number) => (o + 3 < b.length ? (le ? (b[o]! | (b[o + 1]! << 8) | (b[o + 2]! << 16)) + b[o + 3]! * 0x1000000 : b[o]! * 0x1000000 + ((b[o + 1]! << 16) | (b[o + 2]! << 8) | b[o + 3]!)) : -1);
    /** 讀一個 IFD：回傳 標籤 → 值的位置（ASCII 字串）或指標。 */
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
        if (type === 2) out.set(tag, count > 4 ? t + u32(e + 8) : e + 8); // ASCII：超過 4 個字元時是位置
        else if (type === 4) out.set(tag, u32(e + 8)); // LONG：子目錄指標
      }
      return out;
    };
    const ascii = (pos: number | undefined) => (pos === undefined || pos < 0 ? "" : String.fromCharCode(...b.subarray(pos, Math.min(b.length, pos + 19))));
    const ifd0 = ifd(u32(t + 4));
    const sub = ifd0.get(0x8769);
    const exif = sub !== undefined && sub > 0 ? ifd(sub) : new Map<number, number>();
    for (const s of [ascii(exif.get(0x9003)), ascii(exif.get(0x9004)), ascii(ifd0.get(0x0132))]) {
      const m = /^(\d{4})[:-](\d{2})[:-](\d{2})/.exec(s);
      if (!m) continue;
      const y = Number(m[1]);
      const mo = Number(m[2]);
      const d = Number(m[3]);
      if (y >= 1990 && y <= 2100 && mo >= 1 && mo <= 12 && d >= 1 && d <= 31) return `${m[1]}-${m[2]}-${m[3]}`;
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
