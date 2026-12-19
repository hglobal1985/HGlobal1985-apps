import { pdfCoverOf } from "@/features/locker/pdf-view";
import { probe } from "@/features/locker/locker-upload.web";

/**
 * 上傳前在瀏覽器裡做封面圖（杜杜龍 2026-12-19；檔案總管專用，檔案還在電腦裡，不用先傳上去）：
 * - Keynote／Pages／Numbers（.key／.pages／.numbers）：檔案本身是一包壓縮檔，裡面附了第一頁的預覽圖 preview.jpg——**只取這一張當封面**（杜杜龍定案：內文請使用者下載後用 Keynote 開啟）。
 * - PowerPoint／Word／Excel：有附縮圖（docProps/thumbnail.jpeg）就用；簡報順便讀出總頁數。
 * - PDF：把第一頁畫成封面，順便讀出總頁數。
 * - 影片：擷取一格畫面，順便讀出尺寸與長度。照片：縮成小圖。
 * 任何一步做不出來都不擋上傳（回空的，縮圖格會顯示檔案類型圖示）。
 */
export type CoverInfo = { cover: Blob | null; width: number; height: number; durationSec: number; pages: number };
const NONE: CoverInfo = { cover: null, width: 0, height: 0, durationSec: 0, pages: 0 };

export type Entry = { name: string; method: number; csize: number; off: number };
const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);
/** 讀壓縮檔的目錄（只讀檔案最後面那一小段，幾 GB 的 .key 也只讀幾百 KB）。 */
export async function zipEntries(file: Blob): Promise<Entry[]> {
  const tailLen = Math.min(file.size, 66_000);
  const tail = new DataView(await file.slice(file.size - tailLen).arrayBuffer());
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) return [];
  const size = u32(tail, e + 12), off = u32(tail, e + 16);
  if (off === 0xffffffff || size > 30_000_000) return []; // 超大的壓縮檔（zip64）不處理
  const dir = new DataView(await file.slice(off, off + size).arrayBuffer());
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let p = 0; p + 46 <= dir.byteLength && u32(dir, p) === 0x02014b50; ) {
    const n = u16(dir, p + 28), x = u16(dir, p + 30), c = u16(dir, p + 32);
    out.push({ name: dec.decode(new Uint8Array(dir.buffer, p + 46, n)), method: u16(dir, p + 10), csize: u32(dir, p + 20), off: u32(dir, p + 42) });
    p += 46 + n + x + c;
  }
  return out;
}
export async function zipRead(file: Blob, en: Entry): Promise<Blob | null> {
  if (en.csize > 40_000_000) return null;
  const head = new DataView(await file.slice(en.off, en.off + 30).arrayBuffer());
  if (head.byteLength < 30 || u32(head, 0) !== 0x04034b50) return null;
  const start = en.off + 30 + u16(head, 26) + u16(head, 28);
  const raw = file.slice(start, start + en.csize);
  if (en.method === 0) return raw;
  if (en.method !== 8 || typeof DecompressionStream === "undefined") return null;
  return new Response(raw.stream().pipeThrough(new DecompressionStream("deflate-raw"))).blob();
}
/** 把任何圖縮成長邊 640 的 JPEG（封面統一規格，2MB 以內）。 */
async function shrink(src: Blob): Promise<{ blob: Blob | null; w: number; h: number }> {
  try {
    const bmp = await createImageBitmap(src);
    const s = Math.min(1, 640 / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(2, Math.round(bmp.width * s));
    cv.height = Math.max(2, Math.round(bmp.height * s));
    const ctx = cv.getContext("2d")!;
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, cv.width, cv.height);
    ctx.drawImage(bmp, 0, 0, cv.width, cv.height);
    const w = bmp.width, h = bmp.height;
    bmp.close();
    return { blob: await new Promise<Blob | null>((r) => cv.toBlob((b) => r(b), "image/jpeg", 0.82)), w, h };
  } catch {
    return { blob: null, w: 0, h: 0 };
  }
}
/** 壓縮檔裡哪一個是封面（照順位）。 */
const COVER_NAMES = ["preview.jpg", "QuickLook/Thumbnail.jpg", "preview-web.jpg", "preview-micro.jpg", "docProps/thumbnail.jpeg", "docProps/thumbnail.jpg", "docProps/thumbnail.png", "Thumbnails/thumbnail.png"];

export async function coverOf(file: File): Promise<CoverInfo> {
  try {
    const name = file.name.toLowerCase();
    if (file.type.startsWith("video/")) {
      const v = await probe(file);
      return { cover: v.poster, width: v.w, height: v.h, durationSec: v.dur, pages: 0 };
    }
    if (file.type.startsWith("audio/")) {
      const dur = await new Promise<number>((ok) => {
        const a = document.createElement("audio");
        const url = URL.createObjectURL(file);
        const done = (n: number) => (URL.revokeObjectURL(url), ok(Number.isFinite(n) ? Math.round(n) : 0));
        a.preload = "metadata";
        a.onloadedmetadata = () => done(a.duration);
        a.onerror = () => done(0);
        setTimeout(() => done(0), 6000);
        a.src = url;
      });
      return { ...NONE, durationSec: dur };
    }
    if (file.type.startsWith("image/") && !/svg/.test(file.type)) {
      const s = await shrink(file);
      return { ...NONE, cover: s.blob, width: s.w, height: s.h };
    }
    if (/\.pdf$/.test(name) || file.type === "application/pdf") {
      const p = await pdfCoverOf(file);
      return { ...NONE, cover: p.cover, pages: p.pages };
    }
    if (/\.(key|pages|numbers|pptx|ppsx|docx|xlsx|odp|odt|ods)$/.test(name)) {
      const list = await zipEntries(file);
      const hit = COVER_NAMES.map((n) => list.find((e) => e.name === n)).find(Boolean);
      const img = hit ? await zipRead(file, hit) : null;
      const s = img ? await shrink(img) : { blob: null, w: 0, h: 0 };
      // 簡報頁數：PowerPoint 記在 docProps/app.xml；Keynote 沒有記，不顯示。
      let pages = 0;
      const app = /\.(pptx|ppsx)$/.test(name) ? list.find((e) => e.name === "docProps/app.xml") : null;
      if (app) pages = Number(/<Slides>(\d+)<\/Slides>/.exec((await (await zipRead(file, app))?.text()) ?? "")?.[1] ?? 0);
      return { ...NONE, cover: s.blob, pages };
    }
  } catch {
    // 做不出封面不擋上傳
  }
  return NONE;
}
