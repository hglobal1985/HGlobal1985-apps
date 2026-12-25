/**
 * 讀大型 Office 檔（docx、pptx、xlsx 其實都是 zip），不必整個下載：先抓最後面的目錄，再分段只拿需要的。
 * 影片、聲音不抓（這裡不播放，留空位）；整份超過 24 MB 時，大張的圖先縮小，手機記憶體才撐得住。
 * 最後在瀏覽器裡組成一個「瘦身版」交給檢視元件畫。全程只連自己的網站。
 */
export type Entry = { name: string; nameBytes: Uint8Array; flags: number; method: number; crc: number; csize: number; usize: number; off: number; end: number };
export type Range = (from: number, to: number) => Promise<{ buf: ArrayBuffer; total: number }>;

export const rangeOf = (url: string): Range => async (from, to) => {
  const r = await fetch(url, { headers: { range: `bytes=${from}-${to}` }, credentials: "include" });
  if (r.status !== 206) throw new Error("檔案讀不到，請關掉再打開一次");
  return { buf: await r.arrayBuffer(), total: Number(/\/(\d+)$/.exec(r.headers.get("content-range") ?? "")?.[1] ?? 0) };
};

/** 目錄最多多大：再大的手機也開不動。 */
const DIR_MAX = 16 * 1024 * 1024;
export async function zipDir(read: Range): Promise<Entry[]> {
  const { total } = await read(0, 0);
  if (!total) throw new Error("檔案讀不到，請關掉再打開一次");
  const from = Math.max(0, total - 66_000);
  const tail = new DataView((await read(from, total - 1)).buf);
  let e = tail.byteLength - 22;
  while (e >= 0 && tail.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) throw new Error("這個檔案可能是舊版格式，或有密碼，沒辦法在這裡看");
  const [size, off] = [tail.getUint32(e + 12, true), tail.getUint32(e + 16, true)];
  if (off === 0xffffffff || size > DIR_MAX) throw new Error("檔案太大，沒辦法在這裡看");
  const dir = off >= from ? new DataView(tail.buffer, off - from, Math.min(size, tail.byteLength - (off - from))) : new DataView((await read(off, off + size - 1)).buf);
  const list = entriesIn(dir);
  if (list.some((x) => x.flags & 1)) throw new Error("這個檔案有密碼保護，沒辦法在這裡看");
  // 每一項在檔案裡佔的範圍：到下一項開頭為止（最後一項到目錄開頭）。
  const by = [...list].sort((a, b) => a.off - b.off);
  by.forEach((x, i) => (x.end = by[i + 1]?.off ?? off));
  return list;
}
function entriesIn(dir: DataView): Entry[] {
  const out: Entry[] = [];
  const text = new TextDecoder();
  let p = 0;
  while (p + 46 <= dir.byteLength && dir.getUint32(p, true) === 0x02014b50) {
    const [n, extra, note] = [dir.getUint16(p + 28, true), dir.getUint16(p + 30, true), dir.getUint16(p + 32, true)];
    const nameBytes = new Uint8Array(dir.buffer.slice(dir.byteOffset + p + 46, dir.byteOffset + p + 46 + n) as ArrayBuffer);
    out.push({
      name: text.decode(nameBytes), nameBytes, flags: dir.getUint16(p + 8, true), method: dir.getUint16(p + 10, true),
      crc: dir.getUint32(p + 16, true), csize: dir.getUint32(p + 20, true), usize: dir.getUint32(p + 24, true), off: dir.getUint32(p + 42, true), end: 0,
    });
    p += 46 + n + extra + note;
  }
  return out;
}

/** 從「一項的完整範圍」裡取出內容（跳過開頭的檔頭）。 */
function bodyOf(span: Uint8Array, en: Entry): Uint8Array {
  const v = new DataView(span.buffer, span.byteOffset, span.byteLength);
  if (span.byteLength < 30 || v.getUint32(0, true) !== 0x04034b50) throw new Error("檔案內容壞了，請按「下載」試試看");
  const start = 30 + v.getUint16(26, true) + v.getUint16(28, true);
  return span.subarray(start, start + en.csize);
}
/** 一次抓好幾項：相鄰的合併成一段，減少來回次數。got 每抓完一段回報多少位元組。 */
export async function readEntries(read: Range, list: readonly Entry[], got?: (bytes: number) => void): Promise<Map<Entry, Uint8Array>> {
  const out = new Map<Entry, Uint8Array>();
  const parts: Entry[][] = [];
  for (const en of [...list].sort((a, b) => a.off - b.off)) {
    const g = parts.at(-1);
    if (g && en.off - g.at(-1)!.end <= 65_536 && en.end - g[0]!.off <= 8 * 1024 * 1024) g.push(en);
    else parts.push([en]);
  }
  let next = 0;
  const work = async () => {
    for (let g = parts[next++]; g; g = parts[next++]) {
      const from = g[0]!.off;
      const buf = new Uint8Array((await read(from, g.at(-1)!.end - 1)).buf);
      for (const en of g) out.set(en, bodyOf(buf.subarray(en.off - from, en.end - from), en));
      got?.(buf.byteLength);
    }
  };
  await Promise.all([work(), work(), work(), work()]);
  return out;
}
export async function inflate(en: Entry, data: Uint8Array): Promise<Uint8Array> {
  if (en.method === 0) return data;
  if (en.method !== 8 || typeof DecompressionStream === "undefined") throw new Error("這個瀏覽器太舊，沒辦法在這裡看，請按「下載」");
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

let table: Uint32Array | null = null;
function crc32(d: Uint8Array): number {
  table ??= Uint32Array.from({ length: 256 }, (_, n) => {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    return c >>> 0;
  });
  let c = 0xffffffff;
  for (const x of d) c = table[(c ^ x) & 0xff]! ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
export type Piece = { en: Pick<Entry, "nameBytes" | "flags">; method: number; crc: number; usize: number; data: Uint8Array };
export function writeZip(pieces: readonly Piece[]): ArrayBuffer {
  const heads: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let off = 0;
  for (const p of pieces) {
    const n = p.en.nameBytes;
    const flags = p.en.flags & 0x800;
    const h = new Uint8Array(30 + n.length);
    const v = new DataView(h.buffer);
    v.setUint32(0, 0x04034b50, true);
    [20, flags, p.method].forEach((x, i) => v.setUint16(4 + i * 2, x, true));
    [p.crc, p.data.length, p.usize].forEach((x, i) => v.setUint32(14 + i * 4, x, true));
    v.setUint16(26, n.length, true);
    h.set(n, 30);
    const d = new Uint8Array(46 + n.length);
    const w = new DataView(d.buffer);
    w.setUint32(0, 0x02014b50, true);
    [20, 20, flags, p.method].forEach((x, i) => w.setUint16(4 + i * 2, x, true));
    [p.crc, p.data.length, p.usize].forEach((x, i) => w.setUint32(16 + i * 4, x, true));
    w.setUint16(28, n.length, true);
    w.setUint32(42, off, true);
    d.set(n, 46);
    heads.push(h, p.data);
    dir.push(d);
    off += h.length + p.data.length;
  }
  const size = dir.reduce((s, x) => s + x.length, 0);
  const end = new Uint8Array(22);
  const v = new DataView(end.buffer);
  v.setUint32(0, 0x06054b50, true);
  v.setUint16(8, pieces.length, true);
  v.setUint16(10, pieces.length, true);
  v.setUint32(12, size, true);
  v.setUint32(16, off, true);
  const all = new Uint8Array(off + size + 22);
  let at = 0;
  for (const x of [...heads, ...dir, end]) {
    all.set(x, at);
    at += x.length;
  }
  return all.buffer;
}
export { crc32 };
