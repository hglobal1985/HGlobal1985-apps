/** 讀檔頭：壓縮檔、Office、PDF、MP3、WAV。只讀前面、後面幾小段，144 MB 的簡報也只讀幾十 KB；讀不到就少幾項，不丟錯誤。 */
import type { LockerFacts } from "../../shared.ts";
import type { Read } from "./mp4.ts";

const text = (b: Uint8Array): string => new TextDecoder("utf-8").decode(b);
const latin = (b: Uint8Array): string => new TextDecoder("latin1").decode(b);
const viewOf = (b: Uint8Array): DataView => new DataView(b.buffer, b.byteOffset, b.byteLength);

// ───────────── 壓縮檔；新版 Office 本身就是壓縮檔 ─────────────
type Entry = { name: string; method: number; packed: number; size: number; at: number };
const ONE_MAX = 4 * 1024 * 1024;
/** 只讀檔尾的目錄。不是壓縮檔、目錄太大或壞掉回 null。 */
export async function zipEntries(read: Read, size: number): Promise<Entry[] | null> {
  const tailLen = Math.min(size, 65_557);
  const tail = await read(size - tailLen, tailLen);
  const v = viewOf(tail);
  let e = tail.length - 22;
  while (e >= 0 && v.getUint32(e, true) !== 0x06054b50) e--;
  if (e < 0) return null;
  const [len, start] = [v.getUint32(e + 12, true), v.getUint32(e + 16, true)];
  if (!len || len > ONE_MAX || start + len > size) return null;
  const inTail = start - (size - tailLen);
  const dir = inTail >= 0 ? tail.subarray(inTail, inTail + len) : await read(start, len);
  const d = viewOf(dir);
  const out: Entry[] = [];
  for (let p = 0; p + 46 <= dir.length && d.getUint32(p, true) === 0x02014b50; ) {
    const n = d.getUint16(p + 28, true);
    out.push({ name: text(dir.subarray(p + 46, p + 46 + n)), method: d.getUint16(p + 10, true), packed: d.getUint32(p + 20, true), size: d.getUint32(p + 24, true), at: d.getUint32(p + 42, true) });
    p += 46 + n + d.getUint16(p + 30, true) + d.getUint16(p + 32, true);
  }
  return out;
}
/** 解開其中一個檔；沒有、太大或解不開回 null。檔案自己寫的大小可能是假的，所以邊解邊數。 */
export async function unzipOne(read: Read, e: Entry | undefined): Promise<Blob | null> {
  if (!e?.packed || e.packed > ONE_MAX || e.size > ONE_MAX) return null;
  const h = await read(e.at, 30);
  if (h.length < 30) return null;
  const body = await read(e.at + 30 + viewOf(h).getUint16(26, true) + viewOf(h).getUint16(28, true), e.packed);
  if (e.method === 0) return new Blob([body as BlobPart]);
  if (e.method !== 8) return null;
  const r = (new Response(body as BodyInit).body!.pipeThrough(new DecompressionStream("deflate-raw") as unknown as ReadableWritablePair<Uint8Array, Uint8Array>) as ReadableStream<Uint8Array>).getReader();
  const got: Uint8Array[] = [];
  for (let n = 0; ; ) {
    const { done, value } = await r.read();
    if (done) break;
    if ((n += value.length) > ONE_MAX) return await r.cancel().catch(() => undefined), null;
    got.push(value);
  }
  return new Blob(got as BlobPart[]);
}
const unzipText = async (read: Read, list: readonly Entry[], name: string): Promise<string> => (await (await unzipOne(read, list.find((x) => x.name === name)))?.text()) ?? "";

const tagNumber = (xml: string, tag: string): number => Number(new RegExp(`<${tag}>(\\d+)</${tag}>`).exec(xml)?.[1] ?? 0);
const cm = (n: number): number => Math.round(n * 10) / 10;
/** 檔案裡記的時間換成台灣日期；不合理的不要。 */
function savedOn(iso: string | undefined): string | undefined {
  const t = iso ? Date.parse(iso) : NaN;
  return t > Date.UTC(1995, 0, 1) && t < Date.now() + 86_400_000 ? new Date(t + 8 * 3_600_000).toISOString().slice(0, 10) : undefined;
}
/** 簡報幾頁、投影片多大；試算表幾張；文件幾頁。作者姓名是個人資料，不讀。 */
export async function officeFacts(read: Read, size: number, ext: string): Promise<LockerFacts> {
  const list = await zipEntries(read, size);
  if (!list) return {};
  const book = ext.startsWith("p") ? "ppt/presentation.xml" : ext.startsWith("x") ? "xl/workbook.xml" : "";
  const [app, core, main] = await Promise.all([unzipText(read, list, "docProps/app.xml"), unzipText(read, list, "docProps/core.xml"), book ? unzipText(read, list, book) : ""]);
  const savedAt = savedOn(/<dcterms:modified[^>]*>([^<]+)</.exec(core)?.[1]);
  const out: LockerFacts = savedAt ? { savedAt } : {};
  if (ext.startsWith("p")) {
    const pages = list.filter((e) => /^ppt\/slides\/slide\d+\.xml$/.test(e.name)).length || tagNumber(app, "Slides");
    if (pages) out.pages = pages;
    const s = /<p:sldSz\b[^>]*>/.exec(main)?.[0] ?? "";
    const [w, h] = [Number(/\bcx="(\d+)"/.exec(s)?.[1] ?? 0), Number(/\bcy="(\d+)"/.exec(s)?.[1] ?? 0)];
    if (w > 0 && h > 0) out.pageCm = [cm(w / 360_000), cm(h / 360_000)]; // Office 的長度單位：1 公分＝36 萬
    return out;
  }
  const n = ext.startsWith("x") ? (main.match(/<sheet\b/g) ?? []).length : tagNumber(app, "Pages");
  if (n) out[ext.startsWith("x") ? "sheets" : "pages"] = n;
  return out;
}

/** PDF 的紙張大小。 */
export function pdfPageCm(parts: readonly Uint8Array[]): [number, number] | undefined {
  for (const c of parts) {
    const m = /\/MediaBox\s*\[\s*(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s+(-?[\d.]+)\s*\]/.exec(latin(c));
    if (!m) continue;
    const [w, h] = [Math.abs(Number(m[3]) - Number(m[1])), Math.abs(Number(m[4]) - Number(m[2]))];
    if (w > 20 && h > 20 && w < 20_000 && h < 20_000) return [cm((w / 72) * 2.54), cm((h / 72) * 2.54)];
  }
  return undefined;
}

// ───────────── 聲音 ─────────────
const KBPS1 = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
const KBPS2 = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160];
export type Sound = LockerFacts & { sec?: number };
/** MP3：格式和長度。有寫總共幾格的照那個算，沒有的用檔案大小和位元率估。 */
export async function mp3Facts(read: Read, size: number): Promise<Sound> {
  const h = await read(0, 10);
  // 開頭的歌曲資訊（可能夾一張大封面圖）整段跳過，從真正的聲音開始看。
  const skip = h.length === 10 && latin(h.subarray(0, 3)) === "ID3" ? 10 + ((h[6]! << 21) | (h[7]! << 14) | (h[8]! << 7) | h[9]!) : 0;
  const b = await read(skip, 8192);
  for (let i = 0; i + 4 < b.length; i++) {
    if (b[i] !== 0xff || (b[i + 1]! & 0xe0) !== 0xe0) continue;
    const ver = (b[i + 1]! >> 3) & 3; // 3＝第 1 版、2＝第 2 版、0＝2.5 版
    const kbps = (ver === 3 ? KBPS1 : KBPS2)[b[i + 2]! >> 4];
    const rate = [44_100, 48_000, 32_000][(b[i + 2]! >> 2) & 3];
    if (ver === 1 || ((b[i + 1]! >> 1) & 3) !== 1 || !kbps || !rate) continue;
    const sampleRate = ver === 3 ? rate : ver === 2 ? rate / 2 : rate / 4;
    const mono = b[i + 3]! >> 6 === 3;
    const x = i + (ver === 3 ? (mono ? 21 : 36) : mono ? 13 : 21);
    const frames = /^(Xing|Info)$/.test(latin(b.subarray(x, x + 4))) && b[x + 7]! & 1 ? viewOf(b).getUint32(x + 8) : 0;
    const sec = frames ? (frames * (ver === 3 ? 1152 : 576)) / sampleRate : ((size - skip) * 8) / (kbps * 1000);
    return { audio: "MP3", kbps, sampleRate, channels: mono ? 1 : 2, sec: Math.round(sec) };
  }
  return {};
}
export function wavFacts(b: Uint8Array, size: number): Sound {
  if (b.length < 36 || latin(b.subarray(0, 4)) !== "RIFF" || latin(b.subarray(8, 12)) !== "WAVE") return {};
  const v = viewOf(b);
  for (let p = 12; p + 24 <= b.length; p += 8 + v.getUint32(p + 4, true) + (v.getUint32(p + 4, true) & 1)) {
    const perSec = latin(b.subarray(p, p + 4)) === "fmt " ? v.getUint32(p + 16, true) : 0;
    if (perSec) return { audio: "WAV", channels: v.getUint16(p + 10, true), sampleRate: v.getUint32(p + 12, true), kbps: Math.round((perSec * 8) / 1000), sec: Math.round(size / perSec) };
  }
  return {};
}
