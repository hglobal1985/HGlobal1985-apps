import { fileTypeOf } from "@/api/client";
import { pdfCoverOf, pdfCoverAt } from "@/features/locker/pdf-view";
import { probe, probeAt } from "@/features/locker/locker-upload.web";

/**
 * 上傳前在瀏覽器裡做封面圖（杜杜龍 2026-12-19；檔案總管專用，檔案還在電腦裡，不用先傳上去）：
 * - Keynote／Pages／Numbers（.key／.pages／.numbers）：檔案本身是一包壓縮檔，裡面附了第一頁的預覽圖 preview.jpg——**只取這一張當封面**（杜杜龍定案：內文請使用者下載後用 Keynote 開啟）。
 * - PowerPoint／Word／Excel：有附縮圖（docProps/thumbnail.jpeg）就用；簡報順便讀出總頁數。
 * - PDF：把第一頁畫成封面，順便讀出總頁數。
 * - 影片：擷取一格畫面，順便讀出尺寸與長度。照片：縮成小圖。
 * - 杜杜龍 2026-12-19「做得到的先做」補上：沒附縮圖的 Word／Excel／PowerPoint、.rtf .txt .csv .md 畫成「文字頁」封面；.tif 用 utif 解讀；
 *   .mkv .3gp .avi 等照副檔名也試著擷取畫面（瀏覽器讀不了就算了）。舊版 .doc .xls .ppt 做不到，維持類型圖示。
 * - 同一套也用在「補做封面」（設定 › 課程檔案下載管理）：檔案已經在雲端時用分段讀取（ByteSrc），簡報只讀最後面的目錄和那張預覽圖，不用整個下載。
 * 任何一步做不出來都不擋上傳（回空的，縮圖格會顯示檔案類型圖示）。
 */
export type CoverInfo = { cover: Blob | null; width: number; height: number; durationSec: number; pages: number };
const NONE: CoverInfo = { cover: null, width: 0, height: 0, durationSec: 0, pages: 0 };

export type Entry = { name: string; method: number; csize: number; off: number };
/** 可以讀其中一段的檔案（電腦裡的檔案，或雲端上可以分段讀取的檔案）。 */
export type ByteSrc = { size: number; read(start: number, end: number): Promise<Blob> };
const srcOf = (x: Blob | ByteSrc): ByteSrc => (x instanceof Blob ? { size: x.size, read: async (a, b) => x.slice(a, b) } : x);
/** 雲端檔案：每次只用 Range 讀需要的那一段。 */
export function remoteSrc(url: string, size: number): ByteSrc {
  return {
    size,
    async read(a, b) {
      const end = Math.min(size, b);
      if (end <= a) return new Blob([]);
      const res = await fetch(url, { headers: { range: `bytes=${a}-${end - 1}` } });
      if (!res.ok) throw Error(`讀不到檔案（${res.status}）`);
      const blob = await res.blob();
      return res.status === 206 ? blob : blob.slice(a, end); // 伺服器不給分段就自己切
    },
  };
}
const u16 = (d: DataView, o: number) => d.getUint16(o, true);
const u32 = (d: DataView, o: number) => d.getUint32(o, true);
/** 讀壓縮檔的目錄（只讀檔案最後面那一小段，幾 GB 的 .key 也只讀幾百 KB）。 */
export async function zipEntries(input: Blob | ByteSrc): Promise<Entry[]> {
  const file = srcOf(input);
  const tailLen = Math.min(file.size, 66_000);
  const tail = new DataView(await (await file.read(file.size - tailLen, file.size)).arrayBuffer());
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (u32(tail, i) === 0x06054b50) { e = i; break; }
  if (e < 0) return [];
  const size = u32(tail, e + 12), off = u32(tail, e + 16);
  if (off === 0xffffffff || size > 30_000_000) return []; // 超大的壓縮檔（zip64）不處理
  const dir = new DataView(await (await file.read(off, off + size)).arrayBuffer());
  const out: Entry[] = [];
  const dec = new TextDecoder();
  for (let p = 0; p + 46 <= dir.byteLength && u32(dir, p) === 0x02014b50; ) {
    const n = u16(dir, p + 28), x = u16(dir, p + 30), c = u16(dir, p + 32);
    out.push({ name: dec.decode(new Uint8Array(dir.buffer, p + 46, n)), method: u16(dir, p + 10), csize: u32(dir, p + 20), off: u32(dir, p + 42) });
    p += 46 + n + x + c;
  }
  return out;
}
export async function zipRead(input: Blob | ByteSrc, en: Entry): Promise<Blob | null> {
  if (en.csize > 40_000_000) return null;
  const file = srcOf(input);
  const head = new DataView(await (await file.read(en.off, en.off + 30)).arrayBuffer());
  if (head.byteLength < 30 || u32(head, 0) !== 0x04034b50) return null;
  const start = en.off + 30 + u16(head, 26) + u16(head, 28);
  const raw = await file.read(start, start + en.csize);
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

/** 把幾段字畫成一頁白底的「文字頁」封面（沒有預覽圖的文件、簡報用；第一段當標題、粗一點大一點）；沒有字就不做。 */
function textCover(text: string, landscape: boolean): Promise<Blob | null> {
  const paras = text.split(/\n+/).map((x) => x.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 40);
  if (!paras.length) return Promise.resolve(null);
  const cv = document.createElement("canvas");
  cv.width = landscape ? 640 : 452;
  cv.height = landscape ? 360 : 640;
  const ctx = cv.getContext("2d")!;
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, cv.width, cv.height);
  const pad = 28, base = landscape ? 24 : 20, maxW = cv.width - pad * 2;
  ctx.fillStyle = "#1f2a24";
  ctx.textBaseline = "top";
  let y = pad;
  const out = () => new Promise<Blob | null>((r) => cv.toBlob((b) => r(b), "image/jpeg", 0.82));
  for (let k = 0; k < paras.length; k++) {
    const size = k === 0 ? Math.round(base * 1.35) : base, lh = Math.round(size * 1.45);
    ctx.font = `${k === 0 ? "700 " : ""}${size}px "Noto Sans TC", "PingFang TC", "Microsoft JhengHei", sans-serif`;
    let line = "";
    for (const ch of paras[k]!.slice(0, 300)) {
      if (ctx.measureText(line + ch).width > maxW) {
        if (y + lh > cv.height - pad) return out();
        ctx.fillText(line, pad, y);
        y += lh;
        line = ch.trim() ? ch : "";
      } else line += ch;
    }
    if (y + lh > cv.height - pad) return out();
    if (line) ctx.fillText(line, pad, y);
    y += lh + (k === 0 ? 8 : 2);
  }
  return out();
}
/** Office 的 XML：每一段（a:p／w:p；Excel 是每一格 si）一行，段裡的字（a:t／w:t／t）接起來。 */
const xmlText = (xml: string, tag: string) => {
  const unesc = (x: string) => x.replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&amp;/g, "&");
  const words = (x: string) => [...x.matchAll(new RegExp(`<${tag}(?:\\s[^>]*)?>([^<]*)</${tag}>`, "g"))].map((m) => unesc(m[1]!)).join("");
  const pt = tag === "t" ? "si" : `${tag.split(":")[0]}:p`;
  const ps = [...xml.matchAll(new RegExp(`<${pt}[\\s>][\\s\\S]*?</${pt}>`, "g"))].map((m) => words(m[0]));
  return (ps.length ? ps : [words(xml)]).filter(Boolean).join("\n");
};
/** .rtf 的內文（拿掉控制字）。 */
const rtfText = (raw: string) => raw.replace(/\{\\(fonttbl|colortbl|stylesheet|info)[^{}]*(\{[^{}]*\}[^{}]*)*\}/g, "").replace(/\\pard?\b/g, "\n").replace(/\\'([0-9a-f]{2})/gi, " ").replace(/\\u(-?\d+)\??/g, (_, n: string) => String.fromCharCode((Number(n) + 65536) % 65536)).replace(/\{\\\*[^{}]*\}/g, "").replace(/\\[a-z]+-?\d* ?/gi, "").replace(/[{}]/g, "");
/** .tif：瀏覽器多半不能直接畫，用 utif 解出第一頁再縮成封面。 */
async function tiffCover(buf: ArrayBuffer): Promise<{ blob: Blob | null; w: number; h: number }> {
  const UTIF = (await import("utif")).default;
  const ifds = UTIF.decode(buf);
  const first = ifds[0];
  if (!first) return { blob: null, w: 0, h: 0 };
  UTIF.decodeImage(buf, first);
  const rgba = UTIF.toRGBA8(first);
  const w = first.width, h = first.height;
  if (!w || !h || w * h > 60_000_000) return { blob: null, w: 0, h: 0 };
  const bmp = await createImageBitmap(new ImageData(Uint8ClampedArray.from(rgba.subarray(0, w * h * 4)), w, h));
  const s = await shrink(await new Promise<Blob>((ok, bad) => {
    const cv = document.createElement("canvas");
    cv.width = w;
    cv.height = h;
    cv.getContext("2d")!.drawImage(bmp, 0, 0);
    bmp.close();
    cv.toBlob((b) => (b ? ok(b) : bad(Error("畫不出來"))), "image/png");
  }));
  return { ...s, w, h };
}

/** 做封面（電腦裡的檔案或雲端檔案都用這一份）。url＝雲端檔案的網址（影片、PDF 直接用它分段讀，不整個下載）。 */
export async function coverFrom(src: ByteSrc, name: string, mime: string, url?: string, /** false＝沒有附預覽圖時不要畫文字頁（分享頁預覽區改用真正排版的第一頁）。 */ text = true): Promise<CoverInfo> {
  try {
    const n = name.toLowerCase();
    const type = fileTypeOf(name, mime);
    const blobAll = async (max: number) => (src.size > max ? null : src.read(0, src.size));
    if (type === "video") {
      const v = url ? await probeAt(url) : await probe(await src.read(0, src.size));
      return { cover: v.poster, width: v.w, height: v.h, durationSec: v.dur, pages: 0 };
    }
    if (type === "audio") return NONE;
    if (/\.(tiff?)$/.test(n) || mime === "image/tiff") {
      const all = await blobAll(80_000_000);
      const s = all ? await tiffCover(await all.arrayBuffer()) : { blob: null, w: 0, h: 0 };
      return { ...NONE, cover: s.blob, width: s.w, height: s.h };
    }
    if (type === "image" && !/svg/.test(mime) && !/\.svg$/.test(n)) {
      const all = await blobAll(80_000_000);
      const s = all ? await shrink(all) : { blob: null, w: 0, h: 0 };
      return { ...NONE, cover: s.blob, width: s.w, height: s.h };
    }
    if (/\.pdf$/.test(n) || mime === "application/pdf") {
      const p = url ? await pdfCoverAt(url) : await pdfCoverOf(await src.read(0, src.size));
      return { ...NONE, cover: p.cover, pages: p.pages };
    }
    if (/\.(key|pages|numbers|pptx|ppsx|docx|xlsx|odp|odt|ods)$/.test(n)) {
      const list = await zipEntries(src);
      const hit = COVER_NAMES.map((x) => list.find((e) => e.name === x)).find(Boolean);
      const img = hit ? await zipRead(src, hit) : null;
      let s = img ? await shrink(img) : { blob: null as Blob | null, w: 0, h: 0 };
      // 簡報頁數：PowerPoint 記在 docProps/app.xml；Keynote 沒有記，不顯示。
      let pages = 0;
      const app = /\.(pptx|ppsx)$/.test(n) ? list.find((e) => e.name === "docProps/app.xml") : null;
      if (app) pages = Number(/<Slides>(\d+)<\/Slides>/.exec((await (await zipRead(src, app))?.text()) ?? "")?.[1] ?? 0);
      // 沒附預覽圖：Office 檔把開頭的文字畫成文字頁（簡報＝第一張投影片的字）。
      if (text && !s.blob && /\.(pptx|ppsx|docx|xlsx)$/.test(n)) {
        const pick = /\.(pptx|ppsx)$/.test(n) ? ["ppt/slides/slide1.xml", "a:t"] : /\.docx$/.test(n) ? ["word/document.xml", "w:t"] : ["xl/sharedStrings.xml", "t"];
        const en = list.find((e) => e.name === pick[0]);
        const xml = en ? await (await zipRead(src, en))?.text() : "";
        s = { blob: await textCover(xmlText(xml ?? "", pick[1]!), /\.(pptx|ppsx)$/.test(n)), w: 0, h: 0 };
      }
      return { ...NONE, cover: s.blob, pages };
    }
    if (text && (/\.(rtf|txt|csv|md)$/.test(n) || /^text\//.test(mime))) {
      const head = await (await src.read(0, Math.min(src.size, 200_000))).text();
      return { ...NONE, cover: await textCover(/\.rtf$/.test(n) ? rtfText(head) : head, false) };
    }
  } catch {
    // 做不出封面不擋上傳
  }
  return NONE;
}

export async function coverOf(file: File): Promise<CoverInfo> {
  return coverFrom(srcOf(file), file.name, file.type);
}
