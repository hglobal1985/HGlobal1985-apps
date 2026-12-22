import assert from "node:assert/strict";
import { test } from "node:test";
import { deflateRawSync } from "node:zlib";
import { mp3Facts, pdfPageCm, readFileFacts, wavFacts, zipEntries } from "../src/core/file-facts.ts";
import type { ItemRow } from "../src/core/locker.ts";
import type { D1Database, Env } from "../src/d1.ts";

// 杜杜龍 2026-12-22：檔案頁「資訊」分頁依檔案類型顯示常見資訊。只讀檔頭／檔尾幾小段，讀不到就少幾列、不出錯。
const enc = (t: string) => new TextEncoder().encode(t);
const cat = (...a: Uint8Array[]) => new Uint8Array(Buffer.concat(a));
/** 做一個真的壓縮檔（新版 Office 檔本身就是壓縮檔）。 */
function zip(files: Record<string, string>): Uint8Array {
  const parts: Uint8Array[] = [];
  const dir: Uint8Array[] = [];
  let at = 0;
  for (const [name, body] of Object.entries(files)) {
    const [n, raw] = [enc(name), enc(body)];
    const packed = new Uint8Array(deflateRawSync(raw));
    const h = new DataView(new ArrayBuffer(30));
    h.setUint32(0, 0x04034b50, true), h.setUint16(8, 8, true), h.setUint32(18, packed.length, true), h.setUint32(22, raw.length, true), h.setUint16(26, n.length, true);
    const c = new DataView(new ArrayBuffer(46));
    c.setUint32(0, 0x02014b50, true), c.setUint16(10, 8, true), c.setUint32(20, packed.length, true), c.setUint32(24, raw.length, true), c.setUint16(28, n.length, true), c.setUint32(42, at, true);
    parts.push(new Uint8Array(h.buffer), n, packed);
    dir.push(new Uint8Array(c.buffer), n);
    at += 30 + n.length + packed.length;
  }
  const d = cat(...dir);
  const e = new DataView(new ArrayBuffer(22));
  e.setUint32(0, 0x06054b50, true), e.setUint32(12, d.length, true), e.setUint32(16, at, true);
  return cat(...parts, d, new Uint8Array(e.buffer));
}
/** 讀一個檔案；max＝記下一次最多讀多少，確認沒有整個下載。 */
async function facts(name: string, body: Uint8Array, o: { kind?: string; mime?: string; own?: unknown; pages?: string[] } = {}) {
  let read = 0;
  const env = { MEDIA: { get: async (_k: string, r: { range: { offset: number; length: number } }) => ((read += r.range.length), { body: new Response(body.slice(r.range.offset, r.range.offset + r.range.length)).body }) } } as unknown as Env;
  const db = { prepare: () => ({ bind: () => ({ first: async () => o.own ?? null, all: async () => ({ results: (o.pages ?? []).map((text) => ({ text })) }), run: async () => ({}) }) }) } as unknown as D1Database;
  const it = { id: "x", kind: o.kind ?? "file", name, mime: o.mime ?? "application/octet-stream", bytes: body.length, bytes_before: body.length, width: 0, height: 0, r2_key: "k", source: "line" } as ItemRow;
  return { out: await readFileFacts(env, db, it), read };
}

test("簡報：頁數、版面大小、最後修改（台灣日期）、字數；不含作者姓名", async () => {
  const f = zip({
    "docProps/app.xml": "<Properties><Slides>9</Slides></Properties>",
    "docProps/core.xml": "<cp:coreProperties><dc:creator>王小明</dc:creator><dcterms:modified xsi:type=\"dcterms:W3CDTF\">2026-12-01T20:00:00Z</dcterms:modified></cp:coreProperties>",
    "ppt/presentation.xml": '<p:presentation><p:sldSz cx="12192000" cy="6858000"/></p:presentation>',
    "ppt/slides/slide1.xml": "<a/>",
    "ppt/slides/slide2.xml": "<a/>",
  });
  const { out } = await facts("簡報.pptx", f, { own: { dtext: 1, dtext_pages: 0, blob_key: null }, pages: ["第一頁 你好", "第二頁"] });
  assert.deepEqual([out.pages, out.pageCm, out.savedAt, out.chars], [2, [33.9, 19.1], "2026-12-02", 8]);
  assert.doesNotMatch(JSON.stringify(out), /王小明/);
});

test("試算表的工作表數、壓縮檔的檔案數與解開後大小；大檔只讀一小段", async () => {
  assert.equal((await facts("表.xlsx", zip({ "xl/workbook.xml": '<sheets><sheet name="a"/><sheet name="b"/></sheets>' }))).out.sheets, 2);
  const z = await facts("包.zip", cat(new Uint8Array(3_000_000), zip({ "a.txt": "12345" })));
  assert.equal(z.out.files, undefined, "目錄位置對不上＝不亂猜");
  const ok = await facts("包.zip", zip({ "a.txt": "12345", "b/c.txt": "123", "__MACOSX/a.txt": "x" }));
  assert.deepEqual([ok.out.files, ok.out.unzipped], [2, 8]);
  assert.ok(z.read < 200_000, "不可以下載整個檔案");
  assert.equal(await zipEntries(async () => new Uint8Array(100), 100), null);
});

test("PDF 紙張、純文字字數行數、聲音檔音質；壞掉的檔案不出錯", async () => {
  assert.deepEqual(pdfPageCm([enc("%PDF-1.4 /MediaBox [0 0 595.3 841.9] ")]), [21, 29.7]);
  const t = (await facts("a.txt", enc("\uFEFF第一行 你好\n第二行\n"), { mime: "text/plain" })).out;
  assert.deepEqual([t.chars, t.lines], [8, 2]);
  const mp3 = cat(enc("ID3"), new Uint8Array([4, 0, 0, 0, 0, 0, 20]), new Uint8Array(20), new Uint8Array([0xff, 0xfb, 0x90, 0x00]), new Uint8Array(400));
  assert.deepEqual(await mp3Facts(async (o, n) => mp3.subarray(o, o + n)), { audio: "MP3", kbps: 128, sampleRate: 44_100, channels: 2 });
  const w = new DataView(new ArrayBuffer(48));
  enc("RIFF").forEach((x, i) => w.setUint8(i, x)), enc("WAVEfmt ").forEach((x, i) => w.setUint8(8 + i, x));
  w.setUint32(16, 16, true), w.setUint16(22, 1, true), w.setUint32(24, 16_000, true), w.setUint32(28, 32_000, true);
  assert.deepEqual(wavFacts(new Uint8Array(w.buffer)), { audio: "WAV", channels: 1, sampleRate: 16_000, kbps: 256 });
  for (const n of ["壞.pptx", "壞.pdf", "壞.zip", "壞.mp4", "壞.mp3", "壞.wav"]) assert.deepEqual((await facts(n, new Uint8Array(500))).out, { via: "line" }, n);
});
