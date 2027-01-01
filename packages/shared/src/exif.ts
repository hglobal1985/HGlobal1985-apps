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

// ───────────── 整段 EXIF 搬家 ─────────────
// 縮小、壓縮都會把 EXIF 弄掉。杜杜龍 2027-01-01：上傳的照片要完整保留原檔的 EXIF，任何人下載到的都有（包括拍攝地點），所以縮圖前整段抄出來，縮好再原封不動接回去。

/** 每一種內容佔幾個位元組。 */
const SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8, 4];
const SUBS = new Set([0x8769, 0x8825, 0xa005]);
/** JPEG 的一段最多這麼長（扣掉「Exif」那六個字和長度兩個字）。 */
const MOST = 65_535 - 8;
type Tiff = { le: boolean; u16: (o: number) => number; u32: (o: number) => number };
function tiffOf(b: Uint8Array): Tiff | null {
  const le = b[0] === 0x49 && b[1] === 0x49;
  if (b.length < 8 || (!le && !(b[0] === 0x4d && b[1] === 0x4d))) return null;
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  return { le, u16: (o) => (o >= 0 && o + 2 <= b.length ? v.getUint16(o, le) : 0), u32: (o) => (o >= 0 && o + 4 <= b.length ? v.getUint32(o, le) : 0) };
}
/** 走過每一個目錄的每一格：標籤、型別、幾個、內容在哪裡、這一格自己在哪裡。 */
function walk(b: Uint8Array, see: (x: { tag: number; type: number; count: number; at: number; entry: number; dir: number; ifd: string }) => void): number {
  const t = tiffOf(b);
  if (!t) return 0;
  let end = 8;
  const done = new Set<number>();
  const dir = (off: number, ifd: string): void => {
    if (!off || off + 2 > b.length || done.has(off) || done.size > 12) return;
    done.add(off);
    const n = t.u16(off);
    if (n > 500) return;
    let thumb = [0, 0];
    for (let i = 0; i < n; i++) {
      const entry = off + 2 + i * 12;
      const [tag, type, count] = [t.u16(entry), t.u16(entry + 2), t.u32(entry + 4)];
      const long = (SIZE[type] ?? 1) * count;
      const at = long > 4 ? t.u32(entry + 8) : entry + 8;
      if (at + long <= b.length) end = Math.max(end, at + long);
      see({ tag, type, count, at, entry, dir: off, ifd });
      if (SUBS.has(tag)) dir(t.u32(entry + 8), tag === 0x8825 ? "gps" : "exif");
      if (tag === 0x0201) thumb = [t.u32(entry + 8), thumb[1]!];
      if (tag === 0x0202) thumb = [thumb[0]!, t.u32(entry + 8)];
    }
    end = Math.max(end, off + 2 + n * 12 + 4, thumb[0]! + thumb[1]! <= b.length ? thumb[0]! + thumb[1]! : 0);
    if (ifd === "main") dir(t.u32(off + 2 + n * 12), "thumb");
  };
  dir(t.u32(4), "main");
  return Math.min(end, b.length);
}
/** 原檔裡整段的 EXIF（從 II／MM 開始）；沒有、太長放不進 JPEG 的回 null。 */
export function rawExif(buf: ArrayBuffer | Uint8Array): Uint8Array<ArrayBuffer> | null {
  const b = buf instanceof Uint8Array ? buf : new Uint8Array(buf);
  const seg = b[0] === 0xff && b[1] === 0xd8 ? jpegExif(b) : null;
  const from = seg ? seg.at + 10 : findExif(b) + 6;
  if (from < 6) return null;
  const all = b.subarray(from, seg ? seg.at + 2 + seg.long : undefined);
  // JPEG 寫了這一段多長；HEIC、AVIF 沒有，從目錄算到最後一格內容。
  const long = seg ? all.length : walk(all.subarray(0, 4 * 1024 * 1024), () => undefined);
  return long > 8 && long <= MOST && tiffOf(all) ? new Uint8Array(all.subarray(0, long)) : null;
}
/** JPEG 裡 EXIF 那一段在哪裡、多長（含長度那兩個字）。 */
function jpegExif(b: Uint8Array): { at: number; long: number } | null {
  for (let i = 2; i + 10 < b.length && b[i] === 0xff && b[i + 1] !== 0xda; ) {
    const long = (b[i + 2]! << 8) | b[i + 3]!;
    if (long < 2) return null;
    if (b[i + 1] === 0xe1 && findExif(b.subarray(i + 4, i + 15)) === 0) return { at: i, long };
    i += 2 + long;
  }
  return null;
}
/** 把 EXIF 接進 JPEG（原本有的換掉）。upright＝圖已經轉正了：方向那一格改成「不用轉」，不然會轉兩次；其他一個字都不動。不是 JPEG 的原樣還回去。 */
export function withExif(jpeg: ArrayBuffer, exif: Uint8Array | null, upright: boolean): ArrayBuffer {
  const b = new Uint8Array(jpeg);
  if (!exif || exif.length > MOST || b[0] !== 0xff || b[1] !== 0xd8) return jpeg;
  const own = new Uint8Array(exif);
  if (upright) walk(own, ({ tag, entry, ifd }) => void (tag === 0x0112 && ifd === "main" && new DataView(own.buffer).setUint16(entry + 8, 1, tiffOf(own)!.le)));
  const had = jpegExif(b);
  const rest = had ? [b.subarray(2, had.at), b.subarray(had.at + 2 + had.long)] : [b.subarray(2)];
  const long = own.length + 8;
  const parts = [new Uint8Array([0xff, 0xd8, 0xff, 0xe1, long >> 8, long & 255, 0x45, 0x78, 0x69, 0x66, 0, 0]), own, ...rest];
  const out = new Uint8Array(parts.reduce((n, x) => n + x.length, 0));
  parts.reduce((at, x) => (out.set(x, at), at + x.length), 0);
  return out.buffer;
}
/** 照片資訊多寫的幾格：在哪裡拍的、鏡頭、光圈、快門、感光度、焦距。沒有的不寫。 */
export function exifMore(exif: Uint8Array | null): Record<string, string | number> {
  const out: Record<string, string | number> = {};
  const t = exif && tiffOf(exif);
  if (!exif || !t) return out;
  const ratio = (at: number): number => t.u32(at) / (t.u32(at + 4) || NaN);
  const text = (at: number, n: number): string => String.fromCharCode(...exif.subarray(at, at + Math.min(n, 80))).split("\0")[0]!.replace(/[^\x20-\x7e]/g, "").trim();
  const gps: { side: Record<number, string>; at: Record<number, number> } = { side: {}, at: {} };
  walk(exif, ({ tag, type, count, at, ifd }) => {
    if (ifd === "gps") {
      if (tag === 1 || tag === 3) gps.side[tag] = text(at, count);
      if ((tag === 2 || tag === 4) && count === 3) gps.at[tag] = ratio(at) + ratio(at + 8) / 60 + ratio(at + 16) / 3600;
    } else if (ifd === "exif") {
      const n = type === 5 ? ratio(at) : type === 3 ? t.u16(at) : NaN;
      if (tag === 0xa434) out.lens = text(at, count);
      if (!(n > 0)) return;
      if (tag === 0x829d) out.f = `f/${Math.round(n * 10) / 10}`;
      if (tag === 0x829a) out.speed = n < 0.5 ? `1/${Math.round(1 / n)} 秒` : `${Math.round(n * 10) / 10} 秒`;
      if (tag === 0x8827) out.iso = n;
      if (tag === 0x920a) out.mm = `${Math.round(n * 10) / 10} mm`;
    }
  });
  const [lat, lng] = [gps.at[2], gps.at[4]];
  if (lat !== undefined && lng !== undefined && Number.isFinite(lat) && Number.isFinite(lng) && (lat || lng)) {
    const six = (n: number): number => Math.round(n * 1e6) / 1e6;
    Object.assign(out, { lat: six(gps.side[1] === "S" ? -lat : lat), lng: six(gps.side[3] === "W" ? -lng : lng) });
  }
  return Object.fromEntries(Object.entries(out).filter(([, v]) => v !== ""));
}

function findExif(b: Uint8Array): number {
  for (let i = 0; i + 10 < b.length; i++) {
    if (b[i] === 0x45 && b[i + 1] === 0x78 && b[i + 2] === 0x69 && b[i + 3] === 0x66 && b[i + 4] === 0 && b[i + 5] === 0) return i;
  }
  return -1;
}
