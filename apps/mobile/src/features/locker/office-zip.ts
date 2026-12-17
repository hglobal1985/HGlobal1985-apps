/**
 * 讀大型 Office 檔（docx／pptx／xlsx 其實都是 zip）不必整個下載（杜杜龍 2026-12-17：Office 檔平均 50～150MB）。
 * 做法：只抓 zip 最後面的目錄，再用「分段讀取」只拿需要的內容——
 * - 影片、聲音：不抓（站內檢視不播放，留空位）。
 * - 圖片：整份內容超過 SLIM_FROM 時，大張的圖逐張抓下來縮小再放回去，手機記憶體才撐得住。
 * - 其他（文字、版面）：原封不動照搬。
 * 最後在瀏覽器裡重新組成一個「瘦身版」的檔，交給檢視元件畫。全程只連自己的網站。
 */
export type ZEntry = { name: string; nameBytes: Uint8Array; flags: number; method: number; crc: number; csize: number; usize: number; off: number; end: number };
export type ZDir = { entries: ZEntry[]; total: number };

async function range(url: string, from: number, to: number): Promise<{ buf: ArrayBuffer; total: number }> {
  const r = await fetch(url, { headers: { range: `bytes=${from}-${to}` } });
  if (r.status !== 206) throw new Error("讀不到檔案");
  const total = Number(/\/(\d+)$/.exec(r.headers.get("content-range") ?? "")?.[1] ?? 0);
  return { buf: await r.arrayBuffer(), total };
}

export async function zipDir(url: string): Promise<ZDir> {
  const { total } = await range(url, 0, 0);
  if (!total) throw new Error("讀不到檔案");
  const tailFrom = Math.max(0, total - 66000);
  const tail = new DataView((await range(url, tailFrom, total - 1)).buf);
  let e = -1;
  for (let i = tail.byteLength - 22; i >= 0; i--) if (tail.getUint32(i, true) === 0x06054b50) { e = i; break; }
  if (e < 0) throw new Error("檔案格式不對（可能是舊版格式或有密碼）");
  const cdSize = tail.getUint32(e + 12, true);
  const cdOff = tail.getUint32(e + 16, true);
  if (cdOff === 0xffffffff || tail.getUint16(e + 10, true) === 0xffff || cdSize > 16 * 1024 * 1024) throw new Error("檔案太大，請改按「下載」");
  const cd = cdOff >= tailFrom ? new DataView(tail.buffer, cdOff - tailFrom, Math.min(cdSize, tail.byteLength - (cdOff - tailFrom))) : new DataView((await range(url, cdOff, cdOff + cdSize - 1)).buf);
  const entries: ZEntry[] = [];
  const dec = new TextDecoder();
  let p = 0;
  while (p + 46 <= cd.byteLength && cd.getUint32(p, true) === 0x02014b50) {
    const nameLen = cd.getUint16(p + 28, true);
    const nameBytes = new Uint8Array(cd.buffer.slice(cd.byteOffset + p + 46, cd.byteOffset + p + 46 + nameLen));
    entries.push({ name: dec.decode(nameBytes), nameBytes, flags: cd.getUint16(p + 8, true), method: cd.getUint16(p + 10, true), crc: cd.getUint32(p + 16, true), csize: cd.getUint32(p + 20, true), usize: cd.getUint32(p + 24, true), off: cd.getUint32(p + 42, true), end: 0 });
    p += 46 + nameLen + cd.getUint16(p + 30, true) + cd.getUint16(p + 32, true);
  }
  if (entries.some((x) => x.flags & 1)) throw new Error("這個檔案有密碼保護，請改按「下載」");
  // 每一項在檔案裡佔的範圍：到下一項開頭為止（最後一項到目錄開頭）
  const byOff = [...entries].sort((a, b) => a.off - b.off);
  byOff.forEach((x, i) => (x.end = i + 1 < byOff.length ? byOff[i + 1].off : cdOff));
  return { entries, total };
}

/** 從「一項的完整範圍」裡取出內容（跳過開頭的檔頭）。 */
function body(span: Uint8Array, en: ZEntry): Uint8Array {
  const v = new DataView(span.buffer, span.byteOffset, span.byteLength);
  if (span.byteLength < 30 || v.getUint32(0, true) !== 0x04034b50) throw new Error("檔案內容損壞");
  const start = 30 + v.getUint16(26, true) + v.getUint16(28, true);
  return span.subarray(start, start + en.csize);
}

/** 一次抓多項（相鄰的合併成一段讀取，減少連線次數）。done 每抓完一段回報已下載的位元組。 */
export async function fetchEntries(url: string, list: ZEntry[], done?: (bytes: number) => void): Promise<Map<ZEntry, Uint8Array>> {
  const out = new Map<ZEntry, Uint8Array>();
  const sorted = [...list].sort((a, b) => a.off - b.off);
  const groups: ZEntry[][] = [];
  for (const en of sorted) {
    const g = groups[groups.length - 1];
    if (g && en.off - g[g.length - 1].end <= 65536 && en.end - g[0].off <= 8 * 1024 * 1024) g.push(en);
    else groups.push([en]);
  }
  let next = 0;
  const worker = async () => {
    while (next < groups.length) {
      const g = groups[next++];
      const from = g[0].off;
      const buf = new Uint8Array((await range(url, from, g[g.length - 1].end - 1)).buf);
      for (const en of g) out.set(en, body(buf.subarray(en.off - from, en.end - from), en));
      done?.(buf.byteLength);
    }
  };
  await Promise.all([worker(), worker(), worker(), worker()]);
  return out;
}

export async function inflate(en: ZEntry, data: Uint8Array): Promise<Uint8Array> {
  if (en.method === 0) return data;
  if (en.method !== 8 || typeof DecompressionStream === "undefined") throw new Error("這個瀏覽器無法解開檔案，請更新瀏覽器或改按「下載」");
  const s = new Blob([data as BlobPart]).stream().pipeThrough(new DecompressionStream("deflate-raw"));
  return new Uint8Array(await new Response(s).arrayBuffer());
}

let crcT: Uint32Array | null = null;
function crc32(d: Uint8Array): number {
  if (!crcT) {
    crcT = new Uint32Array(256);
    for (let n = 0; n < 256; n++) {
      let c = n;
      for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      crcT[n] = c >>> 0;
    }
  }
  let c = 0xffffffff;
  for (let i = 0; i < d.length; i++) c = crcT[(c ^ d[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

type Piece = { en: ZEntry; method: number; crc: number; usize: number; data: Uint8Array };
function writeZip(pieces: Piece[]): ArrayBuffer {
  const parts: Uint8Array[] = [];
  const cds: Uint8Array[] = [];
  let off = 0;
  for (const p of pieces) {
    const n = p.en.nameBytes;
    const flags = p.en.flags & 0x800;
    const lh = new Uint8Array(30 + n.length);
    const v = new DataView(lh.buffer);
    v.setUint32(0, 0x04034b50, true); v.setUint16(4, 20, true); v.setUint16(6, flags, true); v.setUint16(8, p.method, true);
    v.setUint32(14, p.crc, true); v.setUint32(18, p.data.length, true); v.setUint32(22, p.usize, true); v.setUint16(26, n.length, true);
    lh.set(n, 30);
    const ch = new Uint8Array(46 + n.length);
    const c = new DataView(ch.buffer);
    c.setUint32(0, 0x02014b50, true); c.setUint16(4, 20, true); c.setUint16(6, 20, true); c.setUint16(8, flags, true); c.setUint16(10, p.method, true);
    c.setUint32(16, p.crc, true); c.setUint32(20, p.data.length, true); c.setUint32(24, p.usize, true); c.setUint16(28, n.length, true); c.setUint32(42, off, true);
    ch.set(n, 46);
    parts.push(lh, p.data);
    cds.push(ch);
    off += lh.length + p.data.length;
  }
  const cdSize = cds.reduce((s, x) => s + x.length, 0);
  const eo = new Uint8Array(22);
  const ev = new DataView(eo.buffer);
  ev.setUint32(0, 0x06054b50, true); ev.setUint16(8, pieces.length, true); ev.setUint16(10, pieces.length, true); ev.setUint32(12, cdSize, true); ev.setUint32(16, off, true);
  const all = new Uint8Array(off + cdSize + 22);
  let w = 0;
  for (const x of [...parts, ...cds, eo]) { all.set(x, w); w += x.length; }
  return all.buffer;
}

const MEDIA = /\.(mp4|m4v|mov|avi|wmv|mpg|mpeg|mkv|webm|mp3|wav|m4a|wma|aac|ogg|flac)$/i;
const IMG = /\.(png|jpe?g|bmp|webp)$/i;
/** 整份內容（不含影片聲音）超過這個大小，才開始把大圖縮小。 */
const SLIM_FROM = 24 * 1024 * 1024;
const IMG_BIG = 400 * 1024;
const IMG_MAX = 1920;

async function shrinkImage(en: ZEntry, raw: Uint8Array): Promise<Piece | null> {
  try {
    const src = await inflate(en, raw);
    const bmp = await createImageBitmap(new Blob([src as BlobPart]));
    const k = Math.min(1, IMG_MAX / Math.max(bmp.width, bmp.height));
    const cv = document.createElement("canvas");
    cv.width = Math.max(1, Math.round(bmp.width * k));
    cv.height = Math.max(1, Math.round(bmp.height * k));
    cv.getContext("2d")!.drawImage(bmp, 0, 0, cv.width, cv.height);
    bmp.close();
    const png = /\.png$/i.test(en.name); // png 可能有透明底：用 webp 保留透明（不支援的瀏覽器會自動給 png）
    const blob = await new Promise<Blob | null>((ok) => cv.toBlob(ok, png ? "image/webp" : "image/jpeg", 0.82));
    cv.width = cv.height = 0;
    if (!blob) return null;
    const data = new Uint8Array(await blob.arrayBuffer());
    if (data.length >= src.length) return null;
    return { en, method: 0, crc: crc32(data), usize: data.length, data };
  } catch {
    return null;
  }
}

export type SlimProgress = { got: number; all: number; note: string };
/** 把 docx／pptx 做成瘦身版（見檔頭說明）。回傳可以直接交給檢視元件的內容，以及略過了幾個影片／聲音。 */
export async function slimOffice(url: string, onProgress: (p: SlimProgress) => void): Promise<{ buf: ArrayBuffer; skippedMedia: number; shrunk: number }> {
  onProgress({ got: 0, all: 0, note: "正在讀取文件目錄…" });
  const dir = await zipDir(url);
  const files = dir.entries.filter((x) => !x.name.endsWith("/"));
  const media = files.filter((x) => MEDIA.test(x.name));
  const rest = files.filter((x) => !MEDIA.test(x.name));
  const want = rest.reduce((s, x) => s + x.csize, 0);
  const slim = want > SLIM_FROM;
  const bigImg = slim ? rest.filter((x) => IMG.test(x.name) && x.csize > IMG_BIG) : [];
  const bigSet = new Set(bigImg);
  // 太大的非圖片內容（例如內嵌的其他檔案）也留空位，避免手機記憶體爆掉
  const tooBig = new Set(rest.filter((x) => !bigSet.has(x) && x.csize > 20 * 1024 * 1024));
  const plain = rest.filter((x) => !bigSet.has(x) && !tooBig.has(x));
  let got = 0;
  const bump = (n: number, note: string) => { got += n; onProgress({ got: Math.min(got, want), all: want, note }); };
  const pieces = new Map<ZEntry, Piece>();
  const raw = await fetchEntries(url, plain, (n) => bump(n, "正在下載文件內容…"));
  for (const [en, data] of raw) pieces.set(en, { en, method: en.method, crc: en.crc, usize: en.usize, data });
  let shrunk = 0;
  let i = 0;
  const worker = async () => {
    while (i < bigImg.length) {
      const en = bigImg[i++];
      const data = (await fetchEntries(url, [en])).get(en)!;
      const small = await shrinkImage(en, data);
      if (small) shrunk++;
      pieces.set(en, small ?? { en, method: en.method, crc: en.crc, usize: en.usize, data });
      bump(en.csize, `正在處理圖片（${Math.min(i, bigImg.length)}／${bigImg.length}）…`);
    }
  };
  await Promise.all([worker(), worker()]);
  const empty = new Uint8Array(0);
  for (const en of [...media, ...tooBig]) pieces.set(en, { en, method: 0, crc: 0, usize: 0, data: empty });
  onProgress({ got: want, all: want, note: "正在排版…" });
  return { buf: writeZip(dir.entries.filter((x) => pieces.has(x)).map((x) => pieces.get(x)!)), skippedMedia: media.length, shrunk };
}

// ───────── Excel（xlsx）：自己讀，不靠外部套件 ─────────
export type Sheet = { rows: string[][]; cols: number; cut: boolean };
export type Book = { names: string[]; load: (i: number) => Promise<Sheet> };
const ROW_MAX = 2000;
const COL_MAX = 60;
const text = async (en: ZEntry, url: string) => new TextDecoder().decode(await inflate(en, (await fetchEntries(url, [en])).get(en)!));
const xml = (s: string) => new DOMParser().parseFromString(s, "application/xml");
const colIndex = (ref: string) => {
  let n = 0;
  for (const ch of ref) {
    const c = ch.charCodeAt(0);
    if (c < 65 || c > 90) break;
    n = n * 26 + (c - 64);
  }
  return n - 1;
};
const pad = (n: number) => String(n).padStart(2, "0");
/** Excel 的日期是「從 1899-12-30 起算的天數」。 */
function dateText(v: number): string {
  const ms = Math.round((v - 25569) * 86400000);
  const d = new Date(ms);
  if (Number.isNaN(d.getTime())) return String(v);
  const day = `${d.getUTCFullYear()}/${pad(d.getUTCMonth() + 1)}/${pad(d.getUTCDate())}`;
  const time = `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}`;
  return v < 1 ? time : v % 1 === 0 ? day : `${day} ${time}`;
}
const numText = (s: string) => {
  const n = Number(s);
  return Number.isFinite(n) && /[.eE]/.test(s) ? String(Number(n.toPrecision(12))) : s;
};

export async function openBook(url: string): Promise<Book> {
  const dir = await zipDir(url);
  const find = (name: string) => dir.entries.find((x) => x.name.toLowerCase() === name.toLowerCase());
  const wbE = find("xl/workbook.xml");
  const relE = find("xl/_rels/workbook.xml.rels");
  if (!wbE || !relE) throw new Error("這不是新版的 Excel 檔（.xlsx）");
  const MAXX = 80 * 1024 * 1024;
  const [wb, rels] = await Promise.all([text(wbE, url), text(relE, url)]);
  const target = new Map<string, string>();
  for (const r of Array.from(xml(rels).getElementsByTagName("Relationship"))) target.set(r.getAttribute("Id") ?? "", (r.getAttribute("Target") ?? "").replace(/^\/?(xl\/)?/, "xl/"));
  const sheets = Array.from(xml(wb).getElementsByTagName("sheet")).map((s) => ({ name: s.getAttribute("name") ?? "工作表", path: target.get(s.getAttribute("r:id") ?? "") ?? "" }));
  let shared: Promise<string[]> | null = null;
  const sharedStrings = () =>
    (shared ??= (async () => {
      const en = find("xl/sharedStrings.xml");
      if (!en) return [];
      if (en.usize > MAXX) throw new Error("這個試算表太大，請改按「下載」");
      return Array.from(xml(await text(en, url)).getElementsByTagName("si")).map((si) => Array.from(si.getElementsByTagName("t")).filter((t) => t.parentElement?.localName !== "rPh").map((t) => t.textContent ?? "").join(""));
    })());
  let dates: Promise<Set<number>> | null = null;
  /** 哪些儲存格樣式是「日期」。 */
  const dateStyles = () =>
    (dates ??= (async () => {
      const set = new Set<number>();
      const en = find("xl/styles.xml");
      if (!en || en.usize > MAXX) return set;
      const d = xml(await text(en, url));
      const custom = new Map<number, string>();
      for (const f of Array.from(d.getElementsByTagName("numFmt"))) custom.set(Number(f.getAttribute("numFmtId")), f.getAttribute("formatCode") ?? "");
      const xfs = d.getElementsByTagName("cellXfs")[0];
      Array.from(xfs?.getElementsByTagName("xf") ?? []).forEach((xf, i) => {
        const id = Number(xf.getAttribute("numFmtId"));
        const code = custom.get(id);
        if ((id >= 14 && id <= 22) || (id >= 27 && id <= 36) || (id >= 45 && id <= 47) || (id >= 50 && id <= 58) || (code && /[ymdh]/i.test(code.replace(/\[[^\]]*\]|"[^"]*"/g, "")))) set.add(i);
      });
      return set;
    })());
  const cache = new Map<number, Promise<Sheet>>();
  const load = (i: number) => {
    let p = cache.get(i);
    if (!p) {
      p = (async () => {
        const en = find(sheets[i]?.path ?? "");
        if (!en) throw new Error("讀不到這張工作表");
        if (en.usize > MAXX) throw new Error("這張工作表太大，請改按「下載」");
        const [ss, ds, src] = await Promise.all([sharedStrings(), dateStyles(), text(en, url)]);
        const rows: string[][] = [];
        let cols = 0;
        let cut = false;
        for (const row of Array.from(xml(src).getElementsByTagName("row"))) {
          const r = Number(row.getAttribute("r")) - 1 || rows.length;
          if (r >= ROW_MAX) { cut = true; break; }
          const line: string[] = (rows[r] ??= []);
          let ci = 0;
          for (const c of Array.from(row.getElementsByTagName("c"))) {
            const ref = c.getAttribute("r");
            const x = ref ? colIndex(ref) : ci;
            ci = x + 1;
            if (x >= COL_MAX) { cut = true; continue; }
            const t = c.getAttribute("t");
            const v = c.getElementsByTagName("v")[0]?.textContent ?? "";
            let out = v;
            if (t === "s") out = ss[Number(v)] ?? "";
            else if (t === "inlineStr") out = Array.from(c.getElementsByTagName("t")).map((n) => n.textContent ?? "").join("");
            else if (t === "b") out = v === "1" ? "TRUE" : "FALSE";
            else if (!t || t === "n") out = v === "" ? "" : ds.has(Number(c.getAttribute("s") ?? -1)) ? dateText(Number(v)) : numText(v);
            if (out !== "") { line[x] = out; cols = Math.max(cols, x + 1); }
          }
        }
        for (let k = 0; k < rows.length; k++) rows[k] ??= [];
        return { rows, cols, cut };
      })();
      p.catch(() => cache.delete(i));
      cache.set(i, p);
    }
    return p;
  };
  return { names: sheets.map((s) => s.name), load };
}
