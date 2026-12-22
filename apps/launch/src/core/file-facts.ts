import type { D1Database, Env } from "../d1.ts";
import type { FileFacts } from "../contract.ts";
import { imageSize } from "../image-size.ts";
import { mp4Format } from "./mp4-duration.ts";
import type { ItemRow } from "./locker.ts";
import { originFor } from "./locker-grab.ts";

/**
 * 檔案頁「資訊」分頁的詳細資訊（杜杜龍 2026-12-22 指示：依據不同檔案類型，盡可能顯示常見的檔案資訊，AI 自己決定並補上）。
 * 雲頻道與檔案下載共用。只在有人打開「資訊」分頁時才讀，而且只讀檔頭／檔尾幾小段（144MB 的簡報也只讀幾十 KB），不下載整個檔案。
 * 刻意不讀也不顯示：照片的拍攝地點（GPS）、文件的作者姓名——檔案頁可能是公開的，這些是個人資料。
 */
type Read = (offset: number, length: number) => Promise<Uint8Array>;
const extOf = (name: string) => /\.([a-z0-9]+)$/i.exec(name)?.[1]?.toLowerCase() ?? "";
const text = (b: Uint8Array) => new TextDecoder("utf-8").decode(b);
const latin = (b: Uint8Array) => new TextDecoder("latin1").decode(b);
/** 字數：不算空白與換行。 */
export const charsOf = (t: string): number => [...t.replace(/\s+/g, "")].length;

/* ── 壓縮檔（zip）與新版 Office（本身就是 zip）── */
type Entry = { name: string; method: number; packed: number; size: number; at: number };
/** 只讀檔尾的目錄，列出裡面的檔案。不是 zip、目錄太大或壞掉回 null。 */
export async function zipEntries(read: Read, size: number): Promise<Entry[] | null> {
  const tailLen = Math.min(size, 65_557);
  const tail = await read(size - tailLen, tailLen);
  const v = new DataView(tail.buffer, tail.byteOffset, tail.byteLength);
  let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  const len = v.getUint32(e + 12, true);
  const start = v.getUint32(e + 16, true);
  if (!len || len > 4 * 1024 * 1024 || start + len > size) return null;
  const dir = start >= size - tailLen ? tail.subarray(start - (size - tailLen), start - (size - tailLen) + len) : await read(start, len);
  const d = new DataView(dir.buffer, dir.byteOffset, dir.byteLength);
  const out: Entry[] = [];
  for (let p = 0; p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50; ) {
    const n = d.getUint16(p + 28, true);
    out.push({ name: text(dir.subarray(p + 46, p + 46 + n)), method: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) });
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out;
}

/** 解開其中一個小檔（最多 1MB）；沒有這個檔、太大或解不開回空字串。 */
async function unzipText(read: Read, list: Entry[], name: string): Promise<string> {
  const e = list.find((x) => x.name === name);
  if (!e || !e.packed || e.packed > 1024 * 1024 || e.size > 4 * 1024 * 1024) return "";
  const h = await read(e.at, 30);
  if (h.length < 30) return "";
  const body = await read(e.at + 30 + (h[26]! | (h[27]! << 8)) + (h[28]! | (h[29]! << 8)), e.packed);
  if (e.method === 0) return text(body);
  if (e.method !== 8) return "";
  const out = new Response(body as unknown as BodyInit).body!.pipeThrough(new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>);
  // 檔案自己寫的大小可能是假的：邊解邊數，超過 4MB 就不要了。
  const r = (out as ReadableStream<Uint8Array>).getReader();
  const got: Uint8Array[] = [];
  for (let n = 0; ; ) {
    const { done, value } = await r.read();
    if (done) break;
    if ((n += value.length) > 4 * 1024 * 1024) {
      await r.cancel().catch(() => undefined);
      return "";
    }
    got.push(value);
  }
  return text(new Uint8Array(await new Blob(got as unknown as BlobPart[]).arrayBuffer()));
}

const num = (xml: string, tagName: string) => Number(new RegExp(`<${tagName}>(\\d+)</${tagName}>`).exec(xml)?.[1] ?? 0);
/** 檔案裡記的時間換成台灣日期；不合理的不要。 */
function twDate(iso: string | undefined): string | undefined {
  const t = iso ? Date.parse(iso) : NaN;
  return t > Date.UTC(1995, 0, 1) && t < Date.now() + 86_400_000 ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : undefined;
}
const cm = (n: number) => Math.round(n * 10) / 10;

async function officeFacts(read: Read, size: number, ext: string): Promise<FileFacts> {
  const list = await zipEntries(read, size);
  if (!list) return {};
  const [app, core, main] = await Promise.all([
    unzipText(read, list, "docProps/app.xml"),
    unzipText(read, list, "docProps/core.xml"),
    ext.startsWith("p") ? unzipText(read, list, "ppt/presentation.xml") : ext.startsWith("x") ? unzipText(read, list, "xl/workbook.xml") : Promise.resolve(""),
  ]);
  const out: FileFacts = {};
  const savedAt = twDate(/<dcterms:modified[^>]*>([^<]+)</.exec(core)?.[1]);
  if (savedAt) out.savedAt = savedAt;
  if (ext.startsWith("p")) {
    out.pages = list.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).length || num(app, "Slides") || undefined;
    const sz = /<p:sldSz\b[^>]*>/.exec(main)?.[0] ?? "";
    const w = Number(/\bcx="(\d+)"/.exec(sz)?.[1] ?? 0);
    const h = Number(/\bcy="(\d+)"/.exec(sz)?.[1] ?? 0);
    if (w > 0 && h > 0) out.pageCm = [cm(w / 360_000), cm(h / 360_000)]; // Office 的長度單位：1 公分＝36 萬
  } else if (ext.startsWith("x")) {
    out.sheets = (main.match(/<sheet\b/g) ?? []).length || undefined;
  } else {
    out.pages = num(app, "Pages") || undefined;
  }
  return out;
}

/* ── PDF：紙張大小（頁數用已經讀好的）── */
export function pdfPageCm(chunks: Uint8Array[]): [number, number] | undefined {
  for (const c of chunks) {
    const m = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/.exec(latin(c));
    const w = m ? Math.abs(Number(m[3]) - Number(m[1])) : 0;
    const h = m ? Math.abs(Number(m[4]) - Number(m[2])) : 0;
    if (w > 20 && h > 20 && w < 20_000 && h < 20_000) return [cm((w / 72) * 2.54), cm((h / 72) * 2.54)];
  }
  return undefined;
}

/* ── MP3 ── */
const KBPS1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
export async function mp3Facts(read: Read): Promise<FileFacts> {
  const head = await read(0, 10);
  // 開頭的歌曲資訊（可能夾一張大封面圖）整段跳過，從真正的聲音開始看。
  const skip = head.length === 10 && head[0] === 0x49 && head[1] === 0x44 && head[2] === 0x33 ? 10 + ((head[6]! << 21) | (head[7]! << 14) | (head[8]! << 7) | head[9]!) : 0;
  const b = await read(skip, 8192);
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1]! >> 3) & 3; // 3＝第 1 版、2＝第 2 版、0＝2.5 版
    const layer = (b[i + 1]! >> 1) & 3; // 1＝MP3
    const kbps = (ver === 3 ? KBPS1 : KBPS2)[b[i + 2]! >> 4];
    const rate = [44_100, 48_000, 32_000][(b[i + 2]! >> 2) & 3];
    if (ver === 1 || layer !== 1 || !kbps || !rate) continue;
    return { audio: "MP3", kbps, sampleRate: ver === 3 ? rate : ver === 2 ? rate / 2 : rate / 4, channels: b[i + 3]! >> 6 === 3 ? 1 : 2 };
  }
  return {};
}

/* ── WAV ── */
export function wavFacts(b: Uint8Array): FileFacts {
  if (b.length < 36 || latin(b.subarray(0, 4)) !== "RIFF" || latin(b.subarray(8, 12)) !== "WAVE") return {};
  const v = new DataView(b.buffer, b.byteOffset, b.byteLength);
  for (let p = 12; p + 24 <= b.length; p += 8 + v.getUint32(p + 4, true) + (v.getUint32(p + 4, true) & 1)) {
    if (latin(b.subarray(p, p + 4)) === "fmt ") return { audio: "WAV", channels: v.getUint16(p + 10, true), sampleRate: v.getUint32(p + 12, true), kbps: Math.round((v.getUint32(p + 16, true) * 8) / 1000) };
  }
  return {};
}

const OFFICE = /^(pptx|ppsx|potx|docx|dotx|xlsx)$/;
const MP4ISH = /^(mp4|m4v|mov|m4a|3gp|qt)$/;

/** 讀出一個檔案的詳細資訊。讀不到、檔案壞掉都不丟錯，只是少幾列。 */
export async function readFileFacts(env: Env, db: D1Database, it: ItemRow): Promise<FileFacts> {
  const out: FileFacts = { via: it.source === "wechat" ? "wechat" : it.source === "upload" ? "upload" : "line" };
  if (it.width > 0 && it.height > 0) ((out.width = it.width), (out.height = it.height));
  if (it.bytes_before > it.bytes * 1.02 && it.bytes > 0) out.bytesBefore = it.bytes_before;
  if (it.kind === "link") return out;
  const origin = await originFor(env, db, it.id).catch(() => undefined);
  if (origin) out.origin = origin;
  const ext = extOf(it.name) || extOf(it.r2_key ?? "");
  const own = await db.prepare("SELECT i.dtext, i.dtext_pages, b.r2_key AS blob_key FROM locker_items i LEFT JOIN file_blobs b ON b.hash = i.blob_hash WHERE i.id = ?").bind(it.id).first<{ dtext: number; dtext_pages: number; blob_key: string | null }>().catch(() => null);
  if (own?.dtext === 1 && own.dtext_pages > 0) out.pages = own.dtext_pages;
  const key = own?.blob_key ?? it.r2_key;
  const bucket = env.MEDIA;
  if (!bucket || !key || !it.bytes) return out;
  const read: Read = async (offset, length) => {
    const o = await bucket.get(key, { range: { offset, length: Math.min(length, Math.max(1, it.bytes - offset)) } });
    return o?.body ? new Uint8Array(await new Response(o.body).arrayBuffer()) : new Uint8Array();
  };
  try {
    if (it.kind === "image") {
      if (!out.width) {
        const s = imageSize(await read(0, 512 * 1024));
        if (s) {
          ((out.width = s.width), (out.height = s.height));
          await db.prepare("UPDATE locker_items SET width = ?, height = ? WHERE id = ? AND width = 0").bind(s.width, s.height, it.id).run().catch(() => undefined);
        }
      }
    } else if (it.kind === "video" || MP4ISH.test(ext) || it.mime === "audio/mp4") Object.assign(out, await mp4Format(read, it.bytes));
    else if (ext === "mp3" || /^audio\/mp(eg3?|3)$/.test(it.mime)) Object.assign(out, await mp3Facts(read));
    else if (ext === "wav") Object.assign(out, wavFacts(await read(0, 4096)));
    else if (OFFICE.test(ext)) Object.assign(out, { ...(await officeFacts(read, it.bytes, ext)), ...(out.pages ? { pages: out.pages } : {}) });
    else if (ext === "pdf") {
      const n = 256 * 1024;
      const page = pdfPageCm([await read(0, n), ...(it.bytes > n ? [await read(Math.max(n, it.bytes - n), n)] : [])]);
      if (page) out.pageCm = page;
    } else if (ext === "zip") {
      const files = (await zipEntries(read, it.bytes))?.filter((e) => !e.name.endsWith("/") && !e.name.startsWith("__MACOSX/"));
      if (files?.length) ((out.files = files.length), (out.unzipped = files.reduce((n, e) => n + e.size, 0)));
    } else if ((it.mime.startsWith("text/") || /^(txt|md|csv)$/.test(ext)) && it.bytes <= 512 * 1024) {
      const t = text(await read(0, it.bytes)).replace(/^\uFEFF/, "");
      out.chars = charsOf(t);
      out.lines = t.replace(/\s+$/, "").split(/\r\n|\r|\n/).length;
    }
    // 文件、簡報的字數：用已經讀好的每一頁文字（搜尋也用同一份）。
    if (own?.dtext === 1 && !out.chars) {
      const { results } = await db.prepare("SELECT text FROM doc_pages WHERE item_id = ?").bind(it.id).all<{ text: string }>();
      const n = results.reduce((a, r) => a + charsOf(r.text), 0);
      if (n) out.chars = n;
    }
  } catch (e) {
    console.log("file_facts_failed", it.id, e instanceof Error ? e.message : String(e));
  }
  return out;
}
