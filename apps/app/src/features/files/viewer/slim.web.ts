/** 把 docx、pptx 做成瘦身版：影片聲音留空位、大圖縮小，其他原封不動。說明看 zip.ts。 */
import { crc32, type Entry, inflate, type Piece, rangeOf, readEntries, writeZip, zipDir } from "./zip.ts";

const MEDIA = /\.(mp4|m4v|mov|avi|wmv|mpg|mpeg|mkv|webm|mp3|wav|m4a|wma|aac|ogg|flac)$/i;
const IMAGE = /\.(png|jpe?g|bmp|webp)$/i;
/** 整份內容（不含影片聲音）超過這個大小，才開始把大圖縮小。 */
const SLIM_FROM = 24 * 1024 * 1024;
const PIC_BIG = 400 * 1024;
const PIC_LONG = 1920;
/** 太大的其他東西（內嵌的檔案）也留空位。 */
const OTHER_MAX = 20 * 1024 * 1024;

async function smaller(en: Entry, raw: Uint8Array): Promise<Piece | null> {
  try {
    const src = await inflate(en, raw);
    const pic = await createImageBitmap(new Blob([src as BlobPart]));
    const k = Math.min(1, PIC_LONG / Math.max(pic.width, pic.height));
    const cv = Object.assign(document.createElement("canvas"), { width: Math.max(1, Math.round(pic.width * k)), height: Math.max(1, Math.round(pic.height * k)) });
    cv.getContext("2d")!.drawImage(pic, 0, 0, cv.width, cv.height);
    pic.close();
    // png 可能有透明底：用 webp 保留透明。
    const out = await new Promise<Blob | null>((ok) => cv.toBlob(ok, /\.png$/i.test(en.name) ? "image/webp" : "image/jpeg", 0.82));
    cv.width = cv.height = 0;
    const data = out && new Uint8Array(await out.arrayBuffer());
    return data && data.length < src.length ? { en, method: 0, crc: crc32(data), usize: data.length, data } : null;
  } catch {
    return null;
  }
}

export type Progress = { got: number; all: number; note: string };
export type SlimDoc = { buf: ArrayBuffer; /** 幾個影片、聲音沒有放進來。 */ skipped: number; shrunk: number };
export async function slimOffice(url: string, tell: (p: Progress) => void): Promise<SlimDoc> {
  const read = rangeOf(url);
  tell({ got: 0, all: 0, note: "正在打開檔案…" });
  const all = (await zipDir(read)).filter((x) => !x.name.endsWith("/"));
  const media = all.filter((x) => MEDIA.test(x.name));
  const rest = all.filter((x) => !MEDIA.test(x.name));
  const want = rest.reduce((s, x) => s + x.csize, 0);
  const big = new Set(want > SLIM_FROM ? rest.filter((x) => IMAGE.test(x.name) && x.csize > PIC_BIG) : []);
  const drop = rest.filter((x) => !big.has(x) && x.csize > OTHER_MAX);
  let got = 0;
  const bump = (n: number, note: string) => tell({ got: Math.min((got += n), want), all: want, note });
  const same = (en: Entry, data: Uint8Array): Piece => ({ en, method: en.method, crc: en.crc, usize: en.usize, data });

  const pieces = new Map<Entry, Piece>();
  const plain = rest.filter((x) => !big.has(x) && !drop.includes(x));
  for (const [en, data] of await readEntries(read, plain, (n) => bump(n, "正在下載內容…"))) pieces.set(en, same(en, data));
  let shrunk = 0;
  const todo = [...big];
  const work = async () => {
    for (let en = todo.pop(); en; en = todo.pop()) {
      const data = (await readEntries(read, [en])).get(en)!;
      const small = await smaller(en, data);
      if (small) shrunk++;
      pieces.set(en, small ?? same(en, data));
      bump(en.csize, `正在處理圖片（還有 ${todo.length} 張）…`);
    }
  };
  await Promise.all([work(), work()]);
  for (const en of [...media, ...drop]) pieces.set(en, { en, method: 0, crc: 0, usize: 0, data: new Uint8Array(0) });
  tell({ got: want, all: want, note: "正在排版…" });
  return { buf: writeZip(all.flatMap((x) => pieces.get(x) ?? [])), skipped: media.length, shrunk };
}
